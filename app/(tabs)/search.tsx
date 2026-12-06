import { useState } from 'react';
import { Clock, Search as SearchIcon, Trash2, X } from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaylistPickerModal } from '../../src/components/PlaylistPickerModal';
import { TrackRow } from '../../src/components/TrackRow';
import { DISCOVERY_PLATFORMS, DiscoveryPlatform } from '../../src/core/discovery';
import { PlayableTrack } from '../../src/core/player';
import { useAppStore } from '../../src/store/useAppStore';
import { getListBottomInset, getTheme } from '../../src/theme/theme';

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const themeMode = useAppStore((s) => s.themeMode);
  const searchHistory = useAppStore((s) => s.searchHistory);
  const addSearchHistory = useAppStore((s) => s.addSearchHistory);
  const clearSearchHistory = useAppStore((s) => s.clearSearchHistory);
  const currentTrackId = useAppStore((s) => s.playback.currentTrack?.id ?? null);
  const playTracks = useAppStore((s) => s.playTracks);
  const getDiscoveryService = useAppStore((s) => s.getDiscoveryService);
  const theme = getTheme(themeMode);

  const [platform, setPlatform] = useState<DiscoveryPlatform>('kw');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlayableTrack[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pickerTrack, setPickerTrack] = useState<PlayableTrack | null>(null);

  const bottomInset = getListBottomInset(insets.bottom, Boolean(currentTrackId));

  const runSearch = async (
    targetQuery: string,
    targetPlatform: DiscoveryPlatform,
    targetPage = 1
  ) => {
    const trimmed = targetQuery.trim();
    if (!trimmed) return;
    if (targetPage === 1) {
      addSearchHistory(trimmed);
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getDiscoveryService().searchTracks({
        query: trimmed,
        platform: targetPlatform,
        page: targetPage,
        limit: 20,
      });
      setResults((prev) => (targetPage === 1 ? [...res.tracks] : [...prev, ...res.tracks]));
      setPage(targetPage);
      setHasMore(res.hasMore);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tìm kiếm thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={styles.headerBlock}>
        <Text style={[styles.title, { color: theme.text }]}>Tìm kiếm</Text>

        <View
          style={[
            styles.searchShell,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <SearchIcon size={17} color={theme.textMuted} strokeWidth={1.75} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void runSearch(query, platform, 1)}
            placeholder="Bài hát, nghệ sĩ, album"
            placeholderTextColor={theme.textMuted}
            returnKeyType="search"
            style={[styles.searchInput, { color: theme.text }]}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => {
                setQuery('');
                setResults([]);
                setErrorMsg(null);
              }}
              accessibilityLabel="Xóa từ khóa"
              style={styles.clearBtn}
            >
              <X size={15} color={theme.textMuted} strokeWidth={1.75} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => void runSearch(query, platform, 1)}
            style={({ pressed }) => [
              styles.searchBtn,
              { backgroundColor: theme.primaryBtnBg },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.searchBtnText, { color: theme.primaryBtnText }]}>Tìm</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.railWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.platformRow}
          style={styles.platformScroll}
        >
          {DISCOVERY_PLATFORMS.map((p) => {
            const active = platform === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => {
                  setPlatform(p.id);
                  if (query.trim()) {
                    void runSearch(query, p.id, 1);
                  }
                }}
                style={({ pressed }) => [
                  styles.platformChip,
                  {
                    backgroundColor: active ? theme.accentSoft : theme.surface,
                    borderColor: active ? theme.accentBorder : theme.border,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.platformText,
                    { color: active ? theme.accent : theme.textSecondary },
                  ]}
                >
                  {p.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {results.length === 0 && !loading && searchHistory.length > 0 ? (
        <View style={styles.historyBox}>
          <View style={styles.historyHeader}>
            <Text style={[styles.historyTitle, { color: theme.textSecondary }]}>
              Tìm gần đây
            </Text>
            <Pressable
              onPress={clearSearchHistory}
              style={({ pressed }) => [styles.clearAllBtn, pressed && styles.pressed]}
            >
              <Trash2 size={13} color={theme.textMuted} strokeWidth={1.75} />
              <Text style={[styles.clearAllText, { color: theme.textMuted }]}>Xóa</Text>
            </Pressable>
          </View>
          <View style={styles.historyChips}>
            {searchHistory.map((item) => (
              <Pressable
                key={item}
                onPress={() => {
                  setQuery(item);
                  void runSearch(item, platform, 1);
                }}
                style={({ pressed }) => [
                  styles.historyChip,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                  pressed && styles.pressed,
                ]}
              >
                <Clock size={13} color={theme.textMuted} strokeWidth={1.75} />
                <Text numberOfLines={1} style={[styles.historyText, { color: theme.text }]}>
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {errorMsg ? (
        <View style={styles.errorBox}>
          <Text style={[styles.errorText, { color: theme.danger }]}>{errorMsg}</Text>
        </View>
      ) : null}

      <FlatList
        data={results}
        keyExtractor={(item, idx) => `${item.id}_${idx}`}
        contentContainerStyle={{ paddingBottom: bottomInset }}
        ListEmptyComponent={
          !loading && searchHistory.length === 0 && !errorMsg ? (
            <View style={styles.emptyState}>
              <View
                style={[
                  styles.emptyIconWrap,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <SearchIcon size={22} color={theme.textMuted} strokeWidth={1.5} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.textSecondary }]}>
                Tìm bài hát trên 5 nguồn nhạc
              </Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                Chọn nguồn phía trên và nhập tên bài hát hoặc nghệ sĩ
              </Text>
            </View>
          ) : undefined
        }
        ListFooterComponent={
          loading ? (
            <ActivityIndicator color={theme.accent} style={{ marginVertical: 20 }} />
          ) : hasMore ? (
            <Pressable
              onPress={() => void runSearch(query, platform, page + 1)}
              style={({ pressed }) => [
                styles.loadMoreBtn,
                { borderColor: theme.border, backgroundColor: theme.surface },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.loadMoreText, { color: theme.accent }]}>
                Tải thêm kết quả
              </Text>
            </Pressable>
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <TrackRow
            track={item}
            index={index}
            isActive={currentTrackId === item.id}
            onPress={() => void playTracks(results, index)}
            onAddToPlaylist={() => setPickerTrack(item)}
          />
        )}
      />

      <PlaylistPickerModal track={pickerTrack} onClose={() => setPickerTrack(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerBlock: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: '500',
    lineHeight: 34,
    letterSpacing: -0.4,
  },
  searchShell: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 12,
    paddingRight: 5,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    height: '100%',
  },
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtn: {
    height: 36,
    borderRadius: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnText: {
    fontWeight: '600',
    fontSize: 13,
  },
  railWrap: {
    flexShrink: 0,
  },
  platformScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  platformRow: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 10,
    gap: 8,
    alignItems: 'center',
  },
  platformChip: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  platformText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  historyBox: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  historyTitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  clearAllText: {
    fontSize: 12,
    fontWeight: '500',
  },
  historyChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  historyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  historyText: {
    fontSize: 13,
    lineHeight: 18,
  },
  errorBox: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingTop: 64,
    gap: 8,
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '500',
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  loadMoreBtn: {
    margin: 16,
    height: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: {
    fontSize: 14,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.76,
    transform: [{ scale: 0.98 }],
  },
});
