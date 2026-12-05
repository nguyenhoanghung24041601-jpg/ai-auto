import { useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlaylistPickerModal } from '../../src/components/PlaylistPickerModal';
import { TrackRow } from '../../src/components/TrackRow';
import { DISCOVERY_PLATFORMS, DiscoveryPlatform } from '../../src/core/discovery';
import { PlayableTrack } from '../../src/core/player';
import { useAppStore } from '../../src/store/useAppStore';
import { getTheme } from '../../src/theme/theme';

export default function SearchScreen() {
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
      <View style={styles.searchBarRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => void runSearch(query, platform, 1)}
          placeholder="Tìm tên bài hát, ca sĩ, album..."
          placeholderTextColor={theme.textMuted}
          returnKeyType="search"
          style={[
            styles.searchInput,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.text,
            },
          ]}
        />
        <Pressable
          onPress={() => void runSearch(query, platform, 1)}
          style={[styles.searchBtn, { backgroundColor: theme.accent }]}
        >
          <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13 }}>Tìm</Text>
        </Pressable>
      </View>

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
              style={[
                styles.platformChip,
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

      {results.length === 0 && !loading && searchHistory.length > 0 && (
        <View style={styles.historyBox}>
          <View style={styles.historyHeader}>
            <Text style={[styles.historyTitle, { color: theme.textSecondary }]}>
              Lịch sử tìm kiếm
            </Text>
            <Pressable onPress={clearSearchHistory}>
              <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>
                Xóa tất cả
              </Text>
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
                style={[
                  styles.historyChip,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={{ color: theme.text, fontSize: 13 }}>{item}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {errorMsg && (
        <View style={styles.errorBox}>
          <Text style={{ color: theme.danger }}>{errorMsg}</Text>
        </View>
      )}

      <FlatList
        data={results}
        keyExtractor={(item, idx) => `${item.id}_${idx}`}
        contentContainerStyle={styles.listPad}
        ListFooterComponent={
          loading ? (
            <ActivityIndicator color={theme.accent} style={{ marginVertical: 16 }} />
          ) : hasMore ? (
            <Pressable
              onPress={() => void runSearch(query, platform, page + 1)}
              style={[styles.loadMoreBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
            >
              <Text style={{ color: theme.accent, fontWeight: '700' }}>Tải thêm kết quả</Text>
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
  searchBarRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
  },
  searchInput: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  searchBtn: {
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  platformScroll: { flexGrow: 0 },
  platformRow: { paddingHorizontal: 14, paddingVertical: 6, gap: 8 },
  platformChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  historyBox: { padding: 14 },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  historyTitle: { fontSize: 13, fontWeight: '600' },
  historyChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  historyChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  errorBox: { paddingHorizontal: 16, paddingVertical: 8 },
  listPad: { paddingBottom: 84 },
  loadMoreBtn: {
    margin: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
});
