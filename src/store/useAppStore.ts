import { create } from 'zustand';
import { AudioEnginePort, AudioLoadOptions, NowPlayingMetadata } from '../core/audio';
import {
  AudioCacheManager,
  CachedTrackEntry,
  CacheFileSystemPort,
  CacheStats,
} from '../core/cache';
import {
  AudioQuality,
  createCustomSourceManager,
  CustomSourceManager,
  HttpTransport,
  ManagedSourceSummary,
} from '../core/custom-source';
import { createMusicDiscoveryService, MusicDiscoveryService } from '../core/discovery';
import { reorderTracksArray } from '../core/library';
import {
  exportIosPortableData,
  exportPlayListV2LxmcBytes,
  ImportedLibrary,
  importFromLxmcBytes,
  importFromLxmcText,
  importLxData,
  LxIosPortableExport,
  NormalizedTrack,
} from '../core/importer';
import {
  createAlternativeTrackFinder,
  createPlaybackController,
  PlayableTrack,
  PlaybackController,
  PlaybackControllerSnapshot,
} from '../core/player';
import { createQueueEngine, PlayMode, QueueEngine } from '../core/queue';
import {
  PersistedAppState,
  PersistedSyncKeyInfo,
  PersistedSyncSettings,
  StoragePort,
} from '../core/storage';
import {
  createLxSyncClient,
  LxSyncClient,
  SyncConnectionState,
  SyncListAction,
  SyncListData,
  SyncMode,
  SyncMusicItem,
  WebSocketFactory,
} from '../core/sync';
import { ThemeMode } from '../theme/theme';

export interface UserPlaylist {
  readonly id: string;
  readonly name: string;
  readonly source?: string | null;
  readonly sourceListId?: string | null;
  readonly tracks: readonly PlayableTrack[];
}

export interface MigrationReport {
  readonly totalTracksImported: number;
  readonly totalPlaylistsImported: number;
  readonly totalCustomSourcesImported: number;
  readonly localTracksFlagged: number;
  readonly ignoredLyricsCount: number;
  readonly warnings: readonly string[];
}

export type ActiveSyncMode = Exclude<SyncMode, 'cancel'>;

export interface StoreDependencies {
  engine?: AudioEnginePort;
  cacheFs?: CacheFileSystemPort;
  discovery?: MusicDiscoveryService;
  storage?: StoragePort;
  verifyResolvedUrl?: (url: string) => Promise<void>;
  syncTransport?: HttpTransport;
  syncWebSocketFactory?: WebSocketFactory;
  syncRsaKeyBits?: number;
  resolveLocalFileUri?: (track: PlayableTrack) => string | null;
}

class MemoryAudioEngineFallback implements AudioEnginePort {
  async configureBackgroundSession(): Promise<void> {}
  async loadAndPlay(_options: AudioLoadOptions): Promise<void> {}
  async pause(): Promise<void> {}
  async resume(): Promise<void> {}
  async seekTo(_positionSec: number): Promise<void> {}
  async updateNowPlaying(_metadata: NowPlayingMetadata): Promise<void> {}
  async dispose(): Promise<void> {}
}

class MemoryCacheFsFallback implements CacheFileSystemPort {
  private readonly files = new Map<string, number>();
  async ensureCacheDir(): Promise<void> {}
  async downloadToFile(params: { fileName: string }) {
    const uri = `file:///memory-cache/${params.fileName}`;
    this.files.set(uri, 0);
    return { fileUri: uri, sizeBytes: 0 };
  }
  async exists(fileUri: string): Promise<boolean> {
    return this.files.has(fileUri);
  }
  async deleteFile(fileUri: string): Promise<void> {
    this.files.delete(fileUri);
  }
}

class MemoryStorageFallback implements StoragePort {
  private snapshot: PersistedAppState | null = null;
  async loadState(): Promise<PersistedAppState | null> {
    return this.snapshot;
  }
  async saveState(state: PersistedAppState): Promise<void> {
    this.snapshot = state;
  }
  async clearState(): Promise<void> {
    this.snapshot = null;
  }
}

function parseIntervalToSec(interval: string | null | undefined): number | undefined {
  if (interval && /^\d+:\d+$/.test(interval)) {
    const [m, s] = interval.split(':').map(Number);
    if (Number.isFinite(m) && Number.isFinite(s)) {
      return m * 60 + s;
    }
  }
  return undefined;
}

function formatDurationToInterval(durationSec: number | undefined): string | null {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return null;
  }
  const mins = Math.floor(durationSec / 60);
  const secs = Math.floor(durationSec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function normalizedToPlayable(track: NormalizedTrack): PlayableTrack {
  return {
    id: track.id,
    songmid: track.meta.songId,
    hash: track.meta.hash,
    name: track.name,
    singer: track.singer,
    albumName: track.meta.albumName,
    picUrl: track.meta.picUrl,
    source: track.source,
    durationSec: parseIntervalToSec(track.interval),
    isLocalUnsupportedOnIos: track.isLocalUnsupportedOnIos,
    meta: {
      songId: track.meta.songId,
      albumName: track.meta.albumName,
      picUrl: track.meta.picUrl,
      ...(track.meta.hash ? { hash: track.meta.hash } : {}),
      ...(track.meta.albumAudioId ? { albumAudioId: track.meta.albumAudioId } : {}),
      ...(track.meta.strMediaMid ? { strMediaMid: track.meta.strMediaMid } : {}),
      ...(track.meta.albumMid ? { albumMid: track.meta.albumMid } : {}),
    },
  };
}

function playableToNormalized(track: PlayableTrack): NormalizedTrack {
  return {
    id: track.id,
    name: track.name,
    singer: track.singer,
    source: track.source,
    interval: formatDurationToInterval(track.durationSec),
    isLocalUnsupportedOnIos: Boolean(
      track.isLocalUnsupportedOnIos ||
        (track.source === 'local' && !track.localUri && !track.meta?.localFileName)
    ),
    meta: {
      songId: track.songmid ?? track.id,
      albumName: track.albumName ?? '',
      picUrl: track.picUrl ?? '',
      ...(track.hash ? { hash: track.hash } : {}),
      qualitys: [],
    },
  };
}

function playableToSyncMusicItem(track: PlayableTrack): SyncMusicItem {
  return {
    id: track.id,
    name: track.name,
    singer: track.singer,
    source: track.source,
    interval: formatDurationToInterval(track.durationSec),
    meta: {
      songId: track.songmid ?? track.id,
      albumName: track.albumName ?? '',
      picUrl: track.picUrl ?? '',
      ...(track.hash ? { hash: track.hash } : {}),
      ...(track.meta ?? {}),
    },
  };
}

function syncMusicItemToPlayable(item: SyncMusicItem): PlayableTrack {
  const meta = item.meta ?? {};
  const songId =
    typeof meta.songId === 'string' || typeof meta.songId === 'number'
      ? String(meta.songId)
      : item.id;
  const hash = typeof meta.hash === 'string' ? meta.hash : undefined;
  const albumName = typeof meta.albumName === 'string' ? meta.albumName : '';
  const picUrl = typeof meta.picUrl === 'string' ? meta.picUrl : '';
  return {
    id: String(item.id),
    songmid: songId,
    hash,
    name: item.name || 'Unknown Track',
    singer: item.singer || '',
    albumName,
    picUrl,
    source: item.source || 'kw',
    durationSec: parseIntervalToSec(item.interval),
    isLocalUnsupportedOnIos: item.source === 'local',
    meta,
  };
}

function mergeTracksUnique(
  existing: readonly PlayableTrack[],
  incoming: readonly PlayableTrack[],
  position: 'top' | 'bottom' = 'bottom'
): PlayableTrack[] {
  if (position === 'top') {
    const incomingIds = new Set(incoming.map((t) => t.id));
    return [...incoming, ...existing.filter((t) => !incomingIds.has(t.id))];
  }
  const seen = new Set(existing.map((t) => t.id));
  const merged = [...existing];
  for (const track of incoming) {
    if (!seen.has(track.id)) {
      seen.add(track.id);
      merged.push(track);
    }
  }
  return merged;
}

const DEFAULT_SYNC_SETTINGS: PersistedSyncSettings = {
  serverUrl: '',
  mode: 'merge_local_remote',
  keysByServerId: {},
};

export interface AppStoreState {
  hydrated: boolean;
  themeMode: ThemeMode;
  defaultList: PlayableTrack[];
  loveList: PlayableTrack[];
  userLists: UserPlaylist[];
  recentHistory: PlayableTrack[];
  searchHistory: string[];
  managedSources: ManagedSourceSummary[];
  preferredQuality: AudioQuality;
  offlineEntries: CachedTrackEntry[];
  cacheStats: CacheStats;
  playback: PlaybackControllerSnapshot;
  lastMigrationReport: MigrationReport | null;

  // Wi-Fi / LAN Sync state
  syncStatus: SyncConnectionState;
  syncMessage: string;
  syncServerUrl: string;
  syncServerName: string | null;
  syncMode: ActiveSyncMode;
  syncKeysByServerId: Readonly<Record<string, PersistedSyncKeyInfo>>;

  // Lifecycle & Persistence
  bindRuntime(deps: StoreDependencies): void;
  hydrateFromStorage(): Promise<void>;
  flushPersistence(): Promise<void>;
  getDiscoveryService(): MusicDiscoveryService;

  // Theme
  setThemeMode(mode: ThemeMode): void;
  toggleThemeMode(): void;

  // Library actions
  isFavorite(trackId: string): boolean;
  toggleFavorite(track: PlayableTrack): void;
  addToDefaultList(track: PlayableTrack): void;
  createPlaylist(name: string): UserPlaylist;
  renamePlaylist(playlistId: string, newName: string): void;
  deletePlaylist(playlistId: string): void;
  addTrackToPlaylist(playlistId: string, track: PlayableTrack): void;
  removeTrackFromPlaylist(playlistId: string, trackId: string): void;
  reorderListTrack(listId: string, fromIndex: number, toIndex: number): void;
  importLocalAudioTracks(tracks: readonly PlayableTrack[], targetListId?: string): number;
  addSearchHistory(query: string): void;
  clearSearchHistory(): void;

  // Playback & Queue actions
  playTracks(tracks: readonly PlayableTrack[], startIndex?: number): Promise<boolean>;
  playTrack(track: PlayableTrack): Promise<boolean>;
  playQueueIndex(index: number): Promise<boolean>;
  togglePlayPause(): Promise<void>;
  nextTrack(): Promise<boolean>;
  prevTrack(): Promise<boolean>;
  seekTo(seconds: number): Promise<void>;
  setPlayMode(mode: PlayMode): void;
  setPreferredQuality(quality: AudioQuality): void;
  insertNextInQueue(track: PlayableTrack): void;
  removeFromQueue(trackId: string): void;
  moveInQueue(fromIndex: number, toIndex: number): void;

  // Offline cache actions
  isTrackCached(trackId: string): boolean;
  downloadTrackOffline(track: PlayableTrack): Promise<CachedTrackEntry>;
  removeOfflineTrack(trackId: string): Promise<void>;
  clearOfflineCache(): Promise<void>;

  // Custom source actions
  addCustomSourceFromScript(
    rawScript: string,
    opts?: { id?: string; setAsDefault?: boolean }
  ): Promise<ManagedSourceSummary>;
  addCustomSourceFromUrl(
    url: string,
    opts?: { id?: string; setAsDefault?: boolean }
  ): Promise<ManagedSourceSummary>;
  toggleCustomSource(id: string, enabled: boolean): Promise<ManagedSourceSummary>;
  setDefaultCustomSource(id: string): ManagedSourceSummary;
  removeCustomSource(id: string): void;

  // PC -> iPhone Migration actions
  importFromBackupBytes(bytes: Uint8Array): Promise<MigrationReport>;
  importFromBackupText(text: string): Promise<MigrationReport>;
  importFromParsedObject(payload: unknown): Promise<MigrationReport>;
  exportPortableBackup(): LxIosPortableExport;
  exportPlayListV2Bytes(): Uint8Array;

  // Wi-Fi / LAN Sync actions
  setSyncServerUrl(url: string): void;
  setSyncMode(mode: ActiveSyncMode): void;
  connectSyncServer(params: {
    serverUrl: string;
    authCode?: string;
    mode?: ActiveSyncMode;
  }): Promise<void>;
  disconnectSyncServer(): void;
}

export function createAppStore(initialDeps: StoreDependencies = {}) {
  let queue: QueueEngine = createQueueEngine([], { mode: 'listLoop', autoSkipOnError: true });
  const sourceManager: CustomSourceManager = createCustomSourceManager({
    defaultQuality: 'auto',
  });
  let cacheManager: AudioCacheManager = new AudioCacheManager({
    fs: initialDeps.cacheFs ?? new MemoryCacheFsFallback(),
  });
  let storage: StoragePort = initialDeps.storage ?? new MemoryStorageFallback();
  let discovery: MusicDiscoveryService =
    initialDeps.discovery ?? createMusicDiscoveryService();
  const findAlternativeTracks = (track: PlayableTrack): Promise<readonly PlayableTrack[]> =>
    createAlternativeTrackFinder(discovery)(track);
  let controller: PlaybackController = createPlaybackController({
    engine: initialDeps.engine ?? new MemoryAudioEngineFallback(),
    queue,
    sourceManager,
    cacheManager,
    findAlternativeTracks: (track) => findAlternativeTracks(track),
  });
  let syncTransport: HttpTransport | undefined = initialDeps.syncTransport;
  let syncWebSocketFactory: WebSocketFactory | undefined = initialDeps.syncWebSocketFactory;
  let syncRsaKeyBits: number | undefined = initialDeps.syncRsaKeyBits;
  let syncClient: LxSyncClient | null = null;
  let unsubscribeController: (() => void) | null = null;
  let persistTimer: ReturnType<typeof setTimeout> | null = null;
  let playlistSeq = 0;

  const store = create<AppStoreState>((set, get) => {
    const buildPersistedSnapshot = (): PersistedAppState => {
      const state = get();
      return {
        schemaVersion: 1,
        themeMode: state.themeMode,
        defaultList: state.defaultList,
        loveList: state.loveList,
        userLists: state.userLists.map((pl) => ({
          id: pl.id,
          name: pl.name,
          source: pl.source ?? null,
          sourceListId: pl.sourceListId ?? null,
          tracks: pl.tracks,
        })),
        recentHistory: state.recentHistory,
        searchHistory: state.searchHistory,
        customSources: sourceManager.exportPersistedRecords(),
        defaultSourceId: sourceManager.getDefaultSourceId(),
        preferredQuality: sourceManager.getPreferredQuality(),
        playMode: state.playback.queue.mode,
        offlineEntries: cacheManager.exportIndex(),
        sync: {
          serverUrl: state.syncServerUrl,
          mode: state.syncMode,
          keysByServerId: state.syncKeysByServerId,
        },
      };
    };

    const flushPersistence = async (): Promise<void> => {
      if (persistTimer) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
      try {
        await storage.saveState(buildPersistedSnapshot());
      } catch {
        // Keep app responsive even if storage write fails transiently
      }
    };

    const schedulePersistence = (): void => {
      if (persistTimer) {
        clearTimeout(persistTimer);
      }
      persistTimer = setTimeout(() => {
        persistTimer = null;
        void flushPersistence();
      }, 250);
    };

    const getLocalSyncListData = (): SyncListData => {
      const state = get();
      return {
        defaultList: state.defaultList.map(playableToSyncMusicItem),
        loveList: state.loveList.map(playableToSyncMusicItem),
        userList: state.userLists.map((pl) => ({
          id: pl.id,
          name: pl.name,
          source: pl.source ?? null,
          sourceListId: pl.sourceListId ?? null,
          locationUpdateTime: null,
          list: pl.tracks.map(playableToSyncMusicItem),
        })),
      };
    };

    const applyRemoteListOverwrite = async (data: SyncListData): Promise<void> => {
      set({
        defaultList: (data.defaultList ?? []).map(syncMusicItemToPlayable),
        loveList: (data.loveList ?? []).map(syncMusicItemToPlayable),
        userLists: (data.userList ?? []).map((pl) => ({
          id: pl.id,
          name: pl.name,
          source: pl.source ?? null,
          sourceListId: pl.sourceListId ?? null,
          tracks: (pl.list ?? []).map(syncMusicItemToPlayable),
        })),
      });
      await flushPersistence();
    };

    const applyRemoteListAction = async (action: SyncListAction): Promise<void> => {
      switch (action.action) {
        case 'list_data_overwrite':
          await applyRemoteListOverwrite(action.data);
          return;
        case 'list_create':
          set((state) => {
            const next = [...state.userLists];
            const pos = Math.min(Math.max(0, action.data.position), next.length);
            const additions: UserPlaylist[] = action.data.listInfos
              .filter((info) => !next.some((pl) => pl.id === info.id))
              .map((info) => ({
                id: info.id,
                name: info.name,
                source: info.source ?? null,
                sourceListId: info.sourceListId ?? null,
                tracks: [],
              }));
            next.splice(pos, 0, ...additions);
            return { userLists: next };
          });
          await flushPersistence();
          return;
        case 'list_remove':
          set((state) => ({
            userLists: state.userLists.filter((pl) => !action.data.includes(pl.id)),
          }));
          await flushPersistence();
          return;
        case 'list_update':
          set((state) => {
            const byId = new Map(action.data.map((u) => [u.id, u]));
            return {
              userLists: state.userLists.map((pl) => {
                const updated = byId.get(pl.id);
                return updated ? { ...pl, name: updated.name } : pl;
              }),
            };
          });
          await flushPersistence();
          return;
        case 'list_update_position':
          set((state) => {
            const moved = state.userLists.filter((pl) => action.data.ids.includes(pl.id));
            const rest = state.userLists.filter((pl) => !action.data.ids.includes(pl.id));
            const pos = Math.min(Math.max(0, action.data.position), rest.length);
            rest.splice(pos, 0, ...moved);
            return { userLists: rest };
          });
          await flushPersistence();
          return;
        case 'list_music_overwrite': {
          const tracks = action.data.musicInfos.map(syncMusicItemToPlayable);
          set((state) => {
            if (action.data.listId === 'default') return { defaultList: tracks };
            if (action.data.listId === 'love') return { loveList: tracks };
            return {
              userLists: state.userLists.map((pl) =>
                pl.id === action.data.listId ? { ...pl, tracks } : pl
              ),
            };
          });
          await flushPersistence();
          return;
        }
        case 'list_music_add': {
          const incoming = action.data.musicInfos.map(syncMusicItemToPlayable);
          const pos = action.data.addMusicLocationType === 'top' ? 'top' : 'bottom';
          set((state) => {
            if (action.data.id === 'default') {
              return { defaultList: mergeTracksUnique(state.defaultList, incoming, pos) };
            }
            if (action.data.id === 'love') {
              return { loveList: mergeTracksUnique(state.loveList, incoming, pos) };
            }
            return {
              userLists: state.userLists.map((pl) =>
                pl.id === action.data.id
                  ? { ...pl, tracks: mergeTracksUnique(pl.tracks, incoming, pos) }
                  : pl
              ),
            };
          });
          await flushPersistence();
          return;
        }
        case 'list_music_move': {
          const movedTracks = action.data.musicInfos.map(syncMusicItemToPlayable);
          const movedIds = new Set(movedTracks.map((t) => t.id));
          const pos = action.data.addMusicLocationType === 'top' ? 'top' : 'bottom';
          set((state) => {
            const removeFrom = (list: readonly PlayableTrack[]) =>
              list.filter((t) => !movedIds.has(t.id));
            let defaultList =
              action.data.fromId === 'default'
                ? removeFrom(state.defaultList)
                : state.defaultList;
            let loveList =
              action.data.fromId === 'love' ? removeFrom(state.loveList) : state.loveList;
            let userLists = state.userLists.map((pl) =>
              pl.id === action.data.fromId ? { ...pl, tracks: removeFrom(pl.tracks) } : pl
            );
            if (action.data.toId === 'default') {
              defaultList = mergeTracksUnique(defaultList, movedTracks, pos);
            } else if (action.data.toId === 'love') {
              loveList = mergeTracksUnique(loveList, movedTracks, pos);
            } else {
              userLists = userLists.map((pl) =>
                pl.id === action.data.toId
                  ? { ...pl, tracks: mergeTracksUnique(pl.tracks, movedTracks, pos) }
                  : pl
              );
            }
            return { defaultList, loveList, userLists };
          });
          await flushPersistence();
          return;
        }
        case 'list_music_remove': {
          const removeIds = new Set(action.data.ids);
          set((state) => {
            if (action.data.listId === 'default') {
              return { defaultList: state.defaultList.filter((t) => !removeIds.has(t.id)) };
            }
            if (action.data.listId === 'love') {
              return { loveList: state.loveList.filter((t) => !removeIds.has(t.id)) };
            }
            return {
              userLists: state.userLists.map((pl) =>
                pl.id === action.data.listId
                  ? { ...pl, tracks: pl.tracks.filter((t) => !removeIds.has(t.id)) }
                  : pl
              ),
            };
          });
          await flushPersistence();
          return;
        }
        case 'list_music_update': {
          set((state) => {
            const updatesByList = new Map<string, Map<string, PlayableTrack>>();
            for (const entry of action.data) {
              if (!updatesByList.has(entry.id)) {
                updatesByList.set(entry.id, new Map());
              }
              updatesByList
                .get(entry.id)
                ?.set(entry.musicInfo.id, syncMusicItemToPlayable(entry.musicInfo));
            }
            const patchList = (listId: string, list: readonly PlayableTrack[]) => {
              const map = updatesByList.get(listId);
              if (!map) return [...list];
              return list.map((t) => map.get(t.id) ?? t);
            };
            return {
              defaultList: patchList('default', state.defaultList),
              loveList: patchList('love', state.loveList),
              userLists: state.userLists.map((pl) => ({
                ...pl,
                tracks: patchList(pl.id, pl.tracks),
              })),
            };
          });
          await flushPersistence();
          return;
        }
        case 'list_music_clear': {
          const clearSet = new Set(action.data);
          set((state) => ({
            defaultList: clearSet.has('default') ? [] : state.defaultList,
            loveList: clearSet.has('love') ? [] : state.loveList,
            userLists: state.userLists.map((pl) =>
              clearSet.has(pl.id) ? { ...pl, tracks: [] } : pl
            ),
          }));
          await flushPersistence();
          return;
        }
        case 'list_music_update_position': {
          const reorder = (list: readonly PlayableTrack[]) => {
            const idSet = new Set(action.data.ids);
            const moved = list.filter((t) => idSet.has(t.id));
            const rest = list.filter((t) => !idSet.has(t.id));
            const pos = Math.min(Math.max(0, action.data.position), rest.length);
            rest.splice(pos, 0, ...moved);
            return rest;
          };
          set((state) => {
            if (action.data.listId === 'default') {
              return { defaultList: reorder(state.defaultList) };
            }
            if (action.data.listId === 'love') {
              return { loveList: reorder(state.loveList) };
            }
            return {
              userLists: state.userLists.map((pl) =>
                pl.id === action.data.listId ? { ...pl, tracks: reorder(pl.tracks) } : pl
              ),
            };
          });
          await flushPersistence();
        }
      }
    };

    const pushLocalSyncAction = (action: SyncListAction): void => {
      if (syncClient?.isConnected()) {
        void syncClient.sendListAction(action).catch(() => {
          // Non-fatal push error; socket close handler updates status
        });
      }
    };

    const ensureSyncClient = (): LxSyncClient => {
      if (!syncClient) {
        syncClient = createLxSyncClient(
          {
            getLocalListData: () => getLocalSyncListData(),
            setLocalListData: (data) => applyRemoteListOverwrite(data),
            applyRemoteListAction: (action) => applyRemoteListAction(action),
            onKeyInfoSaved: async (keyInfo) => {
              set((state) => ({
                syncServerName: keyInfo.serverName,
                syncKeysByServerId: {
                  ...state.syncKeysByServerId,
                  [keyInfo.serverId]: keyInfo,
                },
              }));
              await flushPersistence();
            },
            onStatusChange: (event) => {
              set((state) => ({
                syncStatus: event.state,
                syncMessage: event.message,
                syncServerName: event.serverName ?? state.syncServerName,
              }));
            },
          },
          {
            transport: syncTransport,
            webSocketFactory: syncWebSocketFactory,
            rsaKeyBits: syncRsaKeyBits,
          }
        );
      }
      return syncClient;
    };

    const syncPlaybackSub = () => {
      unsubscribeController?.();
      unsubscribeController = controller.subscribe((snapshot) => {
        set((state) => {
          if (!state) return { playback: snapshot };
          const current = snapshot.currentTrack;
          let recentHistory = state.recentHistory;
          let historyChanged = false;
          if (current && snapshot.playing && recentHistory[0]?.id !== current.id) {
            recentHistory = [
              current,
              ...recentHistory.filter((t) => t.id !== current.id),
            ].slice(0, 100);
            historyChanged = true;
          }
          if (historyChanged) {
            schedulePersistence();
          }
          return {
            playback: snapshot,
            recentHistory,
          };
        });
      });
    };

    const syncCacheState = () => {
      set({
        offlineEntries: cacheManager.exportIndex(),
        cacheStats: cacheManager.getCacheStats(),
      });
    };

    const syncSourcesState = () => {
      set({
        managedSources: sourceManager.listSources(),
        preferredQuality: sourceManager.getPreferredQuality(),
      });
    };

    const buildCurrentLibrary = (): ImportedLibrary => {
      const state = get();
      return {
        defaultList: state.defaultList.map(playableToNormalized),
        loveList: state.loveList.map(playableToNormalized),
        userLists: state.userLists.map((pl, idx) => ({
          id: pl.id,
          name: pl.name,
          source: pl.source ?? null,
          sourceListId: pl.sourceListId ?? null,
          position: idx,
          tracks: pl.tracks.map(playableToNormalized),
        })),
        customSources: [],
        searchHistory: state.searchHistory,
        settings: {
          playQuality: state.preferredQuality,
          togglePlayMethod: state.playback.queue.mode,
          autoSkipOnError: true,
          playbackRate: 1,
          activeUserApiId: sourceManager.getDefaultSourceId(),
        },
        warnings: [],
        stats: {
          totalTracksImported: 0,
          totalPlaylistsImported: state.userLists.length,
          totalCustomSourcesImported: 0,
          localTracksFlagged: 0,
          ignoredLyricsCount: 0,
        },
      };
    };

    const applyImportedLibrary = async (
      imported: ImportedLibrary
    ): Promise<MigrationReport> => {
      const importedDefault = imported.defaultList.map(normalizedToPlayable);
      const importedLove = imported.loveList.map(normalizedToPlayable);

      set((state) => {
        const existingById = new Map(state.userLists.map((pl) => [pl.id, pl]));
        for (const pl of imported.userLists) {
          const incomingTracks = pl.tracks.map(normalizedToPlayable);
          const existing = existingById.get(pl.id);
          existingById.set(pl.id, {
            id: pl.id,
            name: pl.name,
            source: pl.source,
            sourceListId: pl.sourceListId,
            tracks: existing
              ? mergeTracksUnique(existing.tracks, incomingTracks)
              : incomingTracks,
          });
        }

        const mergedSearch = Array.from(
          new Set([...imported.searchHistory, ...state.searchHistory])
        ).slice(0, 30);

        return {
          defaultList: mergeTracksUnique(state.defaultList, importedDefault),
          loveList: mergeTracksUnique(state.loveList, importedLove),
          userLists: Array.from(existingById.values()),
          searchHistory: mergedSearch,
        };
      });

      const validQualities: AudioQuality[] = [
        'auto',
        '128k',
        '192k',
        '320k',
        'flac',
        'flac24bit',
        'hires',
        'atmos',
        'atmos_plus',
        'master',
        'spatial',
      ];
      if (validQualities.includes(imported.settings.playQuality as AudioQuality)) {
        sourceManager.setPreferredQuality(imported.settings.playQuality as AudioQuality);
      }

      const validModes: PlayMode[] = ['listLoop', 'list', 'singleLoop', 'random', 'none'];
      if (validModes.includes(imported.settings.togglePlayMethod as PlayMode)) {
        controller.setPlayMode(imported.settings.togglePlayMethod as PlayMode);
      }

      for (const cs of imported.customSources) {
        await sourceManager.addFromScript(cs.script, {
          id: cs.id,
          setAsDefault: cs.id === imported.settings.activeUserApiId,
        });
      }
      syncSourcesState();

      const report: MigrationReport = {
        totalTracksImported: imported.stats.totalTracksImported,
        totalPlaylistsImported: imported.stats.totalPlaylistsImported,
        totalCustomSourcesImported: imported.stats.totalCustomSourcesImported,
        localTracksFlagged: imported.stats.localTracksFlagged,
        ignoredLyricsCount: imported.stats.ignoredLyricsCount,
        warnings: imported.warnings,
      };
      set({ lastMigrationReport: report });
      await flushPersistence();
      pushLocalSyncAction({
        action: 'list_data_overwrite',
        data: getLocalSyncListData(),
      });
      return report;
    };

    syncPlaybackSub();

    return {
      hydrated: false,
      themeMode: 'dark',
      defaultList: [],
      loveList: [],
      userLists: [],
      recentHistory: [],
      searchHistory: [],
      managedSources: [],
      preferredQuality: sourceManager.getPreferredQuality(),
      offlineEntries: [],
      cacheStats: cacheManager.getCacheStats(),
      playback: controller.getSnapshot(),
      lastMigrationReport: null,

      syncStatus: 'disconnected',
      syncMessage: 'Chưa kết nối đồng bộ với PC',
      syncServerUrl: DEFAULT_SYNC_SETTINGS.serverUrl,
      syncServerName: null,
      syncMode: DEFAULT_SYNC_SETTINGS.mode,
      syncKeysByServerId: DEFAULT_SYNC_SETTINGS.keysByServerId,

      bindRuntime(deps) {
        if (deps.storage) {
          storage = deps.storage;
        }
        if (deps.verifyResolvedUrl !== undefined) {
          sourceManager.setUrlVerifier(deps.verifyResolvedUrl);
        }
        if (deps.discovery) {
          discovery = deps.discovery;
        }
        if (deps.syncTransport) {
          syncTransport = deps.syncTransport;
          syncClient = null;
        }
        if (deps.syncWebSocketFactory) {
          syncWebSocketFactory = deps.syncWebSocketFactory;
          syncClient = null;
        }
        if (deps.syncRsaKeyBits) {
          syncRsaKeyBits = deps.syncRsaKeyBits;
          syncClient = null;
        }
        if (deps.cacheFs) {
          const prevIndex = cacheManager.exportIndex();
          cacheManager = new AudioCacheManager({ fs: deps.cacheFs });
          cacheManager.hydrateIndex(prevIndex);
          syncCacheState();
        }
        if (deps.engine) {
          const prevMode = queue.getState().mode;
          queue = createQueueEngine(queue.getState().tracks, {
            mode: prevMode,
            autoSkipOnError: true,
          });
          controller = createPlaybackController({
            engine: deps.engine,
            queue,
            sourceManager,
            cacheManager,
            findAlternativeTracks: (track) => findAlternativeTracks(track),
            resolveLocalFileUri: deps.resolveLocalFileUri,
          });
          syncPlaybackSub();
        }
      },

      async hydrateFromStorage() {
        const persisted = await storage.loadState();
        if (!persisted) {
          set({ hydrated: true });
          return;
        }

        sourceManager.setPreferredQuality(persisted.preferredQuality);
        controller.setPlayMode(persisted.playMode);
        cacheManager.hydrateIndex(persisted.offlineEntries ?? []);

        set({
          themeMode: persisted.themeMode,
          defaultList: [...persisted.defaultList],
          loveList: [...persisted.loveList],
          userLists: persisted.userLists.map((pl) => ({
            id: pl.id,
            name: pl.name,
            source: pl.source ?? null,
            sourceListId: pl.sourceListId ?? null,
            tracks: [...pl.tracks],
          })),
          recentHistory: [...persisted.recentHistory],
          searchHistory: [...persisted.searchHistory],
          syncServerUrl: persisted.sync?.serverUrl ?? '',
          syncMode: persisted.sync?.mode ?? 'merge_local_remote',
          syncKeysByServerId: persisted.sync?.keysByServerId ?? {},
        });

        for (const src of persisted.customSources ?? []) {
          await sourceManager.addFromScript(src.rawScript, {
            id: src.id,
            enabled: src.enabled,
            originUrl: src.originUrl,
            setAsDefault: src.id === persisted.defaultSourceId,
          });
        }

        if (persisted.defaultSourceId && sourceManager.getSource(persisted.defaultSourceId)) {
          sourceManager.setDefaultSource(persisted.defaultSourceId);
        }

        syncSourcesState();
        syncCacheState();
        set({ hydrated: true });
      },

      flushPersistence,

      getDiscoveryService() {
        return discovery;
      },

      setThemeMode(mode) {
        set({ themeMode: mode });
        schedulePersistence();
      },

      toggleThemeMode() {
        set((s) => ({ themeMode: s.themeMode === 'dark' ? 'light' : 'dark' }));
        schedulePersistence();
      },

      isFavorite(trackId) {
        return get().loveList.some((t) => t.id === trackId);
      },

      toggleFavorite(track) {
        const alreadyFav = get().loveList.some((t) => t.id === track.id);
        set((state) => ({
          loveList: alreadyFav
            ? state.loveList.filter((t) => t.id !== track.id)
            : [track, ...state.loveList],
        }));
        schedulePersistence();
        if (alreadyFav) {
          pushLocalSyncAction({
            action: 'list_music_remove',
            data: { listId: 'love', ids: [track.id] },
          });
        } else {
          pushLocalSyncAction({
            action: 'list_music_add',
            data: {
              id: 'love',
              musicInfos: [playableToSyncMusicItem(track)],
              addMusicLocationType: 'top',
            },
          });
        }
      },

      addToDefaultList(track) {
        set((state) => ({
          defaultList: mergeTracksUnique(state.defaultList, [track], 'top'),
        }));
        schedulePersistence();
        pushLocalSyncAction({
          action: 'list_music_add',
          data: {
            id: 'default',
            musicInfos: [playableToSyncMusicItem(track)],
            addMusicLocationType: 'top',
          },
        });
      },

      createPlaylist(name) {
        const trimmed = name.trim() || `Playlist ${++playlistSeq}`;
        const created: UserPlaylist = {
          id: `user_pl_${Date.now()}_${++playlistSeq}`,
          name: trimmed,
          source: null,
          sourceListId: null,
          tracks: [],
        };
        const position = get().userLists.length;
        set((state) => ({ userLists: [...state.userLists, created] }));
        schedulePersistence();
        pushLocalSyncAction({
          action: 'list_create',
          data: {
            position,
            listInfos: [
              {
                id: created.id,
                name: created.name,
                source: null,
                sourceListId: null,
              },
            ],
          },
        });
        return created;
      },

      renamePlaylist(playlistId, newName) {
        const trimmed = newName.trim();
        if (!trimmed) return;
        set((state) => ({
          userLists: state.userLists.map((pl) =>
            pl.id === playlistId ? { ...pl, name: trimmed } : pl
          ),
        }));
        schedulePersistence();
        pushLocalSyncAction({
          action: 'list_update',
          data: [{ id: playlistId, name: trimmed }],
        });
      },

      deletePlaylist(playlistId) {
        set((state) => ({
          userLists: state.userLists.filter((pl) => pl.id !== playlistId),
        }));
        schedulePersistence();
        pushLocalSyncAction({
          action: 'list_remove',
          data: [playlistId],
        });
      },

      addTrackToPlaylist(playlistId, track) {
        set((state) => ({
          userLists: state.userLists.map((pl) =>
            pl.id === playlistId
              ? { ...pl, tracks: mergeTracksUnique(pl.tracks, [track], 'top') }
              : pl
          ),
        }));
        schedulePersistence();
        pushLocalSyncAction({
          action: 'list_music_add',
          data: {
            id: playlistId,
            musicInfos: [playableToSyncMusicItem(track)],
            addMusicLocationType: 'top',
          },
        });
      },

      removeTrackFromPlaylist(playlistId, trackId) {
        set((state) => ({
          userLists: state.userLists.map((pl) =>
            pl.id === playlistId
              ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) }
              : pl
          ),
        }));
        schedulePersistence();
        pushLocalSyncAction({
          action: 'list_music_remove',
          data: { listId: playlistId, ids: [trackId] },
        });
      },

      reorderListTrack(listId, fromIndex, toIndex) {
        const current = get();
        const targetList =
          listId === 'default'
            ? current.defaultList
            : listId === 'love'
              ? current.loveList
              : current.userLists.find((pl) => pl.id === listId)?.tracks ?? null;
        if (!targetList) return;
        if (
          fromIndex === toIndex ||
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= targetList.length ||
          toIndex >= targetList.length
        ) {
          return;
        }
        const movedTrack = targetList[fromIndex];
        set((state) => {
          if (listId === 'default') {
            return { defaultList: reorderTracksArray(state.defaultList, fromIndex, toIndex) };
          }
          if (listId === 'love') {
            return { loveList: reorderTracksArray(state.loveList, fromIndex, toIndex) };
          }
          return {
            userLists: state.userLists.map((pl) =>
              pl.id === listId
                ? { ...pl, tracks: reorderTracksArray(pl.tracks, fromIndex, toIndex) }
                : pl
            ),
          };
        });
        schedulePersistence();
        pushLocalSyncAction({
          action: 'list_music_update_position',
          data: { listId, position: toIndex, ids: [movedTrack.id] },
        });
      },

      importLocalAudioTracks(tracks, targetListId = 'default') {
        if (tracks.length === 0) return 0;
        set((state) => {
          if (targetListId === 'love') {
            return { loveList: mergeTracksUnique(state.loveList, tracks, 'top') };
          }
          if (
            targetListId !== 'default' &&
            state.userLists.some((pl) => pl.id === targetListId)
          ) {
            return {
              userLists: state.userLists.map((pl) =>
                pl.id === targetListId
                  ? { ...pl, tracks: mergeTracksUnique(pl.tracks, tracks, 'top') }
                  : pl
              ),
            };
          }
          return { defaultList: mergeTracksUnique(state.defaultList, tracks, 'top') };
        });
        schedulePersistence();
        return tracks.length;
      },

      addSearchHistory(query) {
        const trimmed = query.trim();
        if (!trimmed) return;
        set((state) => ({
          searchHistory: [
            trimmed,
            ...state.searchHistory.filter((q) => q !== trimmed),
          ].slice(0, 25),
        }));
        schedulePersistence();
      },

      clearSearchHistory() {
        set({ searchHistory: [] });
        schedulePersistence();
      },

      async playTracks(tracks, startIndex = 0) {
        return controller.playQueue(tracks, startIndex);
      },

      async playTrack(track) {
        const currentTracks = queue.getState().tracks;
        const existingIdx = currentTracks.findIndex((t) => t.id === track.id);
        if (existingIdx >= 0) {
          return controller.playTrackAt(existingIdx);
        }
        return controller.playQueue([track], 0);
      },

      async playQueueIndex(index) {
        return controller.playTrackAt(index);
      },

      async togglePlayPause() {
        await controller.togglePlayPause();
      },

      async nextTrack() {
        return controller.next();
      },

      async prevTrack() {
        return controller.prev();
      },

      async seekTo(seconds) {
        await controller.seekTo(seconds);
      },

      setPlayMode(mode) {
        controller.setPlayMode(mode);
        schedulePersistence();
      },

      setPreferredQuality(quality) {
        controller.setPreferredQuality(quality);
        syncSourcesState();
        schedulePersistence();
      },

      insertNextInQueue(track) {
        queue.insertNext(track);
        controller.invalidateUpcomingPreload();
        set({ playback: controller.getSnapshot() });
      },

      removeFromQueue(trackId) {
        queue.removeTrack(trackId);
        controller.invalidateUpcomingPreload();
        set({ playback: controller.getSnapshot() });
      },

      moveInQueue(fromIndex, toIndex) {
        queue.moveTrack(fromIndex, toIndex);
        controller.invalidateUpcomingPreload();
        set({ playback: controller.getSnapshot() });
      },

      isTrackCached(trackId) {
        return get().offlineEntries.some((e) => e.trackId === trackId);
      },

      async downloadTrackOffline(track) {
        const entry = await controller.downloadTrack(track);
        syncCacheState();
        await flushPersistence();
        return entry;
      },

      async removeOfflineTrack(trackId) {
        await cacheManager.removeCachedTrack(trackId);
        syncCacheState();
        await flushPersistence();
      },

      async clearOfflineCache() {
        await cacheManager.clearCache();
        syncCacheState();
        await flushPersistence();
      },

      async addCustomSourceFromScript(rawScript, opts) {
        const summary = await sourceManager.addFromScript(rawScript, opts);
        syncSourcesState();
        await flushPersistence();
        return summary;
      },

      async addCustomSourceFromUrl(url, opts) {
        const summary = await sourceManager.addFromUrl(url, opts);
        syncSourcesState();
        await flushPersistence();
        return summary;
      },

      async toggleCustomSource(id, enabled) {
        const summary = await sourceManager.setSourceEnabled(id, enabled);
        syncSourcesState();
        await flushPersistence();
        return summary;
      },

      setDefaultCustomSource(id) {
        const summary = sourceManager.setDefaultSource(id);
        syncSourcesState();
        void flushPersistence();
        return summary;
      },

      removeCustomSource(id) {
        sourceManager.removeSource(id);
        syncSourcesState();
        void flushPersistence();
      },

      async importFromBackupBytes(bytes) {
        const imported = importFromLxmcBytes(bytes);
        return applyImportedLibrary(imported);
      },

      async importFromBackupText(text) {
        const imported = importFromLxmcText(text);
        return applyImportedLibrary(imported);
      },

      async importFromParsedObject(payload) {
        const imported = importLxData(payload);
        return applyImportedLibrary(imported);
      },

      exportPortableBackup() {
        return exportIosPortableData(buildCurrentLibrary());
      },

      exportPlayListV2Bytes() {
        return exportPlayListV2LxmcBytes(buildCurrentLibrary());
      },

      setSyncServerUrl(url) {
        set({ syncServerUrl: url });
        schedulePersistence();
      },

      setSyncMode(mode) {
        set({ syncMode: mode });
        schedulePersistence();
      },

      async connectSyncServer(params) {
        const mode = params.mode ?? get().syncMode;
        const cleanUrl = params.serverUrl.trim();
        set({ syncServerUrl: cleanUrl, syncMode: mode });
        await flushPersistence();

        const client = ensureSyncClient();
        await client.connect({
          serverUrl: cleanUrl,
          authCode: params.authCode,
          syncMode: mode,
          savedKeys: get().syncKeysByServerId,
        });
      },

      disconnectSyncServer() {
        syncClient?.disconnect();
      },
    };
  });

  return store;
}

export const useAppStore = createAppStore();
