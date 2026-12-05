import { describe, expect, it } from 'vitest';
import { encodeCustomSourceScriptGz } from '@/core/custom-source';
import {
  exportIosPortableData,
  importLxData,
  ImporterError,
  LxDatasSnapshotInput,
} from '@/core/importer';

describe('Truth Invariants: LxDatas PC -> iOS Importer', () => {
  it('imports real PC LxDatas snapshot preserving playlist order, multi-source metadata, and stripping all lyrics', () => {
    const sampleScript = `/*!
 * @name         星海音乐源
 * @version      v3.2.22
 */
const { EVENT_NAMES, send } = globalThis.lx;
send(EVENT_NAMES.inited, { status: true, sources: { kw: { type: 'music', qualitys: ['128k', 'flac'] } } });`;

    const snapshot: LxDatasSnapshotInput = {
      db: {
        my_list: [
          { id: 'default__1793339778574', name: 'Sad', position: 0 },
        ],
        my_list_music_info: [
          {
            id: 'kw_663520841',
            listId: 'default',
            name: 'Như Một Người Rưng',
            singer: 'Osad、Hà An Huy',
            source: 'kw',
            interval: '02:57',
            meta: JSON.stringify({
              songId: '663520841',
              albumName: 'Như Một Người Rưng',
              picUrl: 'http://img1.kwcdn.kuwo.cn/star/albumcover/500/1.jpg',
              qualitys: [{ type: '128k', size: '2.71Mb' }, { type: 'flac', size: '19.98Mb' }],
              albumId: '106',
            }),
          },
          {
            id: '272385404_A62A1BEB13F9543BE8FF83A5C007CF94',
            listId: 'default__1793339778574',
            name: '我看过',
            singer: 'Singer KG',
            source: 'kg',
            interval: '02:36',
            meta: JSON.stringify({
              songId: 272385404,
              albumName: '我看过',
              picUrl: 'http://imge.kugou.com/stdmusic/480/1.jpg',
              hash: 'A62A1BEB13F9543BE8FF83A5C007CF94',
              albumAudioId: 123456,
              qualitys: [{ type: '128k', hash: 'A62A1BEB13F9543BE8FF83A5C007CF94' }],
            }),
          },
          {
            id: 'C:\\Users\\ADMIN\\Downloads\\Music\\BLUESMILE - AHY.m4a',
            listId: 'default__1793339778574',
            name: 'BLUESMILE - AHY',
            singer: '',
            source: 'local',
            interval: '02:10',
            meta: JSON.stringify({
              albumName: '',
              filePath: 'C:\\Users\\ADMIN\\Downloads\\Music\\BLUESMILE - AHY.m4a',
              songId: 'C:\\Users\\ADMIN\\Downloads\\Music\\BLUESMILE - AHY.m4a',
              picUrl: '',
              ext: 'm4a',
            }),
          },
          {
            id: 'tx_0028t0n12nBn9U',
            listId: 'love',
            name: '明日世界',
            singer: 'Singer TX',
            source: 'tx',
            interval: '04:08',
            meta: JSON.stringify({
              songId: '0028t0n12nBn9U',
              albumName: '明日世界ACT I',
              picUrl: 'https://y.gtimg.cn/music/photo_new/1.jpg',
              strMediaMid: '0028t0n12nBn9U',
              albumMid: '000A1M903iHvyT',
              qualitys: [{ type: 'flac24bit', size: '83.10 MiB' }],
            }),
          },
        ],
        my_list_music_info_order: [
          {
            listId: 'default__1793339778574',
            musicInfoId: 'C:\\Users\\ADMIN\\Downloads\\Music\\BLUESMILE - AHY.m4a',
            order: 0,
          },
          {
            listId: 'default__1793339778574',
            musicInfoId: '272385404_A62A1BEB13F9543BE8FF83A5C007CF94',
            order: 1,
          },
          { listId: 'default', musicInfoId: 'kw_663520841', order: 0 },
          { listId: 'love', musicInfoId: 'tx_0028t0n12nBn9U', order: 0 },
        ],
        lyric: [
          { id: 'wy_3384509126', source: 'raw', type: 'lyric', text: 'WzAwOjAwLjAwMF0=' },
          { id: 'wy_3384509126', source: 'raw', type: 'tlyric', text: 'dHJhbnNsYXRlZA==' },
        ],
      },
      userApi: {
        userApis: [
          {
            id: 'user_api_061_1796099845363',
            name: '星海音乐源',
            version: 'v3.2.22',
            script: encodeCustomSourceScriptGz(sampleScript),
          },
        ],
      },
      config: {
        version: '2.1.0',
        setting: {
          'common.apiSource': 'user_api_061_1796099845363',
          'player.playQuality': 'flac24bit',
          'player.togglePlayMethod': 'listLoop',
          'player.autoSkipOnError': true,
          'player.playbackRate': 1,
          'desktopLyric.enable': false,
          'playDetail.isZoomActiveLrc': false,
          'player.isShowLyricTranslation': true,
        },
      },
      data: {
        searchHistoryList: ['hoa vô sắc', 'sóng gió', 'hoa vô sắc'],
      },
    };

    const imported = importLxData(snapshot);

    expect(imported.defaultList).toHaveLength(1);
    expect(imported.loveList).toHaveLength(1);
    expect(imported.userLists).toHaveLength(1);
    expect(imported.userLists[0].name).toBe('Sad');
    expect(imported.userLists[0].tracks.map((t) => t.source)).toEqual(['local', 'kg']);
    expect(imported.userLists[0].tracks[0].isLocalUnsupportedOnIos).toBe(true);
    expect(imported.userLists[0].tracks[1].meta.songId).toBe('272385404');
    expect(imported.userLists[0].tracks[1].meta.hash).toBe('A62A1BEB13F9543BE8FF83A5C007CF94');
    expect(imported.loveList[0].meta.strMediaMid).toBe('0028t0n12nBn9U');

    expect(imported.customSources).toHaveLength(1);
    expect(imported.customSources[0].script).toBe(sampleScript);
    expect(imported.searchHistory).toEqual(['hoa vô sắc', 'sóng gió']);
    expect(imported.settings).toEqual({
      playQuality: 'flac24bit',
      togglePlayMethod: 'listLoop',
      autoSkipOnError: true,
      playbackRate: 1,
      activeUserApiId: 'user_api_061_1796099845363',
    });

    expect(imported.stats.totalTracksImported).toBe(4);
    expect(imported.stats.localTracksFlagged).toBe(1);
    expect(imported.stats.ignoredLyricsCount).toBe(5);

    // Ensure zero lyric payload keys leak into imported tracks/playlists/settings
    const serialized = JSON.stringify({
      defaultList: imported.defaultList,
      loveList: imported.loveList,
      userLists: imported.userLists,
      settings: imported.settings,
    });
    expect(serialized).not.toMatch(/desktopLyric|tlyric|rlyric|lxlyric|WzAwOjAw/);
  });

  it('imports allData / playListPart_v2 backup, strips lyrics, and round-trips iOS portable export', () => {
    const backup = {
      type: 'allData',
      data: {
        defaultList: [
          {
            id: 'wy_1',
            name: 'Song 1',
            singer: 'Artist 1',
            source: 'wy',
            lyric: '[00:00]should be stripped',
            tlyric: 'translated',
            meta: { songId: 1, albumName: 'A1' },
          },
          {
            id: 'wy_1',
            name: 'Song 1 Duplicate',
            singer: 'Artist 1',
            source: 'wy',
          },
        ],
        loveList: [
          {
            id: 'kw_2',
            name: 'Song 2',
            singer: 'Artist 2',
            source: 'kw',
            rlyric: 'roma',
          },
        ],
        userList: [
          {
            id: 'pl_1',
            name: 'Chill',
            list: [{ id: 'tx_3', name: 'Song 3', singer: 'Artist 3', source: 'tx' }],
          },
        ],
      },
    };

    const imported = importLxData(backup);
    expect(imported.defaultList).toHaveLength(1);
    expect(imported.loveList).toHaveLength(1);
    expect(imported.userLists[0].tracks).toHaveLength(1);
    expect(imported.stats.ignoredLyricsCount).toBe(3);

    const exported = exportIosPortableData(imported, '2026-12-05T00:00:00.000Z');
    expect(exported.format).toBe('lx-music-ios-v1');
    expect(exported.lyricsIncluded).toBe(false);

    const reimported = importLxData(exported);
    expect(reimported.defaultList).toEqual(imported.defaultList);
    expect(reimported.loveList).toEqual(imported.loveList);
    expect(reimported.userLists).toEqual(imported.userLists);
    expect(reimported.settings).toEqual(imported.settings);
  });

  it('tolerates corrupt meta JSON and corrupt gz_ scripts without dropping valid tracks', () => {
    const partialSnapshot: LxDatasSnapshotInput = {
      db: {
        my_list_music_info: [
          {
            id: 'kw_bad_meta',
            listId: 'default',
            name: 'Bad Meta Song',
            singer: 'Singer',
            source: 'kw',
            meta: '{not-valid-json',
          },
        ],
      },
      userApi: {
        userApis: [
          { id: 'bad_api', script: 'gz_corrupt_payload' },
          {
            id: 'good_api',
            script: `globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, { status: true, sources: {} });`,
          },
        ],
      },
    };

    const imported = importLxData(partialSnapshot);
    expect(imported.defaultList).toHaveLength(1);
    expect(imported.defaultList[0].meta.songId).toBe('kw_bad_meta');
    expect(imported.customSources).toHaveLength(1);
    expect(imported.customSources[0].id).toBe('good_api');
    expect(imported.warnings.length).toBeGreaterThanOrEqual(2);

    expect(() => importLxData(null)).toThrowError(ImporterError);
    expect(() => importLxData({ unknown: true })).toThrowError(ImporterError);
  });
});
