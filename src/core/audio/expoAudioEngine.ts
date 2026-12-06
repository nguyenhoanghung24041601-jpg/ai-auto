import {
  AudioMetadata,
  AudioPlaylist,
  AudioPlaylistStatus,
  createAudioPlaylist,
  setAudioModeAsync,
  setIsAudioActiveAsync,
} from 'expo-audio';
import {
  AudioEngineEventHandlers,
  AudioEnginePort,
  AudioLoadOptions,
  NowPlayingMetadata,
} from './types';

const MAX_AUTO_PLAY_RETRIES = 4;
const STALE_FINISH_GUARD_MS = 500;
const PLAY_KICK_TIMER_MS = 350;
const LOAD_STALL_TIMEOUT_MS = 18000;

function toExpoMetadata(metadata: NowPlayingMetadata): AudioMetadata {
  return {
    title: metadata.title,
    artist: metadata.artist,
    ...(metadata.album ? { albumTitle: metadata.album } : {}),
    ...(metadata.artworkUrl ? { artworkUrl: metadata.artworkUrl } : {}),
  };
}

interface NativeQueueEntry {
  readonly url: string;
  readonly metadata: NowPlayingMetadata;
}

/**
 * Native iOS background-safe audio engine built on expo-audio's AudioPlaylist (AVQueuePlayer).
 *
 * Key advantages for locked-screen / background listening:
 * 1. Upcoming track is appended directly into the native AVQueuePlayer queue while the
 *    current track is still playing — iOS advances natively (actionAtItemEnd = .advance)
 *    with 0ms gap even when the screen is off and JS is throttled.
 * 2. AudioPlaylist implements supportsNextTrack / supportsPreviousTrack on iOS
 *    MPRemoteCommandCenter so Lock Screen & AirPods Next/Prev work natively.
 */
export class ExpoAudioEngine implements AudioEnginePort {
  private playlist: AudioPlaylist | null = null;
  private statusSubscription: { remove(): void } | null = null;
  private trackChangedSubscription: { remove(): void } | null = null;
  private handlers: AudioEngineEventHandlers = {};
  private sessionConfigured = false;
  private singleLoop = false;
  private userRequestedPlay = false;
  private wasPlaying = false;
  private isReplacing = false;
  private pendingPlayAfterLoad = false;
  private playRetryCount = 0;
  private finishHandledForLoad = false;
  private loadStartedAt = 0;
  private playKickTimer: ReturnType<typeof setTimeout> | null = null;
  private loadStallTimer: ReturnType<typeof setTimeout> | null = null;
  private entries: NativeQueueEntry[] = [];
  private activeEntryIndex = 0;

  setEventHandlers(handlers: AudioEngineEventHandlers): void {
    this.handlers = handlers;
  }

  async configureBackgroundSession(): Promise<void> {
    await setIsAudioActiveAsync(true);
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
      allowsRecording: false,
      shouldRouteThroughEarpiece: false,
    });
    this.sessionConfigured = true;
  }

  setSingleLoop(enabled: boolean): void {
    this.singleLoop = enabled;
    if (this.playlist) {
      this.playlist.loop = enabled ? 'single' : 'none';
    }
  }

  async loadAndPlay(options: AudioLoadOptions): Promise<void> {
    if (!this.sessionConfigured) {
      await this.configureBackgroundSession();
    }

    this.clearTimers();
    this.isReplacing = true;
    this.wasPlaying = false;
    this.pendingPlayAfterLoad = true;
    this.playRetryCount = 0;
    this.finishHandledForLoad = false;
    this.loadStartedAt = Date.now();

    const source = {
      uri: options.url,
      headers: options.headers,
      name: options.metadata.title,
    };

    this.entries = [{ url: options.url, metadata: options.metadata }];
    this.activeEntryIndex = 0;

    try {
      if (!this.playlist) {
        this.playlist = createAudioPlaylist({
          sources: [source],
          updateInterval: 500,
          loop: this.singleLoop ? 'single' : 'none',
        });
        this.attachListeners(this.playlist);
      } else {
        this.playlist.clear();
        this.playlist.loop = this.singleLoop ? 'single' : 'none';
        this.playlist.add(source);
      }

      this.playlist.setActiveForLockScreen(true, toExpoMetadata(options.metadata), {
        showNextTrack: true,
        showPreviousTrack: true,
        showSeekForward: false,
        showSeekBackward: false,
        isLiveStream: false,
      });

      this.userRequestedPlay = true;
      this.playlist.play();
    } finally {
      this.isReplacing = false;
    }

    this.schedulePlayKick();
    this.scheduleLoadStallWatchdog();
  }

  async preloadNext(options: AudioLoadOptions): Promise<void> {
    if (!this.playlist || !options.url || this.singleLoop) {
      return;
    }

    const nextIdx = this.activeEntryIndex + 1;
    const alreadyQueued = this.entries[nextIdx];
    if (alreadyQueued && alreadyQueued.url === options.url) {
      return;
    }

    // Remove any stale future items after activeEntryIndex without interrupting playback
    this.trimFutureItems();

    const source = {
      uri: options.url,
      headers: options.headers,
      name: options.metadata.title,
    };
    this.playlist.add(source);
    this.entries.push({ url: options.url, metadata: options.metadata });
  }

  async clearPreloaded(): Promise<void> {
    this.trimFutureItems();
  }

  async pause(): Promise<void> {
    this.clearTimers();
    this.userRequestedPlay = false;
    this.pendingPlayAfterLoad = false;
    this.wasPlaying = false;
    this.playlist?.pause();
  }

  async resume(): Promise<void> {
    if (!this.playlist) return;
    this.userRequestedPlay = true;
    this.pendingPlayAfterLoad = true;
    this.playRetryCount = 0;
    this.playlist.play();
    this.schedulePlayKick();
  }

  async seekTo(positionSec: number): Promise<void> {
    if (!this.playlist || !Number.isFinite(positionSec)) return;
    const safeSec = Math.max(0, positionSec);
    await this.playlist.seekTo(safeSec);
  }

  async setPlaybackRate(rate: number): Promise<void> {
    if (!this.playlist || !Number.isFinite(rate)) return;
    const clamped = Math.min(2, Math.max(0.5, rate));
    this.playlist.playbackRate = clamped;
  }

  async setVolume(volume: number): Promise<void> {
    if (!this.playlist || !Number.isFinite(volume)) return;
    this.playlist.volume = Math.min(1, Math.max(0, volume));
  }

  async setMuted(muted: boolean): Promise<void> {
    if (!this.playlist) return;
    this.playlist.muted = muted;
  }

  async updateNowPlaying(metadata: NowPlayingMetadata): Promise<void> {
    if (this.entries[this.activeEntryIndex]) {
      this.entries[this.activeEntryIndex] = {
        ...this.entries[this.activeEntryIndex],
        metadata,
      };
    }
    if (!this.playlist) return;
    this.playlist.updateLockScreenMetadata(toExpoMetadata(metadata));
  }

  async dispose(): Promise<void> {
    this.clearTimers();
    this.userRequestedPlay = false;
    this.pendingPlayAfterLoad = false;
    this.wasPlaying = false;
    this.isReplacing = false;
    this.entries = [];
    this.activeEntryIndex = 0;
    this.statusSubscription?.remove();
    this.statusSubscription = null;
    this.trackChangedSubscription?.remove();
    this.trackChangedSubscription = null;
    if (this.playlist) {
      try {
        this.playlist.clearLockScreenControls();
      } catch {
        // Ignore cleanup errors on already-released native playlist
      }
      this.playlist.destroy();
      this.playlist = null;
    }
    this.sessionConfigured = false;
  }

  private trimFutureItems(): void {
    if (!this.playlist) return;
    while (this.entries.length > this.activeEntryIndex + 1) {
      const removeIndex = this.entries.length - 1;
      try {
        this.playlist.remove(removeIndex);
      } catch {
        break;
      }
      this.entries.pop();
    }
  }

  private schedulePlayKick(): void {
    if (this.playKickTimer) {
      clearTimeout(this.playKickTimer);
    }
    this.playKickTimer = setTimeout(() => {
      this.playKickTimer = null;
      if (
        this.pendingPlayAfterLoad &&
        this.userRequestedPlay &&
        !this.isReplacing &&
        this.playlist &&
        !this.playlist.playing &&
        this.playlist.isLoaded &&
        this.playRetryCount < MAX_AUTO_PLAY_RETRIES
      ) {
        this.playRetryCount += 1;
        this.playlist.play();
      }
    }, PLAY_KICK_TIMER_MS);
  }

  private scheduleLoadStallWatchdog(): void {
    if (this.loadStallTimer) {
      clearTimeout(this.loadStallTimer);
    }
    this.loadStallTimer = setTimeout(() => {
      this.loadStallTimer = null;
      if (
        this.pendingPlayAfterLoad &&
        this.userRequestedPlay &&
        !this.isReplacing &&
        this.playlist &&
        !this.playlist.playing &&
        !this.playlist.isLoaded
      ) {
        this.pendingPlayAfterLoad = false;
        this.wasPlaying = false;
        this.handlers.onPlaybackError?.('Audio stream timed out while loading');
      }
    }, LOAD_STALL_TIMEOUT_MS);
  }

  private clearTimers(): void {
    if (this.playKickTimer) {
      clearTimeout(this.playKickTimer);
      this.playKickTimer = null;
    }
    if (this.loadStallTimer) {
      clearTimeout(this.loadStallTimer);
      this.loadStallTimer = null;
    }
  }

  private attachListeners(playlist: AudioPlaylist): void {
    this.statusSubscription?.remove();
    this.trackChangedSubscription?.remove();

    this.statusSubscription = playlist.addListener(
      'playlistStatusUpdate',
      (status: AudioPlaylistStatus) => {
        this.handleStatusUpdate(status);
      }
    );

    this.trackChangedSubscription = playlist.addListener(
      'trackChanged',
      ({ previousIndex, currentIndex }) => {
        this.handleNativeTrackChanged(previousIndex, currentIndex);
      }
    );
  }

  private handleNativeTrackChanged(previousIndex: number, currentIndex: number): void {
    if (this.isReplacing) return;
    if (currentIndex === this.activeEntryIndex) return;

    const entry = this.entries[currentIndex];
    if (!entry) return;

    const direction: 'next' | 'prev' = currentIndex > previousIndex ? 'next' : 'prev';
    this.activeEntryIndex = currentIndex;
    this.finishHandledForLoad = false;
    this.loadStartedAt = Date.now();
    this.playRetryCount = 0;

    if (this.playlist) {
      this.playlist.updateLockScreenMetadata(toExpoMetadata(entry.metadata));
      if (this.userRequestedPlay && !this.playlist.playing) {
        this.pendingPlayAfterLoad = true;
        this.playlist.play();
        this.schedulePlayKick();
      }
    }

    this.scheduleLoadStallWatchdog();
    this.handlers.onNativeTrackChanged?.({
      direction,
      url: entry.url,
    });
  }

  private handleStatusUpdate(status: AudioPlaylistStatus): void {
    if (this.isReplacing) {
      return;
    }

    const positionSec = Number.isFinite(status.currentTime) ? status.currentTime : 0;
    const durationSec = Number.isFinite(status.duration) ? status.duration : 0;

    this.handlers.onStatusUpdate?.({
      playing: status.playing,
      isBuffering:
        status.isBuffering || (this.pendingPlayAfterLoad && !status.playing),
      isLoaded: status.isLoaded,
      positionSec,
      durationSec,
      playbackRate: Number.isFinite(status.playbackRate) ? status.playbackRate : 1,
    });

    if (status.didJustFinish) {
      if (
        this.finishHandledForLoad ||
        Date.now() - this.loadStartedAt < STALE_FINISH_GUARD_MS
      ) {
        return;
      }
      this.clearTimers();
      this.finishHandledForLoad = true;
      this.wasPlaying = false;
      this.pendingPlayAfterLoad = false;
      this.handlers.onDidJustFinish?.();
      return;
    }

    if (status.playing) {
      this.clearTimers();
      this.wasPlaying = true;
      this.pendingPlayAfterLoad = false;
      this.playRetryCount = 0;
      return;
    }

    if (
      this.pendingPlayAfterLoad &&
      this.userRequestedPlay &&
      status.isLoaded &&
      !status.isBuffering &&
      this.playRetryCount < MAX_AUTO_PLAY_RETRIES
    ) {
      this.playRetryCount += 1;
      this.playlist?.play();
    }
  }
}

export function createExpoAudioEngine(): ExpoAudioEngine {
  return new ExpoAudioEngine();
}
