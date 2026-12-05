export type PlayMode = 'listLoop' | 'list' | 'singleLoop' | 'random' | 'none';

export type QueueStatus = 'idle' | 'playing' | 'paused' | 'ended' | 'error';

export interface QueueTrack {
  readonly id: string;
  readonly name: string;
  readonly singer: string;
  readonly source: string;
  readonly durationSec?: number;
  readonly picUrl?: string;
}

export interface QueueState {
  readonly tracks: readonly QueueTrack[];
  readonly currentIndex: number;
  readonly mode: PlayMode;
  readonly status: QueueStatus;
  readonly history: readonly number[];
  readonly shufflePool: readonly number[];
  readonly consecutiveErrors: number;
  readonly lastError: string | null;
}

export interface PlaybackErrorResult {
  readonly action: 'skipped' | 'stopped';
  readonly nextTrack: QueueTrack | null;
  readonly state: QueueState;
}

export interface ProgressSnapshot {
  readonly positionSec: number;
  readonly durationSec: number;
  readonly ratio: number;
}

export interface QueueEngineOptions {
  readonly mode?: PlayMode;
  readonly autoSkipOnError?: boolean;
  readonly rng?: () => number;
}
