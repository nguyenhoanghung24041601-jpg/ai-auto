import {
  PlaybackErrorResult,
  PlayMode,
  ProgressSnapshot,
  QueueEngineOptions,
  QueueState,
  QueueTrack,
} from './types';

export function computeProgress(positionSec: number, durationSec: number): ProgressSnapshot {
  const safeDuration =
    Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const rawPos = Number.isFinite(positionSec) && positionSec > 0 ? positionSec : 0;
  const safePosition = safeDuration > 0 ? Math.min(rawPos, safeDuration) : 0;
  const ratio = safeDuration > 0 ? Math.min(1, Math.max(0, safePosition / safeDuration)) : 0;
  return {
    positionSec: safePosition,
    durationSec: safeDuration,
    ratio,
  };
}

function clampIndex(index: number, length: number): number {
  if (length <= 0) return -1;
  if (!Number.isFinite(index)) return 0;
  const intIdx = Math.trunc(index);
  if (intIdx < 0) return 0;
  if (intIdx >= length) return length - 1;
  return intIdx;
}

export class QueueEngine {
  private tracks: QueueTrack[] = [];
  private currentIndex = -1;
  private mode: PlayMode;
  private status: QueueState['status'] = 'idle';
  private history: number[] = [];
  private shufflePool: number[] = [];
  private upcomingRandomIndex: number | null = null;
  private consecutiveErrors = 0;
  private lastError: string | null = null;
  private readonly autoSkipOnError: boolean;
  private readonly rng: () => number;

  constructor(initialTracks: readonly QueueTrack[] = [], options: QueueEngineOptions = {}) {
    this.mode = options.mode ?? 'listLoop';
    this.autoSkipOnError = options.autoSkipOnError ?? true;
    this.rng = options.rng ?? Math.random;
    if (initialTracks.length > 0) {
      this.setQueue(initialTracks, 0);
    }
  }

  getState(): QueueState {
    return {
      tracks: [...this.tracks],
      currentIndex: this.currentIndex,
      mode: this.mode,
      status: this.status,
      history: [...this.history],
      shufflePool: [...this.shufflePool],
      consecutiveErrors: this.consecutiveErrors,
      lastError: this.lastError,
    };
  }

  getCurrentTrack(): QueueTrack | null {
    if (this.currentIndex < 0 || this.currentIndex >= this.tracks.length) {
      return null;
    }
    return this.tracks[this.currentIndex] ?? null;
  }

  peekNext(opts: { auto?: boolean } = {}): QueueTrack | null {
    const auto = opts.auto ?? true;
    if (this.tracks.length === 0 || this.currentIndex < 0) {
      return null;
    }
    if (this.mode === 'singleLoop' && auto) {
      return this.getCurrentTrack();
    }
    if (this.mode === 'none' && auto) {
      return null;
    }
    if (this.mode === 'random') {
      if (this.tracks.length === 1) {
        return this.getCurrentTrack();
      }
      if (
        this.upcomingRandomIndex !== null &&
        this.shufflePool.includes(this.upcomingRandomIndex)
      ) {
        return this.tracks[this.upcomingRandomIndex] ?? null;
      }
      if (this.shufflePool.length === 0) {
        this.rebuildShufflePool(this.currentIndex);
      }
      if (this.shufflePool.length === 0) {
        return null;
      }
      const poolIdx = Math.min(
        this.shufflePool.length - 1,
        Math.max(0, Math.floor(this.rng() * this.shufflePool.length))
      );
      const chosen = this.shufflePool[poolIdx];
      if (chosen === undefined) return null;
      this.upcomingRandomIndex = chosen;
      return this.tracks[chosen] ?? null;
    }
    const nextIdx = this.currentIndex + 1;
    if (nextIdx >= this.tracks.length) {
      if (this.mode === 'listLoop' || (this.mode === 'singleLoop' && !auto)) {
        return this.tracks[0] ?? null;
      }
      return null;
    }
    return this.tracks[nextIdx] ?? null;
  }

  setQueue(tracks: readonly QueueTrack[], startIndex = 0): QueueState {
    this.tracks = [...tracks];
    this.history = [];
    this.upcomingRandomIndex = null;
    this.consecutiveErrors = 0;
    this.lastError = null;
    if (this.tracks.length === 0) {
      this.currentIndex = -1;
      this.status = 'idle';
      this.shufflePool = [];
      return this.getState();
    }
    this.currentIndex = clampIndex(startIndex, this.tracks.length);
    this.status = 'playing';
    this.rebuildShufflePool(this.currentIndex);
    return this.getState();
  }

  setMode(mode: PlayMode): QueueState {
    this.mode = mode;
    this.upcomingRandomIndex = null;
    if (mode === 'random') {
      this.rebuildShufflePool(this.currentIndex);
    }
    return this.getState();
  }

  markTrackPlaying(): QueueState {
    if (this.tracks.length === 0 || this.currentIndex < 0) {
      this.status = 'idle';
      return this.getState();
    }
    this.status = 'playing';
    this.consecutiveErrors = 0;
    this.lastError = null;
    return this.getState();
  }

  markTrackPaused(): QueueState {
    if (this.tracks.length === 0 || this.currentIndex < 0) {
      this.status = 'idle';
      return this.getState();
    }
    this.status = 'paused';
    return this.getState();
  }

  jumpTo(index: number): QueueTrack | null {
    if (this.tracks.length === 0 || !Number.isFinite(index)) {
      return null;
    }
    const target = Math.trunc(index);
    if (target < 0 || target >= this.tracks.length) {
      return null;
    }
    if (this.currentIndex >= 0 && this.currentIndex !== target) {
      this.history.push(this.currentIndex);
    }
    this.currentIndex = target;
    this.status = 'playing';
    this.upcomingRandomIndex = null;
    this.consecutiveErrors = 0;
    this.lastError = null;
    this.removeFromShufflePool(target);
    return this.getCurrentTrack();
  }

  next(opts: { auto?: boolean } = {}): QueueTrack | null {
    const auto = opts.auto ?? false;
    if (this.tracks.length === 0 || this.currentIndex < 0) {
      this.currentIndex = -1;
      this.status = 'idle';
      return null;
    }

    if (this.mode === 'singleLoop' && auto) {
      this.status = 'playing';
      return this.getCurrentTrack();
    }

    if (this.mode === 'none' && auto) {
      this.status = 'ended';
      return null;
    }

    if (this.mode === 'random') {
      return this.advanceRandom();
    }

    const nextIdx = this.currentIndex + 1;
    if (nextIdx >= this.tracks.length) {
      if (this.mode === 'listLoop' || (this.mode === 'singleLoop' && !auto)) {
        if (this.tracks.length > 1 || this.currentIndex !== 0) {
          this.history.push(this.currentIndex);
        }
        this.currentIndex = 0;
        this.status = 'playing';
        return this.getCurrentTrack();
      }
      this.status = 'ended';
      return null;
    }

    this.history.push(this.currentIndex);
    this.currentIndex = nextIdx;
    this.status = 'playing';
    return this.getCurrentTrack();
  }

  prev(): QueueTrack | null {
    if (this.tracks.length === 0 || this.currentIndex < 0) {
      this.currentIndex = -1;
      this.status = 'idle';
      return null;
    }

    this.upcomingRandomIndex = null;
    while (this.history.length > 0) {
      const prevIdx = this.history.pop();
      if (prevIdx !== undefined && prevIdx >= 0 && prevIdx < this.tracks.length) {
        this.currentIndex = prevIdx;
        this.status = 'playing';
        return this.getCurrentTrack();
      }
    }

    if (this.mode === 'random') {
      return this.advanceRandom();
    }

    const prevIdx = this.currentIndex - 1;
    if (prevIdx < 0) {
      if (this.mode === 'listLoop' || this.mode === 'singleLoop') {
        this.currentIndex = this.tracks.length - 1;
      } else {
        this.currentIndex = 0;
      }
    } else {
      this.currentIndex = prevIdx;
    }
    this.status = 'playing';
    return this.getCurrentTrack();
  }

  insertNext(track: QueueTrack): QueueState {
    if (this.tracks.length === 0 || this.currentIndex < 0) {
      return this.setQueue([track], 0);
    }
    const existingIdx = this.tracks.findIndex((t) => t.id === track.id);
    if (existingIdx === this.currentIndex) {
      return this.getState();
    }
    if (existingIdx >= 0) {
      const targetInsert =
        existingIdx < this.currentIndex ? this.currentIndex : this.currentIndex + 1;
      return this.moveTrack(existingIdx, targetInsert);
    }

    const insertAt = this.currentIndex + 1;
    this.tracks.splice(insertAt, 0, track);
    this.upcomingRandomIndex = null;
    this.history = this.history.map((idx) => (idx >= insertAt ? idx + 1 : idx));
    this.shufflePool = this.shufflePool.map((idx) => (idx >= insertAt ? idx + 1 : idx));
    this.shufflePool.push(insertAt);
    return this.getState();
  }

  removeTrack(trackId: string): QueueState {
    const idx = this.tracks.findIndex((t) => t.id === trackId);
    if (idx < 0) return this.getState();

    this.tracks.splice(idx, 1);
    this.upcomingRandomIndex = null;
    if (this.tracks.length === 0) {
      this.currentIndex = -1;
      this.status = 'idle';
      this.history = [];
      this.shufflePool = [];
      return this.getState();
    }

    this.history = this.history
      .filter((h) => h !== idx)
      .map((h) => (h > idx ? h - 1 : h));
    this.shufflePool = this.shufflePool
      .filter((s) => s !== idx)
      .map((s) => (s > idx ? s - 1 : s));

    if (idx < this.currentIndex) {
      this.currentIndex -= 1;
    } else if (idx === this.currentIndex) {
      if (this.currentIndex >= this.tracks.length) {
        this.currentIndex = 0;
      }
    }
    return this.getState();
  }

  moveTrack(fromIndex: number, toIndex: number): QueueState {
    if (
      this.tracks.length <= 1 ||
      !Number.isFinite(fromIndex) ||
      !Number.isFinite(toIndex)
    ) {
      return this.getState();
    }
    const from = Math.trunc(fromIndex);
    const to = Math.trunc(toIndex);
    if (
      from < 0 ||
      from >= this.tracks.length ||
      to < 0 ||
      to >= this.tracks.length ||
      from === to
    ) {
      return this.getState();
    }

    const activeTrackId = this.getCurrentTrack()?.id ?? null;
    const [moved] = this.tracks.splice(from, 1);
    this.tracks.splice(to, 0, moved);

    if (activeTrackId !== null) {
      const newActiveIdx = this.tracks.findIndex((t) => t.id === activeTrackId);
      if (newActiveIdx >= 0) {
        this.currentIndex = newActiveIdx;
      }
    }
    this.history = [];
    this.upcomingRandomIndex = null;
    this.rebuildShufflePool(this.currentIndex);
    return this.getState();
  }

  handlePlaybackError(reason: string): PlaybackErrorResult {
    this.lastError = reason;
    if (this.tracks.length === 0 || this.currentIndex < 0) {
      this.status = 'error';
      return { action: 'stopped', nextTrack: null, state: this.getState() };
    }

    this.consecutiveErrors += 1;
    if (!this.autoSkipOnError || this.consecutiveErrors >= this.tracks.length) {
      this.status = 'error';
      return { action: 'stopped', nextTrack: null, state: this.getState() };
    }

    const nextTrack = this.next({ auto: false });
    if (!nextTrack) {
      this.status = 'error';
      return { action: 'stopped', nextTrack: null, state: this.getState() };
    }

    return { action: 'skipped', nextTrack, state: this.getState() };
  }

  private advanceRandom(): QueueTrack | null {
    if (this.tracks.length === 1) {
      this.status = 'playing';
      return this.getCurrentTrack();
    }
    if (this.shufflePool.length === 0) {
      this.rebuildShufflePool(this.currentIndex);
    }
    let chosen: number | undefined;
    if (this.upcomingRandomIndex !== null) {
      const prePickedIdx = this.shufflePool.indexOf(this.upcomingRandomIndex);
      this.upcomingRandomIndex = null;
      if (prePickedIdx >= 0) {
        [chosen] = this.shufflePool.splice(prePickedIdx, 1);
      }
    }
    if (chosen === undefined) {
      const poolIdx = Math.min(
        this.shufflePool.length - 1,
        Math.max(0, Math.floor(this.rng() * this.shufflePool.length))
      );
      [chosen] = this.shufflePool.splice(poolIdx, 1);
    }
    if (chosen === undefined) {
      this.status = 'ended';
      return null;
    }
    this.history.push(this.currentIndex);
    this.currentIndex = chosen;
    this.status = 'playing';
    return this.getCurrentTrack();
  }

  private rebuildShufflePool(excludeIndex: number): void {
    const pool: number[] = [];
    for (let i = 0; i < this.tracks.length; i += 1) {
      if (i !== excludeIndex) {
        pool.push(i);
      }
    }
    this.shufflePool = pool;
  }

  private removeFromShufflePool(index: number): void {
    this.shufflePool = this.shufflePool.filter((i) => i !== index);
  }
}

export function createQueueEngine(
  initialTracks: readonly QueueTrack[] = [],
  options: QueueEngineOptions = {}
): QueueEngine {
  return new QueueEngine(initialTracks, options);
}
