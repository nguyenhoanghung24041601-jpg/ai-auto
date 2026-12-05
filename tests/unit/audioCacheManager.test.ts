import { describe, expect, it } from 'vitest';
import { AudioCacheManager, CacheFileSystemPort } from '@/core/cache';

class InMemoryCacheFs implements CacheFileSystemPort {
  readonly files = new Map<string, number>();

  async ensureCacheDir(): Promise<void> {
    // No-op in memory
  }

  async downloadToFile(params: {
    url: string;
    fileName: string;
  }): Promise<{ fileUri: string; sizeBytes: number }> {
    const uri = `file:///offline/${params.fileName}`;
    const sizeBytes = 1000;
    this.files.set(uri, sizeBytes);
    return { fileUri: uri, sizeBytes };
  }

  async exists(fileUri: string): Promise<boolean> {
    return this.files.has(fileUri);
  }

  async deleteFile(fileUri: string): Promise<void> {
    this.files.delete(fileUri);
  }
}

describe('AudioCacheManager (Phase 2)', () => {
  it('downloads tracks offline, prefers requested quality, and self-heals deleted files', async () => {
    let clock = 1000;
    const fs = new InMemoryCacheFs();
    const cache = new AudioCacheManager({
      fs,
      maxCacheBytes: 10_000,
      now: () => (clock += 100),
    });

    const e1 = await cache.downloadTrack({
      trackId: 'kw_123',
      url: 'https://cdn.audio.test/123.flac',
      quality: 'flac',
    });
    expect(e1.ext).toBe('flac');
    expect(e1.fileUri).toBe('file:///offline/kw_123_flac.flac');

    await cache.downloadTrack({
      trackId: 'kw_123',
      url: 'https://cdn.audio.test/123.mp3',
      quality: '128k',
    });

    expect(await cache.getCachedUri('kw_123', '128k')).toBe(
      'file:///offline/kw_123_128k.mp3'
    );
    expect(await cache.getCachedUri('kw_123', 'flac24bit')).toBe(
      'file:///offline/kw_123_flac.flac'
    );

    // Simulate OS purging the flac file from disk -> should fall back to 128k and prune stale entry
    fs.files.delete('file:///offline/kw_123_flac.flac');
    expect(await cache.getCachedUri('kw_123', 'flac')).toBe(
      'file:///offline/kw_123_128k.mp3'
    );
    expect(cache.getCacheStats().entryCount).toBe(1);
  });

  it('evicts least-recently-used tracks when exceeding maxCacheBytes and supports index hydration', async () => {
    let clock = 1000;
    const fs = new InMemoryCacheFs();
    const cache = new AudioCacheManager({
      fs,
      maxCacheBytes: 2000,
      now: () => (clock += 100),
    });

    await cache.downloadTrack({
      trackId: 't1',
      url: 'https://cdn.audio.test/t1.mp3',
      quality: '320k',
    });
    await cache.downloadTrack({
      trackId: 't2',
      url: 'https://cdn.audio.test/t2.mp3',
      quality: '320k',
    });

    // Touch t1 so t2 becomes least recently used
    await cache.getCachedUri('t1', '320k');

    await cache.downloadTrack({
      trackId: 't3',
      url: 'https://cdn.audio.test/t3.mp3',
      quality: '320k',
    });

    expect(cache.getCacheStats().totalBytes).toBe(2000);
    expect(await cache.getCachedUri('t2', '320k')).toBeNull();
    expect(await cache.getCachedUri('t1', '320k')).toBe('file:///offline/t1_320k.mp3');
    expect(await cache.getCachedUri('t3', '320k')).toBe('file:///offline/t3_320k.mp3');

    const snapshot = cache.exportIndex();
    const restored = new AudioCacheManager({ fs, maxCacheBytes: 2000 });
    restored.hydrateIndex(snapshot);
    expect(restored.getCacheStats().entryCount).toBe(2);
  });
});
