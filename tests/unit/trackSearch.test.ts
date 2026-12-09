import { describe, expect, it } from 'vitest';
import {
  filterNamedItemsByQuery,
  filterTracksByQuery,
  normalizeSearchText,
} from '../../src/core/library';
import { PlayableTrack } from '../../src/core/player';

const SAMPLE_TRACKS: readonly PlayableTrack[] = [
  {
    id: 'kw_1',
    name: 'Sóng Gió',
    singer: 'ICM、Jack',
    albumName: 'Sóng Gió Single',
    source: 'kw',
  },
  {
    id: 'kw_2',
    name: 'Đom Đóm',
    singer: 'Jack - J97',
    albumName: 'Đom Đóm',
    source: 'kw',
  },
  {
    id: 'wy_3',
    name: 'Em Của Ngày Hôm Qua',
    singer: 'Sơn Tùng M-TP',
    albumName: 'm-tp M-TP',
    source: 'wy',
  },
  {
    id: 'tx_4',
    name: '晴天',
    singer: '周杰伦',
    albumName: '叶惠美',
    source: 'tx',
  },
  {
    id: 'tx_5',
    name: '孤勇者 (《英雄联盟：双城之战》动画剧集中文主题曲)',
    singer: '陈奕迅',
    albumName: '孤勇者',
    source: 'tx',
  },
];

describe('library trackSearch', () => {
  it('folds Vietnamese diacritics, đ/Đ, full-width spaces, and zero-width characters', () => {
    expect(normalizeSearchText('Đom Đóm\u200B　Sơn Tùng')).toBe('dom dom son tung');
    expect(normalizeSearchText('晴天（周杰伦）')).toBe('晴天(周杰伦)');
  });

  it('matches Vietnamese tracks with or without accents and pasted separators', () => {
    expect(filterTracksByQuery(SAMPLE_TRACKS, 'song gio').map((t) => t.id)).toEqual([
      'kw_1',
    ]);
    expect(filterTracksByQuery(SAMPLE_TRACKS, 'Sóng Gió - Jack').map((t) => t.id)).toEqual([
      'kw_1',
    ]);
    expect(filterTracksByQuery(SAMPLE_TRACKS, 'dom dom').map((t) => t.id)).toEqual([
      'kw_2',
    ]);
    expect(filterTracksByQuery(SAMPLE_TRACKS, 'son tung hom qua').map((t) => t.id)).toEqual([
      'wy_3',
    ]);
  });

  it('matches Chinese tracks verbatim and when copy-pasted with artist or punctuation', () => {
    expect(filterTracksByQuery(SAMPLE_TRACKS, '晴天').map((t) => t.id)).toEqual(['tx_4']);
    expect(filterTracksByQuery(SAMPLE_TRACKS, '周杰伦 - 晴天').map((t) => t.id)).toEqual([
      'tx_4',
    ]);
    expect(filterTracksByQuery(SAMPLE_TRACKS, '晴天（周杰伦）').map((t) => t.id)).toEqual([
      'tx_4',
    ]);
    expect(filterTracksByQuery(SAMPLE_TRACKS, '孤勇者 陈奕迅').map((t) => t.id)).toEqual([
      'tx_5',
    ]);
    expect(filterTracksByQuery(SAMPLE_TRACKS, '双城之战').map((t) => t.id)).toEqual([
      'tx_5',
    ]);
  });

  it('filters playlists by Vietnamese or Chinese name', () => {
    const lists = [
      { id: '1', name: 'Nhạc Việt Chill' },
      { id: '2', name: '华语经典 - 周杰伦' },
    ];
    expect(filterNamedItemsByQuery(lists, 'nhac viet').map((p) => p.id)).toEqual(['1']);
    expect(filterNamedItemsByQuery(lists, '华语经典').map((p) => p.id)).toEqual(['2']);
  });
});
