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
  ManagedSourceSummary,
} from '../core/custom-source';
import { createMusicDiscoveryService, MusicDiscoveryService } from '../core/discovery';
import {
  exportIosPortableData,
  ImportedLibrary,
  importFromLxmcBytes,
  importFromLxmcText,
  importLxData,
  LxIosPortableExport,
  NormalizedTrack,
} from '../core/importer';
import {
  createPlaybackController,
  PlayableTrack,
  PlaybackController,
  PlaybackControllerSnapshot,
} from '../core/player';
import { createQueueEngine, PlayMode, QueueEngine } from '../core/queue';
import { ThemeMode } from '../theme/theme';

export interface UserPlaylist {
  readonly id: string;
  readonly name: string;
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

interface StoreDependencies {
  engine?: AudioEnginePort;
  cacheFs?: CacheFileSystemPort;
  discovery?: MusicDiscoveryService;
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

function normalizedToPlayable(track: NormalizedTrack): PlayableTrack {
  let durationSec: number | undefined;
  if (track.interval && /^\d+:\d+$/.test(track.interval)) {
    const [m, s] = track.interval.split(':').map(Number);
    if (Number.isFinite(m) && Number.isFinite(s)) {
      durationSec = m * 60 + s;
    }
  }
  return {
    id: track.id,
    songmid: track.meta.songId,
    hash: track.meta.hash,
    name: track.name,
    singer: track.singer,
    albumName: track.meta.albumName,
    picUrl: track.meta.picUrl,
    source: track.source,
    durationSec,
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
  const mins =
    typeof track.durationSec === 'number' && track.durationSec > 0
      ? Math.floor(track.durationSec / 60)
      : 0;
  const secs =
    typeof track.durationSec === 'number' && track.durationSec > 0
      ? Math.floor(track.durationSec % 60)
      : 0;
  const interval =
    typeof track.durationSec === 'number' && track.durationSec > 0
      ? `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : null;

  return {
    id: track.id,
    name: track.name,
    singer: track.singer,
    source: track.source,
    interval,
    isLocalUnsupportedOnIos: Boolean(track.isLocalUnsupportedOnIos || track.source === 'local'),
    meta: {
      songId: track.songmid ?? track.id,
      albumName: track.albumName ?? '',
      picUrl: track.picUrl ?? '',
      ...(track.hash ? { hash: track.hash } : {}),
      qualitys: [],
    },
  };
}

function mergeTracksUnique(
  existing: readonly PlayableTrack[],
  incoming: readonly PlayableTrack[]
): PlayableTrack[] {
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

export interface AppStoreState {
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

  setThemeMode(mode: ThemeMode): void;
  toggleThemeMode(): void;
  bindRuntime(deps: StoreDependencies): void;
  getDiscoveryService(): MusicDiscoveryService;

  // Library actions
  isFavorite(trackId: string): boolean;
  toggleFavorite(track: PlayableTrack): void;
  addToDefaultList(track: PlayableTrack): void;
  createPlaylist(name: string): UserPlaylist;
  renamePlaylist(playlistId: string, newName: string): void;
  deletePlaylist(playlistId: string): void;
  addTrackToPlaylist(playlistId: string, track: PlayableTrack): void;
  removeTrackFromPlaylist(playlistId: string, trackId: string): void;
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
    opts?: { setAsDefault?: boolean }
  ): Promise<ManagedSourceSummary>;
  toggleCustomSource(id: string, enabled: boolean): Promise<ManagedSourceSummary>;
  setDefaultCustomSource(id: string): ManagedSourceSummary;
  removeCustomSource(id: string): void;

  // PC -> iPhone Migration actions
  importFromBackupBytes(bytes: Uint8Array): Promise<MigrationReport>;
  importFromBackupText(text: string): Promise<MigrationReport>;
  importFromParsedObject(payload: unknown): Promise<MigrationReport>;
  exportPortableBackup(): LxIosPortableExport;
}

export function createAppStore(initialDeps: StoreDependencies = {}) {
  let queue: QueueEngine = createQueueEngine([], { mode: 'listLoop', autoSkipOnError: true });
  const sourceManager: CustomSourceManager = createCustomSourceManager({
    defaultQuality: 'flac24bit',
  });
  let cacheManager: AudioCacheManager = new AudioCacheManager({
    fs: initialDeps.cacheFs ?? new MemoryCacheFsFallback(),
  });
  let discovery: MusicDiscoveryService =
    initialDeps.discovery ?? createMusicDiscoveryService();
  let controller: PlaybackController = createPlaybackController({
    engine: initialDeps.engine ?? new MemoryAudioEngineFallback(),
    queue,
    sourceManager,
    cacheManager,
  });
  let unsubscribeController: (() => void) | null = null;
  let playlistSeq = 0;

  const store = create<AppStoreState>((set, get) => {
    const syncPlaybackSub = () => {
      unsubscribeController?.();
      unsubscribeController = controller.subscribe((snapshot) => {
        set((state) => {
          if (!state) return { playback: snapshot };
          const current = snapshot.currentTrack;
          let recentHistory = state.recentHistory;
          if (current && snapshot.playing && recentHistory[0]?.id !== current.id) {
            recentHistory = [
              current,
              ...recentHistory.filter((t) => t.id !== current.id),
            ].slice(0, 100);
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
      return report;
    };

    syncPlaybackSub();

    return {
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

      setThemeMode(mode) {
        set({ themeMode: mode });
      },

      toggleThemeMode() {
        set((s) => ({ themeMode: s.themeMode === 'dark' ? 'light' : 'dark' }));
      },

      bindRuntime(deps) {
        if (deps.discovery) {
          discovery = deps.discovery;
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
          });
          syncPlaybackSub();
        }
      },

      getDiscoveryService() {
        return discovery;
      },

      isFavorite(trackId) {
        return get().loveList.some((t) => t.id === trackId);
      },

      toggleFavorite(track) {
        set((state) => {
          const exists = state.loveList.some((t) => t.id === track.id);
          return {
            loveList: exists
              ? state.loveList.filter((t) => t.id !== track.id)
              : [track, ...state.loveList],
          };
        });
      },

      addToDefaultList(track) {
        set((state) => ({
          defaultList: mergeTracksUnique([track], state.defaultList),
        }));
      },

      createPlaylist(name) {
        const trimmed = name.trim() || `Playlist ${++playlistSeq}`;
        const created: UserPlaylist = {
          id: `user_pl_${Date.now()}_${++playlistSeq}`,
          name: trimmed,
          tracks: [],
        };
        set((state) => ({ userLists: [...state.userLists, created] }));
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
      },

      deletePlaylist(playlistId) {
        set((state) => ({
          userLists: state.userLists.filter((pl) => pl.id !== playlistId),
        }));
      },

      addTrackToPlaylist(playlistId, track) {
        set((state) => ({
          userLists: state.userLists.map((pl) =>
            pl.id === playlistId
              ? { ...pl, tracks: mergeTracksUnique([track], pl.tracks) }
              : pl
          ),
        }));
      },

      removeTrackFromPlaylist(playlistId, trackId) {
        set((state) => ({
          userLists: state.userLists.map((pl) =>
            pl.id === playlistId
              ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) }
              : pl
          ),
        }));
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
      },

      clearSearchHistory() {
        set({ searchHistory: [] });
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
      },

      setPreferredQuality(quality) {
        controller.setPreferredQuality(quality);
        syncSourcesState();
      },

      insertNextInQueue(track) {
        queue.insertNext(track);
        set({ playback: controller.getSnapshot() });
      },

      removeFromQueue(trackId) {
        queue.removeTrack(trackId);
        set({ playback: controller.getSnapshot() });
      },

      moveInQueue(fromIndex, toIndex) {
        queue.moveTrack(fromIndex, toIndex);
        set({ playback: controller.getSnapshot() });
      },

      isTrackCached(trackId) {
        return get().offlineEntries.some((e) => e.trackId === trackId);
      },

      async downloadTrackOffline(track) {
        const entry = await controller.downloadTrack(track);
        syncCacheState();
        return entry;
      },

      async removeOfflineTrack(trackId) {
        await cacheManager.removeCachedTrack(trackId);
        syncCacheState();
      },

      async clearOfflineCache() {
        await cacheManager.clearCache();
        syncCacheState();
      },

      async addCustomSourceFromScript(rawScript, opts) {
        const summary = await sourceManager.addFromScript(rawScript, opts);
        syncSourcesState();
        return summary;
      },

      async addCustomSourceFromUrl(url, opts) {
        const summary = await sourceManager.addFromUrl(url, opts);
        syncSourcesState();
        return summary;
      },

      async toggleCustomSource(id, enabled) {
        const summary = await sourceManager.setSourceEnabled(id, enabled);
        syncSourcesState();
        return summary;
      },

      setDefaultCustomSource(id) {
        const summary = sourceManager.setDefaultSource(id);
        syncSourcesState();
        return summary;
      },

      removeCustomSource(id) {
        sourceManager.removeSource(id);
        syncSourcesState();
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
        const state = get();
        const lib: ImportedLibrary = {
          defaultList: state.defaultList.map(playableToNormalized),
          loveList: state.loveList.map(playableToNormalized),
          userLists: state.userLists.map((pl, idx) => ({
            id: pl.id,
            name: pl.name,
            source: null,
            sourceListId: null,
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
        return exportIosPortableData(lib);
      },
    };
  });

  return store;
}

export const useAppStore = createAppStore();
