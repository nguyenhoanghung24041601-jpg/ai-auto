import {
  AudioEnginePort,
  AudioInterruptionEvent,
  AudioPlaybackSnapshot,
  NowPlayingMetadata,
} from '../audio';
import { AudioCacheManager, CachedTrackEntry } from '../cache';
import {
  AudioQuality,
  CustomSourceManager,
  LxMusicInfoPayload,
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
}

export type PlaybackStateListener = (snapshot: PlaybackControllerSnapshot) => void;

function toMusicInfoPayload(track: PlayableTrack): LxMusicInfoPayload {
  return {
    id: track.id,
    songmid: track.songmid ?? (track.meta?.songId as string | number | undefined) ?? track.id,
    hash: track.hash ?? (track.meta?.hash as string | undefined),
    name: track.name,
    singer: track.singer,
    albumName: track.albumName ?? (track.meta?.albumName as string | undefined),
    source: track.source,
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
  private loadGeneration = 0;

  constructor(options: PlaybackControllerOptions) {
    this.engine = options.engine;
    this.queue = options.queue;
    this.sourceManager = options.sourceManager;
    this.cacheManager = options.cacheManager;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await this.engine.configureBackgroundSession();
    this.engine.setEventHandlers?.({
      onStatusUpdate: (snap) => this.handleEngineStatus(snap),
      onDidJustFinish: () => {
        void this.handleTrackFinished();
      },
      onPlaybackError: (msg) => {
        void this.handleActiveTrackError(msg);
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
    this.emit();
  }

  setPreferredQuality(quality: AudioQuality): void {
    this.sourceManager.setPreferredQuality(quality);
    this.emit();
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
    await this.engine.dispose();
    this.listeners.clear();
    this.initialized = false;
  }

  private getCurrentPlayableTrack(): PlayableTrack | null {
    const base = this.queue.getCurrentTrack();
    if (!base) return null;
    return this.trackDetails.get(base.id) ?? base;
  }

  private async loadCurrentTrack(): Promise<boolean> {
    const generation = ++this.loadGeneration;
    const track = this.getCurrentPlayableTrack();
    if (!track) {
      this.playing = false;
      this.emit();
      return false;
    }

    if (track.isLocalUnsupportedOnIos || track.source === 'local') {
      return this.handleActiveTrackError(
        `Local PC track "${track.name}" is not available on iOS`
      );
    }

    this.isBuffering = true;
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

      if (cached) {
        playbackUrl = cached.fileUri;
        resolvedQuality = cached.quality;
        resolvedSourceId = 'offline-cache';
        offline = true;
      } else {
        const resolved = await this.sourceManager.resolveMusicUrl({
          platform: track.source,
          musicInfo: toMusicInfoPayload(track),
          preferredQuality,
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

      this.isOfflineSource = offline;
      this.activeQuality = resolvedQuality;
      this.activeSourceId = resolvedSourceId;
      this.isBuffering = false;
      this.playing = true;
      this.interrupted = false;
      this.queue.markTrackPlaying();
      this.emit();
      return true;
    } catch (err) {
      if (generation !== this.loadGeneration) return false;
      const reason = err instanceof Error ? err.message : String(err);
      return this.handleActiveTrackError(reason);
    }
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

  private async handleActiveTrackError(reason: string): Promise<boolean> {
    this.lastError = reason;
    this.isBuffering = false;
    this.playing = false;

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
