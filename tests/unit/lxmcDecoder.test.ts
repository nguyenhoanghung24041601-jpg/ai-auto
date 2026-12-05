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

  it('rejects empty or corrupt .lxmc payloads with ImporterError', () => {
    expect(() => decodeLxmcBytes(new Uint8Array(0))).toThrowError(ImporterError);
    expect(() => decodeLxmcBytes(new Uint8Array([0x78, 0x9c, 0xff, 0xff]))).toThrowError(
      ImporterError
    );
    expect(() => importFromLxmcText('   ')).toThrowError(ImporterError);
  });
});
