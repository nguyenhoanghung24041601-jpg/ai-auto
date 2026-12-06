export interface NowPlayingMetadata {
  readonly title: string;
  readonly artist: string;
  readonly album?: string;
  readonly artworkUrl?: string;
  readonly durationSec?: number;
}

export interface AudioLoadOptions {
  readonly url: string;
  readonly headers?: Record<string, string>;
  readonly metadata: NowPlayingMetadata;
}

export interface AudioPlaybackSnapshot {
  readonly playing: boolean;
  readonly isBuffering: boolean;
  readonly isLoaded: boolean;
  readonly positionSec: number;
  readonly durationSec: number;
  readonly playbackRate: number;
}

export type AudioInterruptionEvent =
  | { readonly type: 'began'; readonly reason: 'call' | 'other_app' | 'system' }
  | { readonly type: 'ended'; readonly shouldResume: boolean }
  | { readonly type: 'route_change_old_device_unavailable' };

export interface NativeTrackChangeEvent {
  readonly direction: 'next' | 'prev';
  readonly url: string;
}

export interface AudioEngineEventHandlers {
  onStatusUpdate?: (snapshot: AudioPlaybackSnapshot) => void;
  onDidJustFinish?: () => void;
  onNativeTrackChanged?: (event: NativeTrackChangeEvent) => void;
  onPlaybackError?: (message: string) => void;
  onInterruption?: (event: AudioInterruptionEvent) => void;
  onMediaServicesReset?: () => void;
  onRemoteNext?: () => void;
  onRemotePrev?: () => void;
}

export interface AudioEnginePort {
  configureBackgroundSession(): Promise<void>;
  setEventHandlers?(handlers: AudioEngineEventHandlers): void;
  loadAndPlay(options: AudioLoadOptions): Promise<void>;
  preloadNext?(options: AudioLoadOptions): Promise<void>;
  clearPreloaded?(): Promise<void>;
  setSingleLoop?(enabled: boolean): void;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seekTo(positionSec: number): Promise<void>;
  setPlaybackRate?(rate: number): Promise<void>;
  setVolume?(volume: number): Promise<void>;
  setMuted?(muted: boolean): Promise<void>;
  updateNowPlaying(metadata: NowPlayingMetadata): Promise<void>;
  dispose(): Promise<void>;
}
