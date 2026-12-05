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
});
