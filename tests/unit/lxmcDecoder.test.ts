import { deflate, gzip } from 'pako';
import { describe, expect, it } from 'vitest';
import { bytesToBase64, utf8ToBytes } from '@/core/custom-source';
import {
  decodeLxmcBytes,
  importFromLxmcBytes,
  importFromLxmcText,
  ImporterError,
} from '@/core/importer';

const SAMPLE_BACKUP = {
  type: 'allData',
  data: {
    defaultList: [
      {
        id: 'kw_101',
        name: 'Bài Hát PC',
        singer: 'Ca Sĩ A',
        source: 'kw',
        lyric: '[00:00]Lời nhạc bị bỏ qua ở v1',
        meta: { songId: '101', albumName: 'Album 1' },
      },
    ],
    loveList: [
      {
        id: 'tx_202',
        name: 'Yêu Thích PC',
        singer: 'Ca Sĩ B',
        source: 'tx',
        tlyric: 'dịch lời bị bỏ qua',
        meta: { songId: '202', strMediaMid: '202' },
      },
    ],
    userList: [
      {
        id: 'pl_pc_1',
        name: 'Nhạc Buồn',
        list: [{ id: 'wy_303', name: 'Track 3', singer: 'Ca Sĩ C', source: 'wy' }],
      },
    ],
  },
};

describe('LX Music .lxmc & JSON Migration Decoder (Phase 3)', () => {
  it('decodes zlib-compressed binary .lxmc bytes and strips lyrics cleanly', () => {
    const jsonBytes = utf8ToBytes(JSON.stringify(SAMPLE_BACKUP));
    const zlibBytes = deflate(jsonBytes);

    const imported = importFromLxmcBytes(zlibBytes);
    expect(imported.defaultList).toHaveLength(1);
    expect(imported.loveList).toHaveLength(1);
    expect(imported.userLists[0].name).toBe('Nhạc Buồn');
    expect(imported.stats.ignoredLyricsCount).toBe(2);
  });

  it('decodes gzip-compressed binary .lxmc, plain JSON UTF-8 with BOM, and gz_ text', () => {
    const jsonStr = JSON.stringify(SAMPLE_BACKUP);
    const gzipBytes = gzip(utf8ToBytes(jsonStr));
    expect(importFromLxmcBytes(gzipBytes).loveList[0].id).toBe('tx_202');

    const bomJsonBytes = utf8ToBytes(`\uFEFF${jsonStr}`);
    expect(importFromLxmcBytes(bomJsonBytes).defaultList[0].id).toBe('kw_101');

    const gzText = `gz_${bytesToBase64(deflate(utf8ToBytes(jsonStr)))}`;
    expect(importFromLxmcText(gzText).userLists[0].tracks[0].id).toBe('wy_303');
  });

  it('imports real LX Music Desktop v2.12.x allData_v2, playList_v2, playListPart_v2, defautlList, and double-serialized JSON', () => {
    const allDataV2 = {
      type: 'allData_v2',
      setting: {
        'player.playQuality': 'flac24bit',
        'player.togglePlayMethod': 'random',
        'desktopLyric.enable': true,
      },
      playList: [
        {
          id: 'default',
          name: '试听列表',
          list: [{ id: 'kw_1', name: 'Default Track', singer: 'S1', source: 'kw' }],
        },
        {
          id: 'love',
          name: '我的收藏',
          list: [{ id: 'tx_2', name: 'Love Track', singer: 'S2', source: 'tx' }],
        },
        {
          id: 'default__1793339778574',
          name: 'Sad',
          source: null,
          sourceListId: null,
          list: [{ id: 'kg_3', name: 'Sad Track', singer: 'S3', source: 'kg' }],
        },
      ],
    };

    const resAllV2 = importFromLxmcBytes(gzip(utf8ToBytes(JSON.stringify(allDataV2))));
    expect(resAllV2.defaultList).toHaveLength(1);
    expect(resAllV2.loveList).toHaveLength(1);
    expect(resAllV2.userLists).toHaveLength(1);
    expect(resAllV2.userLists[0].name).toBe('Sad');
    expect(resAllV2.settings.playQuality).toBe('flac24bit');
    expect(resAllV2.settings.togglePlayMethod).toBe('random');
    expect(resAllV2.stats.ignoredLyricsCount).toBe(1);

    const playListV2 = {
      type: 'playList_v2',
      data: allDataV2.playList,
    };
    const resPlV2 = importFromLxmcBytes(gzip(utf8ToBytes(JSON.stringify(playListV2))));
    expect(resPlV2.defaultList[0].id).toBe('kw_1');
    expect(resPlV2.loveList[0].id).toBe('tx_2');
    expect(resPlV2.userLists[0].tracks[0].id).toBe('kg_3');

    const partV2 = {
      type: 'playListPart_v2',
      data: {
        id: 'default__1793339778574',
        name: 'Sad',
        list: [{ id: 'wy_4', name: 'Part Track', singer: 'S4', source: 'wy' }],
      },
    };
    const resPart = importFromLxmcBytes(gzip(utf8ToBytes(JSON.stringify(partV2))));
    expect(resPart.userLists).toHaveLength(1);
    expect(resPart.userLists[0].name).toBe('Sad');
    expect(resPart.userLists[0].tracks[0].id).toBe('wy_4');

    const doubleSerialized = gzip(utf8ToBytes(JSON.stringify(JSON.stringify({
      type: 'defautlList',
      data: { list: [{ id: 'kw_9', name: 'Legacy', singer: 'S9', source: 'kw' }] },
    }))));
    const resLegacy = importFromLxmcBytes(doubleSerialized);
    expect(resLegacy.defaultList[0].id).toBe('kw_9');
  });

  it('rejects empty or corrupt .lxmc payloads with ImporterError', () => {
    expect(() => decodeLxmcBytes(new Uint8Array(0))).toThrowError(ImporterError);
    expect(() => decodeLxmcBytes(new Uint8Array([0x78, 0x9c, 0xff, 0xff]))).toThrowError(
      ImporterError
    );
    expect(() => importFromLxmcText('   ')).toThrowError(ImporterError);
  });
});
