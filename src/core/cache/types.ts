import { AudioQuality } from '../custom-source';

export interface CachedTrackEntry {
  readonly trackId: string;
  readonly quality: AudioQuality;
  readonly fileUri: string;
  readonly sizeBytes: number;
  readonly ext: string;
  readonly cachedAt: number;
  readonly lastAccessedAt: number;
  readonly sourceUrl: string;
}

export interface DownloadToFileResult {
  readonly fileUri: string;
  readonly sizeBytes: number;
}

export interface CacheFileSystemPort {
  ensureCacheDir(): Promise<void>;
  downloadToFile(params: {
    url: string;
    fileName: string;
    headers?: Record<string, string>;
  }): Promise<DownloadToFileResult>;
  exists(fileUri: string): Promise<boolean>;
  deleteFile(fileUri: string): Promise<void>;
}

export interface DownloadTrackParams {
  readonly trackId: string;
  readonly url: string;
  readonly quality: AudioQuality;
  readonly headers?: Record<string, string>;
  readonly ext?: string;
}

export interface CacheStats {
  readonly entryCount: number;
  readonly totalBytes: number;
  readonly maxCacheBytes: number;
}

export interface AudioCacheManagerOptions {
  readonly fs: CacheFileSystemPort;
  readonly maxCacheBytes?: number;
  readonly now?: () => number;
}
