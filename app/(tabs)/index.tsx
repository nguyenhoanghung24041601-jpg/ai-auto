import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlaylistPickerModal } from '../../src/components/PlaylistPickerModal';
import { TrackRow } from '../../src/components/TrackRow';
import {
  DISCOVERY_PLATFORMS,
  DiscoveryPlatform,
  LEADERBOARD_CATALOG,
  SonglistSummary,
} from '../../src/core/discovery';
import { PlayableTrack } from '../../src/core/player';
import { useAppStore } from '../../src/store/useAppStore';
import { getTheme } from '../../src/theme/theme';

type DiscoverMode = 'leaderboard' | 'songlist';

export default function DiscoverScreen() {
  const themeMode = useAppStore((s) => s.themeMode);
  const currentTrackId = useAppStore((s) => s.playback.currentTrack?.id ?? null);
  const playTracks = useAppStore((s) => s.playTracks);
  const getDiscoveryService = useAppStore((s) => s.getDiscoveryService);
  const theme = getTheme(themeMode);

  const [platform, setPlatform] = useState<DiscoveryPlatform>('kw');
  const [mode, setMode] = useState<DiscoverMode>('leaderboard');
  const [selectedBangId, setSelectedBangId] = useState<string>(
    LEADERBOARD_CATALOG.kw[0].bangId
  );
  const [songlists, setSonglists] = useState<SonglistSummary[]>([]);
  const [selectedSonglist, setSelectedSonglist] = useState<SonglistSummary | null>(null);
  const [tracks, setTracks] = useState<readonly PlayableTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pickerTrack, setPickerTrack] = useState<PlayableTrack | null>(null);

  const boards = LEADERBOARD_CATALOG[platform];

  const loadLeaderboard = useCallback(
    async (plat: DiscoveryPlatform, bangId: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await getDiscoveryService().getLeaderboardTracks({
          platform: plat,
          bangId,
          page: 1,
          limit: 30,
        });
        setTracks(res.tracks);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không tải được bảng xếp hạng');
        setTracks([]);
      } finally {
        setLoading(false);
      }
    },
    [getDiscoveryService]
  );

  const loadSonglists = useCallback(
    async (plat: DiscoveryPlatform) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const list = await getDiscoveryService().getFeaturedSonglists({
          platform: plat,
          page: 1,
          limit: 12,
        });
        setSonglists(list);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không tải được danh sách gợi ý');
        setSonglists([]);
      } finally {
        setLoading(false);
      }
    },
    [getDiscoveryService]
  );

  const openSonglist = useCallback(
    async (summary: SonglistSummary) => {
      setSelectedSonglist(summary);
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await getDiscoveryService().getSonglistTracks({
          platform: summary.platform,
          songlistId: summary.id,
          page: 1,
          limit: 30,
        });
        setTracks(res.tracks);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không tải được bài hát');
        setTracks([]);
      } finally {
        setLoading(false);
      }
    },
    [getDiscoveryService]
  );

  useEffect(() => {
    setSelectedSonglist(null);
    const firstBoard = LEADERBOARD_CATALOG[platform][0];
    if (mode === 'leaderboard' && firstBoard) {
      setSelectedBangId(firstBoard.bangId);
      void loadLeaderboard(platform, firstBoard.bangId);
    } else if (mode === 'songlist') {
      void loadSonglists(platform);
    }
  }, [platform, mode, loadLeaderboard, loadSonglists]);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Khám phá & BXH</Text>
        <View style={[styles.segmentWrap, { backgroundColor: theme.surfaceElevated }]}>
          <Pressable
            onPress={() => setMode('leaderboard')}
            style={[
              styles.segmentBtn,
              mode === 'leaderboard' && { backgroundColor: theme.accent },
            ]}
          >
            <Text
              style={{
                color: mode === 'leaderboard' ? '#ffffff' : theme.textSecondary,
                fontSize: 12,
                fontWeight: '700',
              }}
            >
              Bảng xếp hạng
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('songlist')}
            style={[
              styles.segmentBtn,
              mode === 'songlist' && { backgroundColor: theme.accent },
            ]}
          >
            <Text
              style={{
                color: mode === 'songlist' ? '#ffffff' : theme.textSecondary,
                fontSize: 12,
                fontWeight: '700',
              }}
            >
              Danh sách gợi ý
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipBar}
        style={styles.chipScroll}
      >
        {DISCOVERY_PLATFORMS.map((p) => {
          const active = platform === p.id;
          return (
            <Pressable
              key={p.id}
              onPress={() => setPlatform(p.id)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.accent : theme.surface,
                  borderColor: active ? theme.accent : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? '#ffffff' : theme.textSecondary,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {p.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {mode === 'leaderboard' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipBar}
          style={styles.chipScroll}
        >
          {boards.map((b) => {
            const active = selectedBangId === b.bangId;
            return (
              <Pressable
                key={b.id}
                onPress={() => {
                  setSelectedBangId(b.bangId);
                  void loadLeaderboard(platform, b.bangId);
                }}
                style={[
                  styles.subChip,
                  {
                    backgroundColor: active ? theme.accentSoft : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? theme.accent : theme.text,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {b.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {selectedSonglist && (
        <View style={[styles.subHeader, { borderBottomColor: theme.border }]}>
          <Pressable onPress={() => setSelectedSonglist(null)}>
            <Text style={{ color: theme.accent, fontWeight: '700' }}>‹ Quay lại</Text>
          </Pressable>
          <Text numberOfLines={1} style={[styles.subTitle, { color: theme.text }]}>
            {selectedSonglist.name}
          </Text>
          {tracks.length > 0 && (
            <Pressable onPress={() => void playTracks(tracks, 0)}>
              <Text style={{ color: theme.accent, fontWeight: '700' }}>▶ Phát tất cả</Text>
            </Pressable>
          )}
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} size="large" />
        </View>
      ) : errorMsg ? (
        <View style={styles.center}>
          <Text style={{ color: theme.danger, marginBottom: 10 }}>{errorMsg}</Text>
          <Pressable
            onPress={() =>
              mode === 'leaderboard'
                ? void loadLeaderboard(platform, selectedBangId)
                : void loadSonglists(platform)
            }
            style={[styles.retryBtn, { backgroundColor: theme.accent }]}
          >
            <Text style={{ color: '#ffffff', fontWeight: '700' }}>Thử lại</Text>
          </Pressable>
        </View>
      ) : mode === 'songlist' && !selectedSonglist ? (
        <FlatList
          data={songlists}
          keyExtractor={(item) => `${item.platform}_${item.id}`}
          contentContainerStyle={styles.listPad}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => void openSonglist(item)}
              style={[
                styles.songlistCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text numberOfLines={1} style={[styles.songlistName, { color: theme.text }]}>
                {item.name}
              </Text>
              <Text numberOfLines={1} style={{ color: theme.textSecondary, fontSize: 12, marginTop: 4 }}>
                {item.author} · {item.total > 0 ? `${item.total} bài` : item.playCount}
              </Text>
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={tracks}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listPad}
          ListHeaderComponent={
            tracks.length > 0 && !selectedSonglist ? (
              <View style={styles.playAllBar}>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                  {tracks.length} bài hát
                </Text>
                <Pressable
                  onPress={() => void playTracks(tracks, 0)}
                  style={[styles.playAllBtn, { backgroundColor: theme.accent }]}
                >
                  <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
                    ▶ Phát toàn bộ
                  </Text>
                </Pressable>
              </View>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <TrackRow
              track={item}
              index={index}
              isActive={currentTrackId === item.id}
              onPress={() => void playTracks(tracks, index)}
              onAddToPlaylist={() => setPickerTrack(item)}
            />
          )}
        />
      )}

      <PlaylistPickerModal track={pickerTrack} onClose={() => setPickerTrack(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  title: { fontSize: 20, fontWeight: '700' },
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
  },
  segmentBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  chipScroll: { flexGrow: 0 },
  chipBar: { paddingHorizontal: 14, paddingVertical: 6, gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  subChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  subTitle: { flex: 1, fontSize: 15, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  retryBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  listPad: { paddingBottom: 84 },
  playAllBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  playAllBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  songlistCard: {
    marginHorizontal: 14,
    marginVertical: 5,
    padding: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  songlistName: { fontSize: 15, fontWeight: '600' },
});
