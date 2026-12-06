import { describe, expect, it } from 'vitest';
import {
  AudioEngineEventHandlers,
  AudioEnginePort,
  AudioLoadOptions,
  NowPlayingMetadata,
} from '@/core/audio';
import { AudioCacheManager, CacheFileSystemPort } from '@/core/cache';
import { createCustomSourceManager } from '@/core/custom-source';
import { createPlaybackController, PlayableTrack } from '@/core/player';
import { createQueueEngine } from '@/core/queue';

class FakeAudioEngine implements AudioEnginePort {
  sessionConfigured = 0;
  loads: AudioLoadOptions[] = [];
  preloads: AudioLoadOptions[] = [];
  clearPreloadedCalls = 0;
  paused = 0;
  resumed = 0;
  seeks: number[] = [];
  nowPlayingUpdates: NowPlayingMetadata[] = [];
  handlers: AudioEngineEventHandlers = {};

  async configureBackgroundSession(): Promise<void> {
    this.sessionConfigured += 1;
  }

  setEventHandlers(handlers: AudioEngineEventHandlers): void {
    this.handlers = handlers;
  }

  async loadAndPlay(options: AudioLoadOptions): Promise<void> {
    this.loads.push(options);
  }

  async preloadNext(options: AudioLoadOptions): Promise<void> {
    this.preloads.push(options);
  }

  async clearPreloaded(): Promise<void> {
    this.clearPreloadedCalls += 1;
  }

  async pause(): Promise<void> {
    this.paused += 1;
  }

  async resume(): Promise<void> {
    this.resumed += 1;
  }

  async seekTo(positionSec: number): Promise<void> {
    this.seeks.push(positionSec);
  }

  async updateNowPlaying(metadata: NowPlayingMetadata): Promise<void> {
    this.nowPlayingUpdates.push(metadata);
  }

  async dispose(): Promise<void> {
    // No-op
  }
}

class MemoryFs implements CacheFileSystemPort {
  readonly files = new Map<string, number>();
  async ensureCacheDir(): Promise<void> {}
  async downloadToFile(params: { fileName: string }) {
    const uri = `file:///offline/${params.fileName}`;
    this.files.set(uri, 2048);
    return { fileUri: uri, sizeBytes: 2048 };
  }
  async exists(fileUri: string): Promise<boolean> {
    return this.files.has(fileUri);
  }
  async deleteFile(fileUri: string): Promise<void> {
    this.files.delete(fileUri);
  }
}

const TEST_SOURCE_SCRIPT = `/*!
 * @name Test Source
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, async ({ action, info }) => {
  if (action !== 'musicUrl') return null;
  if (info.musicInfo.songmid === 'broken') {
    throw new Error('Track URL expired');
  }
  return 'https://stream.audio.test/' + info.musicInfo.songmid + '_' + info.type + '.flac';
});
send(EVENT_NAMES.inited, {
  status: true,
  sources: {
    kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac'] }
  }
});`;

const TRACKS: PlayableTrack[] = [
  {
    id: 'kw_1',
    songmid: '1',
    name: 'Song One',
    singer: 'Artist 1',
    albumName: 'Album 1',
    picUrl: 'https://img.audio.test/1.jpg',
    source: 'kw',
    durationSec: 210,
  },
  {
    id: 'kw_broken',
    songmid: 'broken',
    name: 'Broken Track',
    singer: 'Artist 2',
    source: 'kw',
    durationSec: 180,
  },
  {
    id: 'kw_3',
    songmid: '3',
    name: 'Song Three',
    singer: 'Artist 3',
    source: 'kw',
    durationSec: 200,
  },
];

describe('PlaybackController (Phase 2)', () => {
  it('configures iOS background session, populates Lock Screen metadata, and auto-skips broken URLs', async () => {
    const engine = new FakeAudioEngine();
    const queue = createQueueEngine([], { mode: 'listLoop', autoSkipOnError: true });
    const sourceManager = createCustomSourceManager({ defaultQuality: 'flac' });
    await sourceManager.addFromScript(TEST_SOURCE_SCRIPT, { id: 'src_1' });
    const cacheManager = new AudioCacheManager({ fs: new MemoryFs() });

    const controller = createPlaybackController({
      engine,
      queue,
      sourceManager,
      cacheManager,
    });

    const ok = await controller.playQueue(TRACKS, 0);
    expect(ok).toBe(true);
    expect(engine.sessionConfigured).toBe(1);
    expect(engine.loads).toHaveLength(1);
    expect(engine.loads[0].url).toBe('https://stream.audio.test/1_flac.flac');
    expect(engine.loads[0].metadata).toEqual({
      title: 'Song One',
      artist: 'Artist 1',
      album: 'Album 1',
      artworkUrl: 'https://img.audio.test/1.jpg',
      durationSec: 210,
    });

    // Simulate track finished -> next is kw_broken -> should auto-skip to kw_3!
    engine.handlers.onDidJustFinish?.();
    await new Promise((r) => setTimeout(r, 20));

    expect(controller.getSnapshot().currentTrack?.id).toBe('kw_3');
    expect(engine.loads.at(-1)?.url).toBe('https://stream.audio.test/3_flac.flac');

    await controller.dispose();
    sourceManager.disposeAll();
  });

  it('prefers offline cached file over network resolution and handles phone call / headphone unplug interruptions', async () => {
    const engine = new FakeAudioEngine();
    const queue = createQueueEngine([], { mode: 'listLoop' });
    const sourceManager = createCustomSourceManager({ defaultQuality: 'flac' });
    await sourceManager.addFromScript(TEST_SOURCE_SCRIPT, { id: 'src_1' });
    const cacheManager = new AudioCacheManager({ fs: new MemoryFs() });

    const controller = createPlaybackController({
      engine,
      queue,
      sourceManager,
      cacheManager,
    });

    await controller.downloadTrack(TRACKS[0], 'flac');
    await controller.playQueue([TRACKS[0]], 0);

    const snap = controller.getSnapshot();
    expect(snap.isOfflineSource).toBe(true);
    expect(engine.loads[0].url).toBe('file:///offline/kw_1_flac.flac');

    // Phone call begins -> pauses; call ends with shouldResume=true -> resumes
    await controller.handleSystemInterruption({ type: 'began', reason: 'call' });
    expect(controller.getSnapshot().playing).toBe(false);
    expect(controller.getSnapshot().interrupted).toBe(true);

    await controller.handleSystemInterruption({ type: 'ended', shouldResume: true });
    expect(controller.getSnapshot().playing).toBe(true);
    expect(engine.resumed).toBe(1);

    // Headphone unplugged -> pauses and stays paused even if ended fires later
    await controller.handleSystemInterruption({
      type: 'route_change_old_device_unavailable',
    });
    expect(controller.getSnapshot().playing).toBe(false);
    await controller.handleSystemInterruption({ type: 'ended', shouldResume: true });
    expect(controller.getSnapshot().playing).toBe(false);

    await controller.dispose();
    sourceManager.disposeAll();
  });

  it('preloads upcoming track once active track is playing and reuses cached URL on auto-next', async () => {
    let resolveCallsForTrack3 = 0;
    const countingScript = `/*!
 * @name Counting Source
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send, request } = globalThis.lx;
on(EVENT_NAMES.request, async ({ action, info }) => {
  if (action !== 'musicUrl') return null;
  return new Promise((resolve, reject) => {
    request('https://api.test/url/' + info.musicInfo.songmid, (err, resp) => {
      if (err) return reject(err);
      resolve(resp.body.url);
    });
  });
});
send(EVENT_NAMES.inited, {
  status: true,
  sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['320k'] } }
});`;

    const engine = new FakeAudioEngine();
    const queue = createQueueEngine([], { mode: 'listLoop', autoSkipOnError: true });
    const sourceManager = createCustomSourceManager({
      defaultQuality: '320k',
      transport: async (req) => {
        if (req.url.endsWith('/3')) resolveCallsForTrack3 += 1;
        const id = req.url.split('/').pop() ?? '0';
        return {
          statusCode: 200,
          headers: { 'content-type': 'application/json' },
          bodyText: JSON.stringify({
            url: `https://stream.audio.test/${id}_v${resolveCallsForTrack3}.mp3`,
          }),
        };
      },
    });
    await sourceManager.addFromScript(countingScript, { id: 'src_count' });

    const controller = createPlaybackController({ engine, queue, sourceManager });
    await controller.playQueue([TRACKS[0], TRACKS[2]], 0);
    expect(engine.preloads).toHaveLength(0);

    // Track 1 plays smoothly past 1s -> triggers background preload for Track 2 (kw_3)
    engine.handlers.onStatusUpdate?.({
      playing: true,
      isBuffering: false,
      isLoaded: true,
      positionSec: 2,
      durationSec: 210,
      playbackRate: 1,
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(resolveCallsForTrack3).toBe(1);
    expect(engine.preloads).toHaveLength(1);
    expect(engine.preloads[0].url).toBe('https://stream.audio.test/3_v1.mp3');

    // Track 1 finishes -> auto-next reuses cached URL without hitting API a second time
    engine.handlers.onDidJustFinish?.();
    await new Promise((r) => setTimeout(r, 20));

    expect(controller.getSnapshot().currentTrack?.id).toBe('kw_3');
    expect(resolveCallsForTrack3).toBe(1);
    expect(engine.loads.at(-1)?.url).toBe('https://stream.audio.test/3_v1.mp3');

    // Simulate expired CDN link error on kw_3 -> invalidates cache and retries ONCE with fresh URL
    engine.handlers.onPlaybackError?.('HTTP 403 Forbidden');
    await new Promise((r) => setTimeout(r, 20));

    expect(controller.getSnapshot().currentTrack?.id).toBe('kw_3');
    expect(resolveCallsForTrack3).toBe(2);
    expect(engine.loads.at(-1)?.url).toBe('https://stream.audio.test/3_v2.mp3');

    await controller.dispose();
    sourceManager.disposeAll();
  });

  it('supports native AVQueuePlayer gapless trackChanged in shuffle mode and chains track N+2 preload', async () => {
    const engine = new FakeAudioEngine();
    const queue = createQueueEngine([], {
      mode: 'random',
      autoSkipOnError: true,
      rng: () => 0, // deterministically picks first item in shufflePool
    });
    const sourceManager = createCustomSourceManager({ defaultQuality: 'flac' });
    await sourceManager.addFromScript(TEST_SOURCE_SCRIPT, { id: 'src_shuffle' });

    const threeGoodTracks: PlayableTrack[] = [
      TRACKS[0],
      {
        id: 'kw_2',
        songmid: '2',
        name: 'Song Two',
        singer: 'Artist 2',
        source: 'kw',
        durationSec: 190,
      },
      TRACKS[2],
    ];

    const controller = createPlaybackController({ engine, queue, sourceManager });
    await controller.playQueue(threeGoodTracks, 0);
    expect(engine.loads).toHaveLength(1);

    // Track 1 plays smoothly -> pre-queues exact upcoming random track (kw_2) into native AVQueuePlayer
    engine.handlers.onStatusUpdate?.({
      playing: true,
      isBuffering: false,
      isLoaded: true,
      positionSec: 1.5,
      durationSec: 210,
      playbackRate: 1,
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(engine.preloads).toHaveLength(1);
    expect(engine.preloads[0].url).toBe('https://stream.audio.test/2_flac.flac');

    // Screen-off native AVQueuePlayer advances directly from Track 1 -> Track 2 without loadAndPlay!
    engine.handlers.onNativeTrackChanged?.({
      direction: 'next',
      url: 'https://stream.audio.test/2_flac.flac',
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(controller.getSnapshot().currentTrack?.id).toBe('kw_2');
    expect(engine.loads).toHaveLength(1); // Did NOT tear down & reload; native queue already playing!
    // Immediately chained preload for Track 3 (kw_3)
    expect(engine.preloads).toHaveLength(2);
    expect(engine.preloads[1].url).toBe('https://stream.audio.test/3_flac.flac');

    await controller.dispose();
    sourceManager.disposeAll();
  });

  it('halts immediately on source token/network failure without skipping queue and retries when user presses Play', async () => {
    let shouldFail = true;
    const flakyTokenScript = `/*!
 * @name Flaky Token Source
 * @version 1.0.0
 */
const { EVENT_NAMES, on, send, request } = globalThis.lx;
on(EVENT_NAMES.request, async ({ info }) => {
  return new Promise((resolve, reject) => {
    request('https://api.test/play/' + info.musicInfo.songmid, (err, resp) => {
      if (err) return reject(err);
      if (resp.statusCode !== 200) {
        return reject(new Error('酷我取链失败: 获取服务器令牌失败，请检查网络后重试'));
      }
      resolve(resp.body.url);
    });
  });
});
send(EVENT_NAMES.inited, {
  status: true,
  sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac'] } }
});`;

    const engine = new FakeAudioEngine();
    const queue = createQueueEngine([], { mode: 'listLoop', autoSkipOnError: true });
    const sourceManager = createCustomSourceManager({
      defaultQuality: 'auto',
      transport: async (req) => {
        if (shouldFail) {
          return {
            statusCode: 503,
            headers: { 'content-type': 'text/plain' },
            bodyText: '',
          };
        }
        const id = req.url.split('/').pop() ?? '1';
        return {
          statusCode: 200,
          headers: { 'content-type': 'application/json' },
          bodyText: JSON.stringify({ url: `https://stream.audio.test/${id}_320k.mp3` }),
        };
      },
    });
    await sourceManager.addFromScript(flakyTokenScript, { id: 'src_flaky' });

    const controller = createPlaybackController({ engine, queue, sourceManager });
    const ok = await controller.playQueue([TRACKS[0], TRACKS[2]], 0);

    // Must stop on TRACKS[0] (NOT skip to TRACKS[2]) with isBuffering=false
    expect(ok).toBe(false);
    expect(controller.getSnapshot().currentTrack?.id).toBe('kw_1');
    expect(controller.getSnapshot().isBuffering).toBe(false);
    expect(controller.getSnapshot().playing).toBe(false);
    expect(controller.getSnapshot().lastError).toContain('获取服务器令牌失败');

    // Network recovers -> user taps Play (resume) -> retries loadCurrentTrack and plays!
    shouldFail = false;
    await controller.resume();

    expect(controller.getSnapshot().playing).toBe(true);
    expect(controller.getSnapshot().lastError).toBeNull();
    expect(engine.loads.at(-1)?.url).toBe('https://stream.audio.test/1_320k.mp3');

    await controller.dispose();
    sourceManager.disposeAll();
  });
});
