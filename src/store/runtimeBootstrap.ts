import { createExpoAudioEngine } from '../core/audio/expoAudioEngine';
import { createExpoFileSystemCacheAdapter } from '../core/cache/expoFileSystemAdapter';
import { useAppStore } from './useAppStore';

let bootstrapped = false;

export function bootstrapIosRuntime(): void {
  if (bootstrapped) return;
  bootstrapped = true;
  useAppStore.getState().bindRuntime({
    engine: createExpoAudioEngine(),
    cacheFs: createExpoFileSystemCacheAdapter(),
  });
}
