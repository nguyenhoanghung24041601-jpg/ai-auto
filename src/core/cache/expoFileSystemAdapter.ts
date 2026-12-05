import { Directory, File, Paths } from 'expo-file-system';
import { CacheFileSystemPort, DownloadToFileResult } from './types';

export class ExpoFileSystemCacheAdapter implements CacheFileSystemPort {
  private readonly cacheDir: Directory;

  constructor(dirName = 'lx-music-offline') {
    this.cacheDir = new Directory(Paths.document, dirName);
  }

  async ensureCacheDir(): Promise<void> {
    if (!this.cacheDir.exists) {
      this.cacheDir.create({ intermediates: true, idempotent: true });
    }
  }

  async downloadToFile(params: {
    url: string;
    fileName: string;
    headers?: Record<string, string>;
  }): Promise<DownloadToFileResult> {
    await this.ensureCacheDir();
    const destination = new File(this.cacheDir, params.fileName);
    const downloaded = await File.downloadFileAsync(params.url, destination, {
      headers: params.headers,
      idempotent: true,
    });
    const sizeBytes = typeof downloaded.size === 'number' && downloaded.size > 0
      ? downloaded.size
      : 0;
    return {
      fileUri: downloaded.uri,
      sizeBytes,
    };
  }

  async exists(fileUri: string): Promise<boolean> {
    try {
      const file = new File(fileUri);
      return file.exists;
    } catch {
      return false;
    }
  }

  async deleteFile(fileUri: string): Promise<void> {
    try {
      const file = new File(fileUri);
      if (file.exists) {
        file.delete();
      }
    } catch {
      // Ignore already-removed file errors
    }
  }
}

export function createExpoFileSystemCacheAdapter(
  dirName?: string
): ExpoFileSystemCacheAdapter {
  return new ExpoFileSystemCacheAdapter(dirName);
}
