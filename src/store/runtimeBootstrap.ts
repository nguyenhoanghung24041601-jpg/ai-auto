import { createExpoAudioEngine } from '../core/audio/expoAudioEngine';
import { createExpoFileSystemCacheAdapter } from '../core/cache/expoFileSystemAdapter';
import { probePlayableAudioUrl } from '../core/custom-source';
import { resolveIosLocalAudioUri } from '../core/importer/iosFileImporter';
import { createExpoSqliteStorageAdapter } from '../core/storage/expoSqliteAdapter';
import { useAppStore } from './useAppStore';

let bootstrapped = false;

export function bootstrapIosRuntime(): void {
  if (bootstrapped) return;
  bootstrapped = true;
  const state = useAppStore.getState();
  state.bindRuntime({
    engine: createExpoAudioEngine(),
    cacheFs: createExpoFileSystemCacheAdapter(),
    storage: createExpoSqliteStorageAdapter(),
    verifyResolvedUrl: probePlayableAudioUrl,
    resolveLocalFileUri: (track) => {
      const fileName = track.meta?.localFileName;
      if (typeof fileName === 'string' && fileName.length > 0) {
        return resolveIosLocalAudioUri(fileName);
      }
      return track.localUri ?? null;
    },
  });
  void state.hydrateFromStorage();
}
