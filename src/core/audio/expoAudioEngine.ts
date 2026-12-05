import {
  AudioMetadata,
  AudioPlayer,
  AudioStatus,
  createAudioPlayer,
  setAudioModeAsync,
  setIsAudioActiveAsync,
} from 'expo-audio';
import {
  AudioEngineEventHandlers,
  AudioEnginePort,
  AudioLoadOptions,
  NowPlayingMetadata,
} from './types';

function toExpoMetadata(metadata: NowPlayingMetadata): AudioMetadata {
  return {
    title: metadata.title,
    artist: metadata.artist,
    ...(metadata.album ? { albumTitle: metadata.album } : {}),
    ...(metadata.artworkUrl ? { artworkUrl: metadata.artworkUrl } : {}),
  };
}

export class ExpoAudioEngine implements AudioEnginePort {
  private player: AudioPlayer | null = null;
  private statusSubscription: { remove(): void } | null = null;
  private handlers: AudioEngineEventHandlers = {};
  private sessionConfigured = false;
  private userRequestedPlay = false;
  private wasPlaying = false;
  private lastErrorReported: string | null = null;
  private currentMetadata: NowPlayingMetadata | null = null;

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

  async loadAndPlay(options: AudioLoadOptions): Promise<void> {
    if (!this.sessionConfigured) {
      await this.configureBackgroundSession();
    }

    this.lastErrorReported = null;
    this.currentMetadata = options.metadata;
    const source = {
      uri: options.url,
      headers: options.headers,
      name: options.metadata.title,
    };

    if (!this.player) {
      this.player = createAudioPlayer(source, {
        updateInterval: 500,
        keepAudioSessionActive: true,
        allowsExternalPlayback: true,
      });
      this.attachStatusListener(this.player);
    } else {
      this.player.replace(source);
    }

    this.player.setActiveForLockScreen(true, toExpoMetadata(options.metadata), {
      showNextTrack: true,
      showPreviousTrack: true,
      showSeekForward: true,
      showSeekBackward: true,
      seekForwardIntervalSeconds: 15,
      seekBackwardIntervalSeconds: 15,
      isLiveStream: false,
    });

    this.userRequestedPlay = true;
    this.player.play();
  }

  async pause(): Promise<void> {
    this.userRequestedPlay = false;
    this.wasPlaying = false;
    this.player?.pause();
  }

  async resume(): Promise<void> {
    if (!this.player) return;
    this.userRequestedPlay = true;
    this.player.play();
  }

  async seekTo(positionSec: number): Promise<void> {
    if (!this.player || !Number.isFinite(positionSec)) return;
    const safeSec = Math.max(0, positionSec);
    await this.player.seekTo(safeSec);
  }

  async setPlaybackRate(rate: number): Promise<void> {
    if (!this.player || !Number.isFinite(rate)) return;
    const clamped = Math.min(2, Math.max(0.5, rate));
    this.player.shouldCorrectPitch = true;
    this.player.setPlaybackRate(clamped);
  }

  async setVolume(volume: number): Promise<void> {
    if (!this.player || !Number.isFinite(volume)) return;
    this.player.volume = Math.min(1, Math.max(0, volume));
  }

  async setMuted(muted: boolean): Promise<void> {
    if (!this.player) return;
    this.player.muted = muted;
  }

  async updateNowPlaying(metadata: NowPlayingMetadata): Promise<void> {
    this.currentMetadata = metadata;
    if (!this.player) return;
    this.player.updateLockScreenMetadata(toExpoMetadata(metadata));
  }

  async dispose(): Promise<void> {
    this.userRequestedPlay = false;
    this.wasPlaying = false;
    this.statusSubscription?.remove();
    this.statusSubscription = null;
    if (this.player) {
      try {
        this.player.clearLockScreenControls();
      } catch {
        // Ignore cleanup errors on already-released native player
      }
      this.player.remove();
      this.player = null;
    }
    this.sessionConfigured = false;
  }

  private attachStatusListener(player: AudioPlayer): void {
    this.statusSubscription?.remove();
    this.statusSubscription = player.addListener(
      'playbackStatusUpdate',
      (status: AudioStatus) => {
        this.handleStatusUpdate(status);
      }
    );
  }

  private handleStatusUpdate(status: AudioStatus): void {
    const positionSec = Number.isFinite(status.currentTime) ? status.currentTime : 0;
    const durationSec = Number.isFinite(status.duration) ? status.duration : 0;

    this.handlers.onStatusUpdate?.({
      playing: status.playing,
      isBuffering: status.isBuffering,
      isLoaded: status.isLoaded,
      positionSec,
      durationSec,
      playbackRate: Number.isFinite(status.playbackRate) ? status.playbackRate : 1,
    });

    if (status.mediaServicesDidReset) {
      this.sessionConfigured = false;
      this.wasPlaying = false;
      this.handlers.onMediaServicesReset?.();
      return;
    }

    if (status.error && status.error !== this.lastErrorReported) {
      this.lastErrorReported = status.error;
      this.wasPlaying = false;
      this.handlers.onPlaybackError?.(status.error);
      return;
    }

    if (status.didJustFinish) {
      this.wasPlaying = false;
      this.handlers.onDidJustFinish?.();
      return;
    }

    // Detect unexpected OS pause (incoming phone call or headphones unplugged)
    if (
      this.wasPlaying &&
      this.userRequestedPlay &&
      !status.playing &&
      !status.isBuffering &&
      status.timeControlStatus === 'paused'
    ) {
      this.wasPlaying = false;
      this.userRequestedPlay = false;
      this.handlers.onInterruption?.({ type: 'began', reason: 'system' });
      return;
    }

    if (status.playing) {
      this.wasPlaying = true;
      this.lastErrorReported = null;
    }
  }
}

export function createExpoAudioEngine(): ExpoAudioEngine {
  return new ExpoAudioEngine();
}
