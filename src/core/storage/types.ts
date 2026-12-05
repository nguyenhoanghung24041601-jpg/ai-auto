import { CachedTrackEntry } from '../cache';
import { AudioQuality } from '../custom-source';
import { PlayableTrack } from '../player';
import { PlayMode } from '../queue';
import { ThemeMode } from '../../theme/theme';

export interface PersistedPlaylist {
  readonly id: string;
  readonly name: string;
  readonly source?: string | null;
  readonly sourceListId?: string | null;
  readonly tracks: readonly PlayableTrack[];
}

export interface PersistedCustomSource {
  readonly id: string;
  readonly rawScript: string;
  readonly enabled: boolean;
  readonly originUrl?: string;
}

export interface PersistedSyncKeyInfo {
  readonly serverId: string;
  readonly clientId: string;
  readonly key: string;
  readonly serverName: string;
}

export interface PersistedSyncSettings {
  readonly serverUrl: string;
  readonly mode:
    | 'merge_local_remote'
    | 'merge_remote_local'
    | 'overwrite_local_remote'
    | 'overwrite_remote_local'
    | 'overwrite_local_remote_full'
    | 'overwrite_remote_local_full';
  readonly keysByServerId: Readonly<Record<string, PersistedSyncKeyInfo>>;
}

export interface PersistedAppState {
  readonly schemaVersion: 1;
  readonly themeMode: ThemeMode;
  readonly defaultList: readonly PlayableTrack[];
  readonly loveList: readonly PlayableTrack[];
  readonly userLists: readonly PersistedPlaylist[];
  readonly recentHistory: readonly PlayableTrack[];
  readonly searchHistory: readonly string[];
  readonly customSources: readonly PersistedCustomSource[];
  readonly defaultSourceId: string | null;
  readonly preferredQuality: AudioQuality;
  readonly playMode: PlayMode;
  readonly offlineEntries: readonly CachedTrackEntry[];
  readonly sync: PersistedSyncSettings;
}

export interface StoragePort {
  loadState(): Promise<PersistedAppState | null>;
  saveState(state: PersistedAppState): Promise<void>;
  clearState(): Promise<void>;
}
