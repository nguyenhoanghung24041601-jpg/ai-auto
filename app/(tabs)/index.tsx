import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Disc3, Play, RotateCcw } from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { getListBottomInset, getTheme } from '../../src/theme/theme';

type DiscoverMode = 'leaderboard' | 'songlist';

export default function DiscoverScreen() {
  const insets = useSafeAreaInsets();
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
  const bottomInset = getListBottomInset(insets.bottom, Boolean(currentTrackId));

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
      <View style={styles.headerBlock}>
        <Text style={[styles.title, { color: theme.text }]}>Khám phá</Text>
        <View
          style={[
            styles.segmentWrap,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Pressable
            onPress={() => setMode('leaderboard')}
            style={[
              styles.segmentBtn,
              mode === 'leaderboard' && {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.borderStrong,
                borderWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.segmentText,
                { color: mode === 'leaderboard' ? theme.text : theme.textSecondary },
              ]}
            >
              Bảng xếp hạng
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('songlist')}
            style={[
              styles.segmentBtn,
              mode === 'songlist' && {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.borderStrong,
                borderWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.segmentText,
                { color: mode === 'songlist' ? theme.text : theme.textSecondary },
              ]}
            >
              Danh sách gợi ý
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.railWrap}>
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
                style={({ pressed }) => [
                  styles.platformChip,
                  {
                    backgroundColor: active ? theme.primaryBtnBg : theme.surface,
                    borderColor: active ? theme.primaryBtnBg : theme.border,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.platformText,
                    { color: active ? theme.primaryBtnText : theme.textSecondary },
                  ]}
                >
                  {p.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {mode === 'leaderboard' ? (
        <View style={styles.railWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.subChipBar}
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
                  style={({ pressed }) => [
                    styles.subChip,
                    {
                      backgroundColor: active ? theme.accentSoft : 'transparent',
                      borderColor: active ? theme.accentBorder : theme.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.subChipText,
                      { color: active ? theme.accent : theme.textSecondary },
                    ]}
                  >
                    {b.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {selectedSonglist ? (
        <View style={[styles.subHeader, { borderBottomColor: theme.border }]}>
          <Pressable
            onPress={() => setSelectedSonglist(null)}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          >
            <ChevronLeft size={18} color={theme.accent} strokeWidth={2} />
            <Text style={[styles.backText, { color: theme.accent }]}>Quay lại</Text>
          </Pressable>
          <Text numberOfLines={1} style={[styles.subTitle, { color: theme.text }]}>
            {selectedSonglist.name}
          </Text>
          {tracks.length > 0 ? (
            <Pressable
              onPress={() => void playTracks(tracks, 0)}
              style={({ pressed }) => [
                styles.playSmallBtn,
                { backgroundColor: theme.accent },
                pressed && styles.pressed,
              ]}
            >
              <Play
                size={12}
                color={theme.accentText}
                fill={theme.accentText}
                strokeWidth={2}
              />
              <Text style={[styles.playSmallText, { color: theme.accentText }]}>Phát</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} size="large" />
        </View>
      ) : errorMsg ? (
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: theme.danger }]}>{errorMsg}</Text>
          <Pressable
            onPress={() =>
              mode === 'leaderboard'
                ? void loadLeaderboard(platform, selectedBangId)
                : void loadSonglists(platform)
            }
            style={({ pressed }) => [
              styles.retryBtn,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.borderStrong },
              pressed && styles.pressed,
            ]}
          >
            <RotateCcw size={15} color={theme.text} strokeWidth={1.75} />
            <Text style={[styles.retryText, { color: theme.text }]}>Thử lại</Text>
          </Pressable>
        </View>
      ) : mode === 'songlist' && !selectedSonglist ? (
        <FlatList
          data={songlists}
          keyExtractor={(item) => `${item.platform}_${item.id}`}
          contentContainerStyle={[styles.songlistList, { paddingBottom: bottomInset }]}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => void openSonglist(item)}
              style={({ pressed }) => [
                styles.songlistCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
                pressed && { backgroundColor: theme.surfaceSubtle },
              ]}
            >
              {item.picUrl ? (
                <Image
                  source={{ uri: item.picUrl }}
                  style={[styles.songlistCover, { borderColor: theme.border }]}
                />
              ) : (
                <View
                  style={[
                    styles.songlistCoverFallback,
                    { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                  ]}
                >
                  <Disc3 size={20} color={theme.textMuted} strokeWidth={1.6} />
                </View>
              )}
              <View style={styles.songlistMeta}>
                <Text numberOfLines={1} style={[styles.songlistName, { color: theme.text }]}>
                  {item.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.songlistSub, { color: theme.textSecondary }]}
                >
                  {item.author} · {item.total > 0 ? `${item.total} bài` : item.playCount}
                </Text>
              </View>
              <ChevronRight size={17} color={theme.textMuted} strokeWidth={1.75} />
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={tracks}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: bottomInset }}
          ListHeaderComponent={
            tracks.length > 0 && !selectedSonglist ? (
              <View style={styles.playAllBar}>
                <Text style={[styles.countLabel, { color: theme.textSecondary }]}>
                  {tracks.length} bài hát
                </Text>
                <Pressable
                  onPress={() => void playTracks(tracks, 0)}
                  style={({ pressed }) => [
                    styles.playAllBtn,
                    { backgroundColor: theme.accent },
                    pressed && styles.pressed,
                  ]}
                >
                  <Play
                    size={13}
                    color={theme.accentText}
                    fill={theme.accentText}
                    strokeWidth={2}
                  />
                  <Text style={[styles.playAllText, { color: theme.accentText }]}>
                    Phát toàn bộ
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
  headerBlock: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: '500',
    lineHeight: 34,
    letterSpacing: -0.4,
  },
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    height: 40,
  },
  segmentBtn: {
    flex: 1,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  railWrap: {
    flexShrink: 0,
  },
  chipScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  chipBar: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    gap: 8,
    alignItems: 'center',
  },
  subChipBar: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
    gap: 8,
    alignItems: 'center',
  },
  platformChip: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  platformText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  subChip: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subChipText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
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
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingRight: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '500',
  },
  subTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  playSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  playSmallText: {
    fontSize: 12,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  retryText: {
    fontSize: 14,
    fontWeight: '500',
  },
  playAllBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  countLabel: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  playAllText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  songlistList: {
    paddingTop: 8,
    paddingHorizontal: 16,
    gap: 8,
  },
  songlistCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  songlistCover: {
    width: 48,
    height: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  songlistCoverFallback: {
    width: 48,
    height: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  songlistMeta: {
    flex: 1,
  },
  songlistName: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 20,
  },
  songlistSub: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
});
