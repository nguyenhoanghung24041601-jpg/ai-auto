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

export interface AudioEnginePort {
  configureBackgroundSession(): Promise<void>;
  loadAndPlay(options: AudioLoadOptions): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seekTo(positionSec: number): Promise<void>;
  updateNowPlaying(metadata: NowPlayingMetadata): Promise<void>;
  dispose(): Promise<void>;
}
