import {
  AudioEnginePort,
  AudioInterruptionEvent,
  AudioPlaybackSnapshot,
  NativeTrackChangeEvent,
  NowPlayingMetadata,
} from '../audio';
import { AudioCacheManager, CachedTrackEntry } from '../cache';
import { getCoverResolver } from '../cover';
import {
  AudioQuality,
  CustomSourceManager,
  isSourceTransportFailure,
  LxMusicInfoPayload,
  ResolvedMusicUrl,
} from '../custom-source';
import {
  computeProgress,
  PlayMode,
  ProgressSnapshot,
  QueueEngine,
  QueueState,
  QueueTrack,
} from '../queue';

export interface PlayableTrack extends QueueTrack {
  readonly albumName?: string;
  readonly songmid?: string;
  readonly hash?: string;
  readonly localUri?: string;
  readonly isLocalUnsupportedOnIos?: boolean;
  readonly meta?: Record<string, unknown>;
}

export interface PlaybackControllerSnapshot {
  readonly queue: QueueState;
  readonly currentTrack: PlayableTrack | null;
  readonly playing: boolean;
  readonly isBuffering: boolean;
  readonly isOfflineSource: boolean;
  readonly activeQuality: AudioQuality | null;
  readonly activeSourceId: string | null;
  readonly progress: ProgressSnapshot;
  readonly interrupted: boolean;
  readonly lastError: string | null;
}

export interface PlaybackControllerOptions {
  readonly engine: AudioEnginePort;
  readonly queue: QueueEngine;
  readonly sourceManager: CustomSourceManager;
  readonly cacheManager?: AudioCacheManager;
  /** Like LX PC "switch source": find the same song on other platforms when playback URL fails. */
  readonly findAlternativeTracks?: (
    track: PlayableTrack
  ) => Promise<readonly PlayableTrack[]>;
  readonly resolveLocalFileUri?: (track: PlayableTrack) => string | null;
}

export type PlaybackStateListener = (snapshot: PlaybackControllerSnapshot) => void;

function formatInterval(durationSec: number | undefined): string | undefined {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return undefined;
  }
  const mins = Math.floor(durationSec / 60);
  const secs = Math.floor(durationSec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function toMusicInfoPayload(track: PlayableTrack): LxMusicInfoPayload {
  const meta = track.meta ?? {};
  const pick = (key: string): string | undefined => {
    const value = meta[key];
    return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
  };
  const qualitys = Array.isArray(meta.qualitys) ? meta.qualitys : [];
  const _qualitys =
    meta._qualitys && typeof meta._qualitys === 'object' ? meta._qualitys : {};
  return {
    id: track.id,
    songmid: track.songmid ?? (meta.songId as string | number | undefined) ?? track.id,
    hash: track.hash ?? (meta.hash as string | undefined),
    name: track.name,
    singer: track.singer,
    albumName: track.albumName ?? (meta.albumName as string | undefined),
    source: track.source,
    interval: formatInterval(track.durationSec),
    img: track.picUrl ?? pick('picUrl'),
    albumId: pick('albumId'),
    albumAudioId: pick('albumAudioId'),
    strMediaMid: pick('strMediaMid'),
    albumMid: pick('albumMid'),
    copyrightId: pick('copyrightId') ?? (track.source === 'mg' ? track.songmid : undefined),
    types: qualitys,
    _types: _qualitys,
    typeUrl: {},
    meta: track.meta,
  };
}

function toNowPlaying(track: PlayableTrack, artworkUrl?: string): NowPlayingMetadata {
  return {
    title: track.name,
    artist: track.singer || 'Unknown Artist',
    ...(track.albumName ? { album: track.albumName } : {}),
    ...(artworkUrl || track.picUrl ? { artworkUrl: artworkUrl || track.picUrl } : {}),
    ...(typeof track.durationSec === 'number' && Number.isFinite(track.durationSec)
      ? { durationSec: track.durationSec }
      : {}),
  };
}

export class PlaybackController {
  private readonly engine: AudioEnginePort;
  private readonly queue: QueueEngine;
  private readonly sourceManager: CustomSourceManager;
  private readonly cacheManager?: AudioCacheManager;
  private readonly findAlternativeTracks?: PlaybackControllerOptions['findAlternativeTracks'];
  private readonly resolveLocalFileUri?: PlaybackControllerOptions['resolveLocalFileUri'];
  private readonly trackDetails = new Map<string, PlayableTrack>();
  private readonly listeners = new Set<PlaybackStateListener>();

  private initialized = false;
  private playing = false;
  private isBuffering = false;
  private isOfflineSource = false;
  private activeQuality: AudioQuality | null = null;
  private activeSourceId: string | null = null;
  private positionSec = 0;
  private durationSec = 0;
  private interrupted = false;
  private resumeAfterInterruption = false;
  private lastError: string | null = null;
  private hasLoadedActiveTrack = false;
  private loadGeneration = 0;
  private preloadedTrackId: string | null = null;
  private preloadedMeta: {
    readonly trackId: string;
    readonly quality: AudioQuality;
    readonly sourceId: string | null;
    readonly isOffline: boolean;
  } | null = null;
  private preloadInFlightTrackId: string | null = null;
  private retriedFreshUrlTrackId: string | null = null;

  constructor(options: PlaybackControllerOptions) {
    this.engine = options.engine;
    this.queue = options.queue;
    this.sourceManager = options.sourceManager;
    this.cacheManager = options.cacheManager;
    this.findAlternativeTracks = options.findAlternativeTracks;
    this.resolveLocalFileUri = options.resolveLocalFileUri;
  }

  private getPlayableLocalUri(track: PlayableTrack): string | null {
    const resolved = this.resolveLocalFileUri?.(track);
    if (typeof resolved === 'string' && resolved.trim().length > 0) {
      return resolved.trim();
    }
    if (typeof track.localUri === 'string' && track.localUri.trim().length > 0) {
      return track.localUri.trim();
    }
    return null;
  }

  private inferLocalQuality(track: PlayableTrack): AudioQuality {
    const ext = String(track.meta?.ext ?? track.meta?.originalFileName ?? track.name ?? '').toLowerCase();
    return ext.endsWith('.flac') || ext.endsWith('.wav') ? 'flac' : '320k';
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await this.engine.configureBackgroundSession();
    this.engine.setEventHandlers?.({
      onStatusUpdate: (snap) => this.handleEngineStatus(snap),
      onDidJustFinish: () => {
        void this.handleTrackFinished();
      },
      onNativeTrackChanged: (event) => {
        void this.handleNativeTrackChanged(event);
      },
      onPlaybackError: (msg) => {
        void this.handleActiveTrackError(msg, true);
      },
      onInterruption: (event) => {
        void this.handleSystemInterruption(event);
      },
      onMediaServicesReset: () => {
        void this.handleMediaServicesReset();
      },
      onRemoteNext: () => {
        void this.next();
      },
      onRemotePrev: () => {
        void this.prev();
      },
    });
    this.initialized = true;
    this.emit();
  }

  subscribe(listener: PlaybackStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): PlaybackControllerSnapshot {
    const queueState = this.queue.getState();
    const baseTrack = this.queue.getCurrentTrack();
    const currentTrack = baseTrack
      ? (this.trackDetails.get(baseTrack.id) ?? baseTrack)
      : null;

    return {
      queue: queueState,
      currentTrack,
      playing: this.playing,
      isBuffering: this.isBuffering,
      isOfflineSource: this.isOfflineSource,
      activeQuality: this.activeQuality,
      activeSourceId: this.activeSourceId,
      progress: computeProgress(this.positionSec, this.durationSec),
      interrupted: this.interrupted,
      lastError: this.lastError ?? queueState.lastError,
    };
  }

  async playQueue(
    tracks: readonly PlayableTrack[],
    startIndex = 0
  ): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    this.trackDetails.clear();
    for (const track of tracks) {
      this.trackDetails.set(track.id, track);
    }
    this.queue.setQueue(tracks, startIndex);
    const current = this.getCurrentPlayableTrack();
    if (!current) {
      this.playing = false;
      this.emit();
      return false;
    }
    return this.loadCurrentTrack();
  }

  async playTrackAt(index: number): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    const target = this.queue.jumpTo(index);
    if (!target) {
      this.emit();
      return false;
    }
    return this.loadCurrentTrack();
  }

  async next(): Promise<boolean> {
    const nextTrack = this.queue.next({ auto: false });
    if (!nextTrack) {
      await this.pause();
      return false;
    }
    return this.loadCurrentTrack();
  }

  async prev(): Promise<boolean> {
    const prevTrack = this.queue.prev();
    if (!prevTrack) {
      await this.pause();
      return false;
    }
    return this.loadCurrentTrack();
  }

  async pause(): Promise<void> {
    this.interrupted = false;
    this.resumeAfterInterruption = false;
    await this.engine.pause();
    this.playing = false;
    this.queue.markTrackPaused();
    this.emit();
  }

  async resume(): Promise<void> {
    if (!this.getCurrentPlayableTrack()) return;
    if (this.lastError || !this.hasLoadedActiveTrack) {
      await this.loadCurrentTrack({ bypassUrlCache: true });
      return;
    }
    this.interrupted = false;
    this.resumeAfterInterruption = false;
    await this.engine.resume();
    this.playing = true;
    this.queue.markTrackPlaying();
    this.emit();
  }

  async togglePlayPause(): Promise<void> {
    if (this.playing) {
      await this.pause();
    } else {
      await this.resume();
    }
  }

  async seekTo(positionSec: number): Promise<void> {
    const snap = computeProgress(positionSec, this.durationSec);
    await this.engine.seekTo(snap.positionSec);
    this.positionSec = snap.positionSec;
    this.emit();
  }

  setPlayMode(mode: PlayMode): void {
    this.queue.setMode(mode);
    this.engine.setSingleLoop?.(mode === 'singleLoop');
    this.invalidateUpcomingPreload();
    this.emit();
  }

  setPreferredQuality(quality: AudioQuality): void {
    this.sourceManager.setPreferredQuality(quality);
    this.invalidateUpcomingPreload();
    this.emit();
  }

  invalidateUpcomingPreload(): void {
    this.preloadedTrackId = null;
    this.preloadedMeta = null;
    void this.engine.clearPreloaded?.();
    if (this.playing) {
      void this.preloadUpcomingTrack(this.loadGeneration);
    }
  }

  async downloadTrack(
    track: PlayableTrack,
    preferredQuality?: AudioQuality
  ): Promise<CachedTrackEntry> {
    if (!this.cacheManager) {
      throw new Error('Offline cache manager is not configured');
    }
    const resolved = await this.sourceManager.resolveMusicUrl({
      platform: track.source,
      musicInfo: toMusicInfoPayload(track),
      preferredQuality,
    });
    return this.cacheManager.downloadTrack({
      trackId: track.id,
      url: resolved.url,
      quality: resolved.quality,
    });
  }

  async downloadCurrentTrack(
    preferredQuality?: AudioQuality
  ): Promise<CachedTrackEntry> {
    const track = this.getCurrentPlayableTrack();
    if (!track) {
      throw new Error('No active track to download');
    }
    return this.downloadTrack(track, preferredQuality);
  }

  async handleSystemInterruption(event: AudioInterruptionEvent): Promise<void> {
    if (event.type === 'route_change_old_device_unavailable') {
      // Headphone unplugged: pause and do NOT auto-resume
      this.interrupted = true;
      this.resumeAfterInterruption = false;
      await this.engine.pause();
      this.playing = false;
      this.queue.markTrackPaused();
      this.emit();
      return;
    }

    if (event.type === 'began') {
      this.resumeAfterInterruption = this.playing;
      this.interrupted = true;
      await this.engine.pause();
      this.playing = false;
      this.queue.markTrackPaused();
      this.emit();
      return;
    }

    if (event.type === 'ended') {
      this.interrupted = false;
      const shouldResume = event.shouldResume && this.resumeAfterInterruption;
      this.resumeAfterInterruption = false;
      if (shouldResume && this.getCurrentPlayableTrack()) {
        await this.engine.resume();
        this.playing = true;
        this.queue.markTrackPlaying();
      }
      this.emit();
    }
  }

  async dispose(): Promise<void> {
    this.loadGeneration += 1;
    this.hasLoadedActiveTrack = false;
    this.preloadedTrackId = null;
    this.preloadedMeta = null;
    this.preloadInFlightTrackId = null;
    this.retriedFreshUrlTrackId = null;
    await this.engine.dispose();
    this.listeners.clear();
    this.initialized = false;
  }

  private getCurrentPlayableTrack(): PlayableTrack | null {
    const base = this.queue.getCurrentTrack();
    if (!base) return null;
    return this.trackDetails.get(base.id) ?? base;
  }

  private async loadCurrentTrack(options: { bypassUrlCache?: boolean } = {}): Promise<boolean> {
    const generation = ++this.loadGeneration;
    const track = this.getCurrentPlayableTrack();
    if (!track) {
      this.playing = false;
      this.emit();
      return false;
    }

    if (!options.bypassUrlCache) {
      this.retriedFreshUrlTrackId = null;
    }
    this.preloadedTrackId = null;
    this.preloadedMeta = null;
    this.engine.setSingleLoop?.(this.queue.getState().mode === 'singleLoop');

    const localFileUri = this.getPlayableLocalUri(track);
    if (!localFileUri && (track.isLocalUnsupportedOnIos || track.source === 'local')) {
      return this.handleActiveTrackError(
        `Local PC track "${track.name}" is not available on iOS`
      );
    }

    this.isBuffering = true;
    this.hasLoadedActiveTrack = false;
    this.lastError = null;
    this.positionSec = 0;
    this.durationSec = track.durationSec ?? 0;
    this.emit();

    try {
      const preferredQuality = this.sourceManager.getPreferredQuality();
      const cached = this.cacheManager
        ? await this.cacheManager.getCachedEntry(track.id, preferredQuality)
        : null;

      if (generation !== this.loadGeneration) return false;

      let playbackUrl: string;
      let resolvedQuality: AudioQuality;
      let resolvedSourceId: string | null;
      let offline = false;

      if (localFileUri) {
        playbackUrl = localFileUri;
        resolvedQuality = this.inferLocalQuality(track);
        resolvedSourceId = 'local-file';
        offline = true;
      } else if (cached) {
        playbackUrl = cached.fileUri;
        resolvedQuality = cached.quality;
        resolvedSourceId = 'offline-cache';
        offline = true;
      } else {
        const resolved = await this.resolveWithAlternatives(track, {
          preferredQuality,
          bypassCache: options.bypassUrlCache,
        });
        if (generation !== this.loadGeneration) return false;
        playbackUrl = resolved.url;
        resolvedQuality = resolved.quality;
        resolvedSourceId = resolved.sourceId;
      }

      const metadata = toNowPlaying(track);
      await this.engine.loadAndPlay({
        url: playbackUrl,
        metadata,
      });

      if (generation !== this.loadGeneration) return false;

      if (!track.picUrl) {
        void this.applyLockScreenCover(track, generation);
      }

      this.isOfflineSource = offline;
      this.activeQuality = resolvedQuality;
      this.activeSourceId = resolvedSourceId;
      this.hasLoadedActiveTrack = true;
      this.isBuffering = false;
      this.playing = true;
      this.interrupted = false;
      this.queue.markTrackPlaying();
      this.emit();

      // If current track came from local offline storage, it uses zero network
      // bandwidth so we can immediately prepare the upcoming track.
      if (offline) {
        void this.preloadUpcomingTrack(generation);
      }

      return true;
    } catch (err) {
      if (generation !== this.loadGeneration) return false;
      const reason = err instanceof Error ? err.message : String(err);
      return this.handleActiveTrackError(reason, false);
    }
  }

  private async resolveWithAlternatives(
    track: PlayableTrack,
    params: { preferredQuality: AudioQuality; bypassCache?: boolean }
  ): Promise<ResolvedMusicUrl> {
    try {
      return await this.sourceManager.resolveMusicUrl({
        platform: track.source,
        musicInfo: toMusicInfoPayload(track),
        preferredQuality: params.preferredQuality,
        bypassCache: params.bypassCache,
      });
    } catch (primaryErr) {
      const finder = this.findAlternativeTracks;
      if (!finder) throw primaryErr;

      let alternatives: readonly PlayableTrack[] = [];
      try {
        alternatives = await finder(track);
      } catch {
        alternatives = [];
      }

      for (const alt of alternatives) {
        try {
          return await this.sourceManager.resolveMusicUrl({
            platform: alt.source,
            musicInfo: toMusicInfoPayload(alt),
            preferredQuality: params.preferredQuality,
            bypassCache: params.bypassCache,
          });
        } catch {
          // try next matching candidate
        }
      }

      const baseMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
      throw new Error(
        alternatives.length > 0
          ? `${baseMsg} (đã thử đổi sang ${alternatives.length} bản khớp trên nền tảng khác nhưng đều lỗi)`
          : baseMsg
      );
    }
  }

  private async applyLockScreenCover(track: PlayableTrack, generation: number): Promise<void> {
    try {
      const url = await getCoverResolver().resolve(track);
      if (!url || generation !== this.loadGeneration) return;
      await this.engine.updateNowPlaying(toNowPlaying(track, url));
    } catch {
      // Artwork is best-effort
    }
  }

  private async preloadUpcomingTrack(expectedGeneration: number): Promise<void> {
    if (expectedGeneration !== this.loadGeneration) return;
    const current = this.getCurrentPlayableTrack();
    const nextBase = this.queue.peekNext({ auto: true });
    if (!nextBase || !current || nextBase.id === current.id) {
      return;
    }
    const nextTrack: PlayableTrack = this.trackDetails.get(nextBase.id) ?? nextBase;
    const nextLocalUri = this.getPlayableLocalUri(nextTrack);
    if (!nextLocalUri && (nextTrack.isLocalUnsupportedOnIos || nextTrack.source === 'local')) {
      return;
    }
    if (
      this.preloadedTrackId === nextTrack.id ||
      this.preloadInFlightTrackId === nextTrack.id
    ) {
      return;
    }

    this.preloadInFlightTrackId = nextTrack.id;
    try {
      const preferredQuality = this.sourceManager.getPreferredQuality();
      const cached = this.cacheManager
        ? await this.cacheManager.getCachedEntry(nextTrack.id, preferredQuality)
        : null;

      if (expectedGeneration !== this.loadGeneration) return;

      let playbackUrl: string;
      let resolvedQuality: AudioQuality;
      let resolvedSourceId: string | null;
      let isOffline = false;

      if (nextLocalUri) {
        playbackUrl = nextLocalUri;
        resolvedQuality = this.inferLocalQuality(nextTrack);
        resolvedSourceId = 'local-file';
        isOffline = true;
      } else if (cached) {
        playbackUrl = cached.fileUri;
        resolvedQuality = cached.quality;
        resolvedSourceId = 'offline-cache';
        isOffline = true;
      } else {
        const resolved = await this.resolveWithAlternatives(nextTrack, { preferredQuality });
        playbackUrl = resolved.url;
        resolvedQuality = resolved.quality;
        resolvedSourceId = resolved.sourceId;
      }

      if (expectedGeneration !== this.loadGeneration) return;

      await this.engine.preloadNext?.({
        url: playbackUrl,
        metadata: toNowPlaying(nextTrack),
      });

      if (expectedGeneration === this.loadGeneration) {
        this.preloadedTrackId = nextTrack.id;
        this.preloadedMeta = {
          trackId: nextTrack.id,
          quality: resolvedQuality,
          sourceId: resolvedSourceId,
          isOffline,
        };
      }
    } catch {
      // Preload failures are non-fatal; loadCurrentTrack will resolve normally on advance
    } finally {
      if (this.preloadInFlightTrackId === nextTrack.id) {
        this.preloadInFlightTrackId = null;
      }
    }
  }

  private async handleNativeTrackChanged(event: NativeTrackChangeEvent): Promise<void> {
    const generation = ++this.loadGeneration;
    if (event.direction === 'prev') {
      const prevTrack = this.queue.prev();
      this.preloadedTrackId = null;
      this.preloadedMeta = null;
      this.retriedFreshUrlTrackId = null;
      this.positionSec = 0;
      this.durationSec = prevTrack?.durationSec ?? 0;
      this.lastError = null;
      this.playing = Boolean(prevTrack);
      this.isBuffering = false;
      this.emit();
      return;
    }

    const nextTrack = this.queue.next({ auto: true });
    if (!nextTrack) {
      this.playing = false;
      this.isBuffering = false;
      this.emit();
      return;
    }

    const matchedMeta =
      this.preloadedMeta && this.preloadedMeta.trackId === nextTrack.id
        ? this.preloadedMeta
        : null;

    this.preloadedTrackId = null;
    this.preloadedMeta = null;
    this.retriedFreshUrlTrackId = null;
    this.positionSec = 0;
    this.durationSec = nextTrack.durationSec ?? 0;
    this.lastError = null;
    this.hasLoadedActiveTrack = true;
    this.playing = true;
    this.isBuffering = false;
    this.interrupted = false;
    if (matchedMeta) {
      this.activeQuality = matchedMeta.quality;
      this.activeSourceId = matchedMeta.sourceId;
      this.isOfflineSource = matchedMeta.isOffline;
    }
    this.queue.markTrackPlaying();
    this.emit();

    // Immediately pre-queue track N+2 into native AVQueuePlayer while track N+1 is playing
    void this.preloadUpcomingTrack(generation);
  }

  private async handleTrackFinished(): Promise<void> {
    const nextTrack = this.queue.next({ auto: true });
    if (!nextTrack) {
      this.playing = false;
      this.isBuffering = false;
      this.emit();
      return;
    }
    await this.loadCurrentTrack();
  }

  private async handleActiveTrackError(
    reason: string,
    fromNativePlayback = false
  ): Promise<boolean> {
    const current = this.getCurrentPlayableTrack();
    if (
      fromNativePlayback &&
      current &&
      !this.isOfflineSource &&
      this.retriedFreshUrlTrackId !== current.id
    ) {
      // Cached/signed CDN link may have expired or source returned an unplayable stream —
      // demote the failing source for this platform, clear cache, and retry once.
      this.retriedFreshUrlTrackId = current.id;
      if (this.activeSourceId && this.activeSourceId !== 'offline-cache') {
        this.sourceManager.markSourceFailed(this.activeSourceId, current.source);
      }
      this.sourceManager.invalidateCachedUrl(current.source, toMusicInfoPayload(current));
      await this.engine.clearPreloaded?.();
      return this.loadCurrentTrack({ bypassUrlCache: true });
    }

    this.lastError = reason;
    this.hasLoadedActiveTrack = false;
    this.isBuffering = false;
    this.playing = false;

    // When the custom source server itself is unreachable (e.g. token/network timeout),
    // stop immediately instead of burning through the whole queue.
    if (!fromNativePlayback && isSourceTransportFailure(reason)) {
      await this.engine.pause();
      this.queue.markTrackPaused();
      this.emit();
      return false;
    }

    const result = this.queue.handlePlaybackError(reason);
    if (result.action === 'stopped' || !result.nextTrack) {
      await this.engine.pause();
      this.emit();
      return false;
    }

    this.emit();
    return this.loadCurrentTrack();
  }

  private async handleMediaServicesReset(): Promise<void> {
    try {
      await this.engine.configureBackgroundSession();
      if (this.getCurrentPlayableTrack()) {
        await this.loadCurrentTrack();
      }
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.playing = false;
      this.emit();
    }
  }

  private handleEngineStatus(snap: AudioPlaybackSnapshot): void {
    this.playing = snap.playing;
    this.isBuffering = snap.isBuffering;
    if (Number.isFinite(snap.positionSec)) {
      this.positionSec = snap.positionSec;
    }
    if (Number.isFinite(snap.durationSec) && snap.durationSec > 0) {
      this.durationSec = snap.durationSec;
    }
    if (snap.playing && !snap.isBuffering && snap.positionSec >= 1) {
      void this.preloadUpcomingTrack(this.loadGeneration);
    }
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

export function createPlaybackController(
  options: PlaybackControllerOptions
): PlaybackController {
  return new PlaybackController(options);
}
