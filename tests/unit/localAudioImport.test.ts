import { describe, expect, it, vi } from 'vitest';
import { AudioEnginePort, AudioLoadOptions } from '../../src/core/audio';
import { createCustomSourceManager } from '../../src/core/custom-source';
import {
  buildLocalPlayableTrack,
  inferLocalAudioQuality,
  isSupportedLocalAudioFile,
  parseLocalAudioFileName,
  sanitizeLocalFileName,
} from '../../src/core/importer';
import { createPlaybackController, PlayableTrack } from '../../src/core/player';
import { createQueueEngine } from '../../src/core/queue';
import { useAppStore } from '../../src/store/useAppStore';

describe('localAudioParser', () => {
  it('validates supported audio extensions and audio mime types', () => {
    expect(isSupportedLocalAudioFile('Hoa Vo Sac.mp3')).toBe(true);
    expect(isSupportedLocalAudioFile('Lossless.FLAC')).toBe(true);
    expect(isSupportedLocalAudioFile('Voice.m4a')).toBe(true);
    expect(isSupportedLocalAudioFile('notes.txt', 'text/plain')).toBe(false);
    expect(isSupportedLocalAudioFile('unknown_file', 'audio/mpeg')).toBe(true);
  });

  it('parses "Title - Singer.ext" and fallback filenames cleanly', () => {
    expect(parseLocalAudioFileName('BLUESMILE - AHY.m4a')).toEqual({
      name: 'BLUESMILE',
      singer: 'AHY',
      ext: '.m4a',
    });
    expect(parseLocalAudioFileName('Hoa Vô Sắc.mp3')).toEqual({
      name: 'Hoa Vô Sắc',
      singer: 'Nhạc cục bộ',
      ext: '.mp3',
    });
    expect(inferLocalAudioQuality('demo.flac')).toBe('flac');
    expect(inferLocalAudioQuality('demo.mp3')).toBe('320k');
    expect(sanitizeLocalFileName('bad/name:1?.mp3', '123_0')).toBe('123_0_bad_name_1_.mp3');
  });

  it('builds a playable local track with localUri and metadata', () => {
    const track = buildLocalPlayableTrack({
      id: 'local_ios_1',
      fileName: 'Test Song - Singer.flac',
      storedFileName: '1_Test Song - Singer.flac',
      localUri: 'file:///var/mobile/Documents/local_audio/1_Test%20Song%20-%20Singer.flac',
    });
    expect(track.source).toBe('local');
    expect(track.isLocalUnsupportedOnIos).toBe(false);
    expect(track.localUri).toContain('local_audio/');
    expect(track.meta?.localFileName).toBe('1_Test Song - Singer.flac');
  });
});

describe('useAppStore.importLocalAudioTracks', () => {
  it('imports local tracks into defaultList, loveList, or a user playlist', () => {
    const store = useAppStore.getState();
    const t1 = buildLocalPlayableTrack({
      id: 'local_ios_a',
      fileName: 'Song A.mp3',
      storedFileName: 'a.mp3',
      localUri: 'file:///docs/local_audio/a.mp3',
    });
    const t2 = buildLocalPlayableTrack({
      id: 'local_ios_b',
      fileName: 'Song B.flac',
      storedFileName: 'b.flac',
      localUri: 'file:///docs/local_audio/b.flac',
    });

    useAppStore.setState({
      defaultList: [],
      loveList: [],
      userLists: [{ id: 'pl_local', name: 'Offline', tracks: [] }],
    });

    expect(store.importLocalAudioTracks([t1], 'default')).toBe(1);
    expect(useAppStore.getState().defaultList[0].id).toBe('local_ios_a');

    expect(store.importLocalAudioTracks([t2], 'love')).toBe(1);
    expect(useAppStore.getState().loveList[0].id).toBe('local_ios_b');

    expect(store.importLocalAudioTracks([t1], 'pl_local')).toBe(1);
    expect(
      useAppStore.getState().userLists.find((p) => p.id === 'pl_local')?.tracks[0].id
    ).toBe('local_ios_a');
  });
});

describe('PlaybackController local iOS file playback', () => {
  it('plays local tracks with localUri / resolveLocalFileUri offline and skips unsupported PC local tracks', async () => {
    const loaded: AudioLoadOptions[] = [];
    const engine: AudioEnginePort = {
      configureBackgroundSession: vi.fn(async () => {}),
      loadAndPlay: vi.fn(async (opts: AudioLoadOptions) => {
        loaded.push(opts);
      }),
      pause: vi.fn(async () => {}),
      resume: vi.fn(async () => {}),
      seekTo: vi.fn(async () => {}),
      updateNowPlaying: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
    };
    const sourceManager = createCustomSourceManager();
    const resolveSpy = vi.spyOn(sourceManager, 'resolveMusicUrl');
    const queue = createQueueEngine();

    const controller = createPlaybackController({
      engine,
      queue,
      sourceManager,
      resolveLocalFileUri: (track) => {
        const name = track.meta?.localFileName;
        return typeof name === 'string' ? `file:///resolved/local_audio/${name}` : null;
      },
    });

    const iosLocal = buildLocalPlayableTrack({
      id: 'local_ios_ok',
      fileName: 'Hoa Vô Sắc.flac',
      storedFileName: '100_Hoa.flac',
      localUri: 'file:///old_uuid/local_audio/100_Hoa.flac',
    });
    const pcLocal: PlayableTrack = {
      id: 'C:\\Users\\ADMIN\\Downloads\\Music\\Hoa.mp3',
      name: 'Hoa',
      singer: '',
      source: 'local',
      isLocalUnsupportedOnIos: true,
    };

    const ok = await controller.playQueue([iosLocal], 0);
    expect(ok).toBe(true);
    expect(loaded[0]?.url).toBe('file:///resolved/local_audio/100_Hoa.flac');
    expect(controller.getSnapshot().isOfflineSource).toBe(true);
    expect(controller.getSnapshot().activeQuality).toBe('flac');
    expect(resolveSpy).not.toHaveBeenCalled();

    const pcOk = await controller.playQueue([pcLocal], 0);
    expect(pcOk).toBe(false);
    expect(controller.getSnapshot().lastError).toContain('not available on iOS');
  });
});
