import { describe, expect, it } from 'vitest';
import { importFromLxmcBytes } from '@/core/importer';
import { PersistedAppState, StoragePort } from '@/core/storage';
import { createAppStore } from '@/store/useAppStore';

class SimulatedSqliteStorage implements StoragePort {
  savedJson: string | null = null;
  saveCount = 0;

  async loadState(): Promise<PersistedAppState | null> {
    if (!this.savedJson) return null;
    return JSON.parse(this.savedJson) as PersistedAppState;
  }

  async saveState(state: PersistedAppState): Promise<void> {
    this.saveCount += 1;
    this.savedJson = JSON.stringify(state);
  }

  async clearState(): Promise<void> {
    this.savedJson = null;
  }
}

const VALID_SOURCE_SCRIPT = `/*!
 * @name Persisted Test Source
 * @version v1.2.3
 */
const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, async ({ info }) => 'https://cdn.audio.test/' + info.musicInfo.songmid + '.flac');
send(EVENT_NAMES.inited, {
  status: true,
  sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac'] } }
});`;

describe('SQLite Auto-Persistence & Relaunch Hydration', () => {
  it('survives full app kill & relaunch preserving playlists, favorites, settings, and custom .js sources', async () => {
    const storage = new SimulatedSqliteStorage();

    // Session 1: User adds tracks, playlists, custom source, changes settings
    const store1 = createAppStore({ storage });
    await store1.getState().hydrateFromStorage();
    expect(store1.getState().hydrated).toBe(true);

    const track = {
      id: 'kw_9001',
      songmid: '9001',
      name: 'Persistent Song',
      singer: 'Artist X',
      source: 'kw',
      durationSec: 215,
    };

    store1.getState().setThemeMode('light');
    store1.getState().setPreferredQuality('flac');
    store1.getState().setPlayMode('random');
    store1.getState().toggleFavorite(track);
    store1.getState().addToDefaultList(track);
    const pl = store1.getState().createPlaylist('My Favorites Backup');
    store1.getState().addTrackToPlaylist(pl.id, track);
    store1.getState().addSearchHistory('persistent query');
    await store1.getState().addCustomSourceFromScript(VALID_SOURCE_SCRIPT, {
      id: 'src_saved',
      setAsDefault: true,
    });
    await store1.getState().flushPersistence();

    expect(storage.savedJson).not.toBeNull();

    // Session 2: Fresh store simulates app cold start after force-quit
    const store2 = createAppStore({ storage });
    expect(store2.getState().loveList).toHaveLength(0);
    await store2.getState().hydrateFromStorage();

    expect(store2.getState().hydrated).toBe(true);
    expect(store2.getState().themeMode).toBe('light');
    expect(store2.getState().preferredQuality).toBe('flac');
    expect(store2.getState().playback.queue.mode).toBe('random');
    expect(store2.getState().loveList[0]?.id).toBe('kw_9001');
    expect(store2.getState().defaultList[0]?.id).toBe('kw_9001');
    expect(store2.getState().userLists[0]?.name).toBe('My Favorites Backup');
    expect(store2.getState().userLists[0]?.tracks[0]?.id).toBe('kw_9001');
    expect(store2.getState().searchHistory).toEqual(['persistent query']);
    expect(store2.getState().managedSources).toHaveLength(1);
    expect(store2.getState().managedSources[0].initStatus).toBe('ready');
    expect(store2.getState().managedSources[0].isDefault).toBe(true);

    // Export playList_v2.lxmc for PC and verify PC importer reads it back cleanly
    const lxmcBytes = store2.getState().exportPlayListV2Bytes();
    const parsedBack = importFromLxmcBytes(lxmcBytes);
    expect(parsedBack.defaultList[0]?.id).toBe('kw_9001');
    expect(parsedBack.loveList[0]?.id).toBe('kw_9001');
    expect(parsedBack.userLists[0]?.name).toBe('My Favorites Backup');
  });
});
