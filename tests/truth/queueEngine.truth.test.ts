import { describe, expect, it } from 'vitest';
import { computeProgress, createQueueEngine, QueueTrack } from '@/core/queue';

const TRACKS: QueueTrack[] = [
  { id: 't1', name: 'Track 1', singer: 'Artist A', source: 'kw', durationSec: 180 },
  { id: 't2', name: 'Track 2', singer: 'Artist B', source: 'kg', durationSec: 200 },
  { id: 't3', name: 'Track 3', singer: 'Artist C', source: 'tx', durationSec: 240 },
  { id: 't4', name: 'Track 4', singer: 'Artist D', source: 'wy', durationSec: 150 },
];

describe('Truth Invariants: Playback Queue State Machine', () => {
  it('never crashes or produces NaN on empty queue operations', () => {
    const engine = createQueueEngine([]);
    expect(engine.getCurrentTrack()).toBeNull();
    expect(engine.getState().currentIndex).toBe(-1);

    expect(engine.next({ auto: true })).toBeNull();
    expect(engine.next({ auto: false })).toBeNull();
    expect(engine.prev()).toBeNull();
    expect(engine.jumpTo(0)).toBeNull();
    expect(engine.jumpTo(Number.NaN)).toBeNull();
    expect(engine.removeTrack('missing')).toMatchObject({ currentIndex: -1, status: 'idle' });
    expect(engine.moveTrack(0, 1)).toMatchObject({ currentIndex: -1, status: 'idle' });

    const errRes = engine.handlePlaybackError('empty');
    expect(errRes.action).toBe('stopped');
    expect(errRes.nextTrack).toBeNull();
    expect(Number.isNaN(errRes.state.currentIndex)).toBe(false);
  });

  it('handles listLoop, list, singleLoop, and none modes accurately', () => {
    const engine = createQueueEngine(TRACKS, { mode: 'listLoop' });
    expect(engine.getCurrentTrack()?.id).toBe('t1');

    expect(engine.next({ auto: true })?.id).toBe('t2');
    expect(engine.next({ auto: true })?.id).toBe('t3');
    expect(engine.next({ auto: true })?.id).toBe('t4');
    expect(engine.next({ auto: true })?.id).toBe('t1');
    expect(engine.prev()?.id).toBe('t4');

    engine.setMode('list');
    engine.jumpTo(3);
    expect(engine.next({ auto: true })).toBeNull();
    expect(engine.getState().status).toBe('ended');

    engine.setMode('singleLoop');
    engine.jumpTo(1);
    expect(engine.next({ auto: true })?.id).toBe('t2');
    expect(engine.next({ auto: false })?.id).toBe('t3');

    engine.setMode('none');
    expect(engine.next({ auto: true })).toBeNull();
    expect(engine.getState().status).toBe('ended');
    expect(engine.next({ auto: false })?.id).toBe('t4');
  });

  it('visits every track in random cycle without repeats and traverses prev() via history', () => {
    let seed = 42;
    const deterministicRng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const engine = createQueueEngine(TRACKS, {
      mode: 'random',
      rng: deterministicRng,
    });

    const visited: string[] = [engine.getCurrentTrack()!.id];
    for (let i = 0; i < TRACKS.length - 1; i += 1) {
      const next = engine.next({ auto: true });
      expect(next).not.toBeNull();
      visited.push(next!.id);
    }

    expect(new Set(visited).size).toBe(TRACKS.length);

    for (let i = visited.length - 2; i >= 0; i -= 1) {
      expect(engine.prev()?.id).toBe(visited[i]);
    }
  });

  it('preserves active track across insertNext, removeTrack, moveTrack, and invalid indices', () => {
    const engine = createQueueEngine(TRACKS);
    engine.setQueue(TRACKS, Number.NaN);
    expect(engine.getState().currentIndex).toBe(0);

    engine.jumpTo(2); // t3
    engine.insertNext({ id: 't5', name: 'Track 5', singer: 'E', source: 'kw' });
    expect(engine.getState().tracks.map((t) => t.id)).toEqual(['t1', 't2', 't3', 't5', 't4']);
    expect(engine.getCurrentTrack()?.id).toBe('t3');

    engine.removeTrack('t1');
    expect(engine.getCurrentTrack()?.id).toBe('t3');
    expect(engine.getState().currentIndex).toBe(1);

    engine.moveTrack(1, 3);
    expect(engine.getCurrentTrack()?.id).toBe('t3');
    expect(engine.getState().currentIndex).toBe(3);

    engine.setQueue(TRACKS, 999);
    expect(engine.getState().currentIndex).toBe(TRACKS.length - 1);
  });

  it('halts after at most tracks.length consecutive playback errors (no infinite skip loop)', () => {
    const engine = createQueueEngine(TRACKS, {
      mode: 'listLoop',
      autoSkipOnError: true,
    });

    const r1 = engine.handlePlaybackError('HTTP 403');
    expect(r1.action).toBe('skipped');
    expect(r1.nextTrack?.id).toBe('t2');

    const r2 = engine.handlePlaybackError('HTTP 403');
    expect(r2.action).toBe('skipped');
    expect(r2.nextTrack?.id).toBe('t3');

    const r3 = engine.handlePlaybackError('HTTP 403');
    expect(r3.action).toBe('skipped');
    expect(r3.nextTrack?.id).toBe('t4');

    const r4 = engine.handlePlaybackError('HTTP 403');
    expect(r4.action).toBe('stopped');
    expect(r4.nextTrack).toBeNull();
    expect(r4.state.status).toBe('error');

    engine.markTrackPlaying();
    expect(engine.getState().consecutiveErrors).toBe(0);
    expect(engine.getState().status).toBe('playing');
  });

  it('clamps computeProgress safely and never emits NaN or Infinity', () => {
    for (const [pos, dur] of [
      [Number.NaN, 100],
      [10, Number.NaN],
      [10, 0],
      [-5, 100],
      [250, 100],
      [Number.POSITIVE_INFINITY, 100],
      [50, Number.POSITIVE_INFINITY],
    ]) {
      const snap = computeProgress(pos, dur);
      expect(Number.isFinite(snap.positionSec)).toBe(true);
      expect(Number.isFinite(snap.durationSec)).toBe(true);
      expect(Number.isFinite(snap.ratio)).toBe(true);
      expect(snap.ratio).toBeGreaterThanOrEqual(0);
      expect(snap.ratio).toBeLessThanOrEqual(1);
    }
  });
});
