import { AudioQuality, isValidAudioUrl, QUALITY_PRIORITY } from '../custom-source';
import {
  AudioCacheManagerOptions,
  CachedTrackEntry,
  CacheFileSystemPort,
  CacheStats,
  DownloadTrackParams,
} from './types';

const DEFAULT_MAX_CACHE_BYTES = 1024 * 1024 * 1024; // 1 GiB

function sanitizeFileSegment(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');
  const trimmed = cleaned.replace(/^_+|_+$/g, '');
  return trimmed.slice(0, 80) || 'track';
}

function inferExtension(url: string, quality: AudioQuality, explicitExt?: string): string {
  if (explicitExt && /^[a-zA-Z0-9]{1,8}$/.test(explicitExt)) {
    return explicitExt.toLowerCase();
  }
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const match = pathname.match(/\.([a-z0-9]{2,5})$/);
    if (match && ['mp3', 'flac', 'm4a', 'aac', 'wav', 'ogg', 'alac'].includes(match[1])) {
      return match[1];
    }
  } catch {
    // Fallback to quality-based extension
  }
  if (quality === 'flac' || quality === 'flac24bit' || quality === 'hires' || quality === 'master') {
    return 'flac';
  }
  return 'mp3';
}

function makeCacheKey(trackId: string, quality: AudioQuality): string {
  return `${trackId}::${quality}`;
}

export class AudioCacheManager {
  private readonly fs: CacheFileSystemPort;
  private readonly maxCacheBytes: number;
  private readonly now: () => number;
  private readonly entries = new Map<string, CachedTrackEntry>();

  constructor(options: AudioCacheManagerOptions) {
    this.fs = options.fs;
    this.maxCacheBytes =
      typeof options.maxCacheBytes === 'number' && options.maxCacheBytes > 0
        ? options.maxCacheBytes
        : DEFAULT_MAX_CACHE_BYTES;
    this.now = options.now ?? (() => Date.now());
  }

  hydrateIndex(entries: readonly CachedTrackEntry[]): void {
    this.entries.clear();
    for (const entry of entries) {
      if (!entry.trackId || !entry.quality || !entry.fileUri) continue;
      this.entries.set(makeCacheKey(entry.trackId, entry.quality), { ...entry });
    }
  }

  exportIndex(): CachedTrackEntry[] {
    return Array.from(this.entries.values()).map((e) => ({ ...e }));
  }

  async getCachedEntry(
    trackId: string,
    preferredQuality?: AudioQuality
  ): Promise<CachedTrackEntry | null> {
    const candidates: CachedTrackEntry[] = [];
    for (const entry of this.entries.values()) {
      if (entry.trackId === trackId) {
        candidates.push(entry);
      }
    }
    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      if (preferredQuality) {
        if (a.quality === preferredQuality && b.quality !== preferredQuality) return -1;
        if (b.quality === preferredQuality && a.quality !== preferredQuality) return 1;
      }
      const idxA = QUALITY_PRIORITY.indexOf(a.quality);
      const idxB = QUALITY_PRIORITY.indexOf(b.quality);
      return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
    });

    for (const candidate of candidates) {
      const stillExists = await this.fs.exists(candidate.fileUri);
      if (stillExists) {
        const updated: CachedTrackEntry = {
          ...candidate,
          lastAccessedAt: this.now(),
        };
        this.entries.set(makeCacheKey(updated.trackId, updated.quality), updated);
        return updated;
      }
      this.entries.delete(makeCacheKey(candidate.trackId, candidate.quality));
    }

    return null;
  }

  async getCachedUri(
    trackId: string,
    preferredQuality?: AudioQuality
  ): Promise<string | null> {
    const entry = await this.getCachedEntry(trackId, preferredQuality);
    return entry ? entry.fileUri : null;
  }

  async downloadTrack(params: DownloadTrackParams): Promise<CachedTrackEntry> {
    if (!isValidAudioUrl(params.url)) {
      throw new Error(`Invalid audio URL for offline download: "${params.url}"`);
    }

    await this.fs.ensureCacheDir();
    const ext = inferExtension(params.url, params.quality, params.ext);
    const fileName = `${sanitizeFileSegment(params.trackId)}_${params.quality}.${ext}`;
    const result = await this.fs.downloadToFile({
      url: params.url,
      fileName,
      headers: params.headers,
    });

    const timestamp = this.now();
    const entry: CachedTrackEntry = {
      trackId: params.trackId,
      quality: params.quality,
      fileUri: result.fileUri,
      sizeBytes: Math.max(0, result.sizeBytes),
      ext,
      cachedAt: timestamp,
      lastAccessedAt: timestamp,
      sourceUrl: params.url,
    };

    const key = makeCacheKey(entry.trackId, entry.quality);
    this.entries.set(key, entry);
    await this.evictIfOverLimit(key);
    return entry;
  }

  async removeCachedTrack(trackId: string, quality?: AudioQuality): Promise<number> {
    let removed = 0;
    for (const [key, entry] of Array.from(this.entries.entries())) {
      if (entry.trackId !== trackId) continue;
      if (quality && entry.quality !== quality) continue;
      await this.fs.deleteFile(entry.fileUri);
      this.entries.delete(key);
      removed += 1;
    }
    return removed;
  }

  async clearCache(): Promise<void> {
    for (const entry of this.entries.values()) {
      await this.fs.deleteFile(entry.fileUri);
    }
    this.entries.clear();
  }

  getCacheStats(): CacheStats {
    let totalBytes = 0;
    for (const entry of this.entries.values()) {
      totalBytes += entry.sizeBytes;
    }
    return {
      entryCount: this.entries.size,
      totalBytes,
      maxCacheBytes: this.maxCacheBytes,
    };
  }

  private async evictIfOverLimit(protectedKey: string): Promise<void> {
    let totalBytes = this.getCacheStats().totalBytes;
    if (totalBytes <= this.maxCacheBytes) return;

    const evictable = Array.from(this.entries.entries())
      .filter(([key]) => key !== protectedKey)
      .sort((a, b) => a[1].lastAccessedAt - b[1].lastAccessedAt);

    for (const [key, entry] of evictable) {
      if (totalBytes <= this.maxCacheBytes) break;
      await this.fs.deleteFile(entry.fileUri);
      this.entries.delete(key);
      totalBytes -= entry.sizeBytes;
    }
  }
}

export function createAudioCacheManager(
  options: AudioCacheManagerOptions
): AudioCacheManager {
  return new AudioCacheManager(options);
}
