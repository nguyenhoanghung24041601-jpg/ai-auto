import { deflate } from 'pako';
import { describe, expect, it } from 'vitest';
import { encodeCustomSourceScriptGz, utf8ToBytes } from '@/core/custom-source';
import { createAppStore } from '@/store/useAppStore';

describe('useAppStore (Phase 3)', () => {
  it('manages theme, favorites, custom playlists CRUD, search history, and PC .lxmc migration', async () => {
    const store = createAppStore();

    expect(store.getState().themeMode).toBe('dark');
    store.getState().toggleThemeMode();
    expect(store.getState().themeMode).toBe('light');

    const sampleTrack = {
      id: 'kw_1',
      songmid: '1',
      name: 'Track One',
      singer: 'Singer A',
      source: 'kw',
      durationSec: 185,
    };

    store.getState().toggleFavorite(sampleTrack);
    expect(store.getState().isFavorite('kw_1')).toBe(true);

    const pl = store.getState().createPlaylist('Roadtrip');
    store.getState().addTrackToPlaylist(pl.id, sampleTrack);
    expect(store.getState().userLists[0].tracks).toHaveLength(1);

    store.getState().renamePlaylist(pl.id, 'Night Drive');
    expect(store.getState().userLists[0].name).toBe('Night Drive');

    store.getState().addSearchHistory('hoa vô sắc');
    expect(store.getState().searchHistory).toEqual(['hoa vô sắc']);

    // Import binary .lxmc backup containing a custom source + playlist + lyrics
    const script = `/*!
 * @name Test Migrated Source
 * @version 2.0.0
 */
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, async () => 'https://stream.audio.test/migrated.flac');
send(EVENT_NAMES.inited, {
  status: true,
  sources: { kw: { type: 'music', actions: ['musicUrl', 'lyric'], qualitys: ['128k', '320k', 'flac'] } }
});`;

    const backupPayload = {
      type: 'allData',
      data: {
        loveList: [{ id: 'kw_2', name: 'PC Fav', singer: 'PC Artist', source: 'kw', lyric: 'skip me' }],
        userList: [
          {
            id: 'pc_pl_sad',
            name: 'Sad',
            list: [{ id: 'kw_3', name: 'PC Sad Track', singer: 'Artist', source: 'kw' }],
          },
        ],
        userApis: [
          {
            id: 'user_api_pc',
            script: encodeCustomSourceScriptGz(script),
          },
        ],
        setting: {
          'common.apiSource': 'user_api_pc',
          'player.playQuality': 'flac',
          'desktopLyric.enable': true,
        },
      },
    };

    const lxmcBytes = deflate(utf8ToBytes(JSON.stringify(backupPayload)));
    const report = await store.getState().importFromBackupBytes(lxmcBytes);

    expect(report.totalTracksImported).toBe(2);
    expect(report.totalCustomSourcesImported).toBe(1);
    expect(report.ignoredLyricsCount).toBe(2);
    expect(store.getState().managedSources).toHaveLength(1);
    expect(store.getState().managedSources[0].initStatus).toBe('ready');
    expect(store.getState().preferredQuality).toBe('flac');
    expect(store.getState().loveList.map((t) => t.id)).toEqual(['kw_1', 'kw_2']);

    // Play track via migrated custom source -> records recent history
    const ok = await store.getState().playTrack(sampleTrack);
    expect(ok).toBe(true);
    expect(store.getState().recentHistory[0]?.id).toBe('kw_1');

    // Portable export excludes lyrics
    const exported = store.getState().exportPortableBackup();
    expect(exported.format).toBe('lx-music-ios-v1');
    expect(exported.lyricsIncluded).toBe(false);
    expect(exported.loveList).toHaveLength(2);
  });
});
