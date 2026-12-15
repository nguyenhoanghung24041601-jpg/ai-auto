import { describe, expect, it } from 'vitest';
import { reorderTracksArray } from '../../src/core/library';
import { PlayableTrack } from '../../src/core/player';
import { useAppStore } from '../../src/store/useAppStore';

const t = (id: string, name: string): PlayableTrack => ({
  id,
  name,
  singer: 'Artist',
  source: 'kw',
});

describe('reorderTracksArray', () => {
  it('moves track down and up without mutating the source array', () => {
    const input = ['a', 'b', 'c', 'd'];
    expect(reorderTracksArray(input, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderTracksArray(input, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(input).toEqual(['a', 'b', 'c', 'd']);
  });

  it('returns a shallow copy unchanged for same or out-of-bounds indices', () => {
    const input = ['a', 'b', 'c'];
    expect(reorderTracksArray(input, 1, 1)).toEqual(['a', 'b', 'c']);
    expect(reorderTracksArray(input, -1, 2)).toEqual(['a', 'b', 'c']);
    expect(reorderTracksArray(input, 0, 5)).toEqual(['a', 'b', 'c']);
  });
});

describe('useAppStore.reorderListTrack', () => {
  it('reorders tracks in default, love, and user playlists', () => {
    const store = useAppStore.getState();
    const t1 = t('kw_1', 'One');
    const t2 = t('kw_2', 'Two');
    const t3 = t('kw_3', 'Three');

    useAppStore.setState({
      defaultList: [t1, t2, t3],
      loveList: [t1, t2, t3],
      userLists: [{ id: 'pl_test', name: 'Test PL', tracks: [t1, t2, t3] }],
    });

    store.reorderListTrack('default', 0, 2);
    expect(useAppStore.getState().defaultList.map((x) => x.id)).toEqual([
      'kw_2',
      'kw_3',
      'kw_1',
    ]);

    store.reorderListTrack('love', 2, 0);
    expect(useAppStore.getState().loveList.map((x) => x.id)).toEqual([
      'kw_3',
      'kw_1',
      'kw_2',
    ]);

    store.reorderListTrack('pl_test', 1, 2);
    expect(
      useAppStore.getState().userLists.find((p) => p.id === 'pl_test')?.tracks.map((x) => x.id)
    ).toEqual(['kw_1', 'kw_3', 'kw_2']);
  });
});
