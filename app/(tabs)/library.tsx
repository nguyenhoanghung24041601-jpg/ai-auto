import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  ListMusic,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  Alert,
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
import { ReorderableTrackList } from '../../src/components/ReorderableTrackList';
import { TrackRow } from '../../src/components/TrackRow';
import { pickAndImportLocalAudioFiles } from '../../src/core/importer/iosFileImporter';
import {
  filterNamedItemsByQuery,
  filterTracksByQuery,
} from '../../src/core/library';
import { PlayableTrack } from '../../src/core/player';
import { useAppStore, UserPlaylist } from '../../src/store/useAppStore';
import { getListBottomInset, getTheme } from '../../src/theme/theme';

type LibraryTab = 'love' | 'default' | 'playlists' | 'recent';

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const themeMode = useAppStore((s) => s.themeMode);
  const loveList = useAppStore((s) => s.loveList);
  const defaultList = useAppStore((s) => s.defaultList);
  const userLists = useAppStore((s) => s.userLists);
  const recentHistory = useAppStore((s) => s.recentHistory);
  const currentTrackId = useAppStore((s) => s.playback.currentTrack?.id ?? null);
  const playTracks = useAppStore((s) => s.playTracks);
  const createPlaylist = useAppStore((s) => s.createPlaylist);
  const renamePlaylist = useAppStore((s) => s.renamePlaylist);
  const deletePlaylist = useAppStore((s) => s.deletePlaylist);
  const removeTrackFromPlaylist = useAppStore((s) => s.removeTrackFromPlaylist);
  const reorderListTrack = useAppStore((s) => s.reorderListTrack);
  const importLocalAudioTracks = useAppStore((s) => s.importLocalAudioTracks);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);

  const theme = getTheme(themeMode);
  const bottomInset = getListBottomInset(insets.bottom, Boolean(currentTrackId));

  const [tab, setTab] = useState<LibraryTab>('love');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);
  const [importingLocal, setImportingLocal] = useState(false);
  const [listQuery, setListQuery] = useState('');
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [pickerTrack, setPickerTrack] = useState<PlayableTrack | null>(null);

  const toggleSearchBar = () => {
    setReorderMode(false);
    setSearchOpen((prev) => {
      if (prev) {
        setListQuery('');
      }
      return !prev;
    });
  };

  const selectedPlaylist: UserPlaylist | null =
    userLists.find((pl) => pl.id === selectedPlaylistId) ?? null;

  const activeTracks: readonly PlayableTrack[] = useMemo(
    () =>
      tab === 'love'
        ? loveList
        : tab === 'default'
          ? defaultList
          : tab === 'recent'
            ? recentHistory
            : selectedPlaylist?.tracks ?? [],
    [tab, loveList, defaultList, recentHistory, selectedPlaylist]
  );

  const trimmedListQuery = listQuery.trim();
  const activeListId: string | null =
    tab === 'love'
      ? 'love'
      : tab === 'default'
        ? 'default'
        : selectedPlaylist
          ? selectedPlaylist.id
          : null;
  const canReorder = Boolean(activeListId && !trimmedListQuery && activeTracks.length > 1);

  const handleImportLocalAudio = async () => {
    if (importingLocal) return;
    setImportingLocal(true);
    try {
      const picked = await pickAndImportLocalAudioFiles();
      if (!picked) return;
      if (picked.tracks.length === 0) {
        Alert.alert(
          'Không có file nhạc hợp lệ',
          'Hãy chọn file âm thanh .mp3, .m4a, .flac, .wav, .aac hoặc .ogg.'
        );
        return;
      }
      const targetId = activeListId ?? 'default';
      const targetLabel =
        targetId === 'love'
          ? 'Yêu thích'
          : selectedPlaylist
            ? selectedPlaylist.name
            : 'Mặc định';
      const count = importLocalAudioTracks(picked.tracks, targetId);
      const skippedMsg =
        picked.skippedCount > 0 ? ` (bỏ qua ${picked.skippedCount} file không hỗ trợ)` : '';
      Alert.alert(
        'Đã nhập nhạc local',
        `Đã thêm ${count} bài vào "${targetLabel}"${skippedMsg}.`
      );
    } catch (err) {
      Alert.alert(
        'Không thể nhập nhạc local',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setImportingLocal(false);
    }
  };

  const filteredTracks = useMemo(
    () => filterTracksByQuery(activeTracks, trimmedListQuery),
    [activeTracks, trimmedListQuery]
  );

  const filteredPlaylists = useMemo(
    () => filterNamedItemsByQuery(userLists, trimmedListQuery),
    [userLists, trimmedListQuery]
  );

  const crossLibraryMatches = useMemo(() => {
    if (!trimmedListQuery || tab !== 'playlists' || selectedPlaylist) {
      return [];
    }
    const seen = new Set<string>();
    const allTracks: PlayableTrack[] = [];
    const appendUnique = (tracks: readonly PlayableTrack[]) => {
      for (const track of tracks) {
        if (!seen.has(track.id)) {
          seen.add(track.id);
          allTracks.push(track);
        }
      }
    };
    appendUnique(loveList);
    appendUnique(defaultList);
    for (const pl of userLists) {
      appendUnique(pl.tracks);
    }
    return filterTracksByQuery(allTracks, trimmedListQuery);
  }, [trimmedListQuery, tab, selectedPlaylist, loveList, defaultList, userLists]);

  const handleCreatePlaylist = () => {
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    createPlaylist(trimmed);
    setNewPlaylistName('');
  };

  const confirmDeletePlaylist = (pl: UserPlaylist) => {
    Alert.alert('Xóa playlist', `Bạn có chắc muốn xóa "${pl.name}"?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () => {
          if (selectedPlaylistId === pl.id) setSelectedPlaylistId(null);
          deletePlaylist(pl.id);
        },
      },
    ]);
  };

  const tabs: ReadonlyArray<{ key: LibraryTab; label: string; count: number }> = [
    { key: 'love', label: 'Yêu thích', count: loveList.length },
    { key: 'default', label: 'Mặc định', count: defaultList.length },
    { key: 'playlists', label: 'Playlist', count: userLists.length },
    { key: 'recent', label: 'Gần đây', count: recentHistory.length },
  ];

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Thư viện</Text>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => void handleImportLocalAudio()}
            disabled={importingLocal}
            accessibilityLabel="Nhập nhạc local"
            style={({ pressed }) => [
              styles.headerImportBtn,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: importingLocal ? 0.55 : 1,
              },
              pressed && styles.pressed,
            ]}
          >
            <FolderPlus size={16} color={theme.accent} strokeWidth={1.9} />
            <Text style={[styles.headerImportText, { color: theme.text }]}>
              {importingLocal ? 'Đang nhập...' : 'Nhập nhạc'}
            </Text>
          </Pressable>
          <Pressable
            onPress={toggleSearchBar}
            accessibilityLabel={searchOpen ? 'Đóng tìm kiếm trong thư viện' : 'Tìm trong thư viện'}
            style={({ pressed }) => [
              styles.headerSearchBtn,
              {
                backgroundColor: searchOpen ? theme.accentSoft : theme.surface,
                borderColor: searchOpen ? theme.accentBorder : theme.border,
              },
              pressed && styles.pressed,
            ]}
          >
            {searchOpen ? (
              <X size={18} color={theme.accent} strokeWidth={2} />
            ) : (
              <Search size={18} color={theme.text} strokeWidth={1.85} />
            )}
          </Pressable>
        </View>
      </View>

      {searchOpen ? (
        <View style={styles.searchBarWrap}>
          <View
            style={[
              styles.searchBar,
              { backgroundColor: theme.surface, borderColor: theme.accentBorder },
            ]}
          >
            <Search size={16} color={theme.accent} strokeWidth={1.75} />
            <TextInput
              value={listQuery}
              onChangeText={setListQuery}
              autoFocus
              placeholder={
                tab === 'playlists' && !selectedPlaylist
                  ? 'Dán hoặc gõ tên bài hát, ca sĩ, playlist...'
                  : 'Dán hoặc gõ tên bài hát, ca sĩ (Việt / Trung)...'
              }
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={[styles.searchInput, { color: theme.text }]}
            />
            {listQuery.length > 0 ? (
              <Pressable
                onPress={() => setListQuery('')}
                accessibilityLabel="Xóa từ khóa tìm kiếm"
                style={({ pressed }) => [styles.clearSearchBtn, pressed && styles.pressed]}
              >
                <X size={15} color={theme.textSecondary} strokeWidth={2} />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={[styles.railWrap, { borderBottomColor: theme.border }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
          style={styles.tabsScroll}
        >
          {tabs.map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  setTab(item.key);
                  setSelectedPlaylistId(null);
                  setListQuery('');
                  setReorderMode(false);
                }}
                style={({ pressed }) => [
                  styles.tabChip,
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
                    styles.tabLabel,
                    { color: active ? theme.primaryBtnText : theme.textSecondary },
                  ]}
                >
                  {item.label}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabCount,
                    {
                      color: active ? theme.primaryBtnText : theme.textMuted,
                      opacity: active ? 0.72 : 1,
                    },
                  ]}
                >
                  {item.count}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {tab === 'playlists' && !selectedPlaylist ? (
        <View style={styles.flex}>
          {!trimmedListQuery ? (
            <View style={styles.createRow}>
              <TextInput
                value={newPlaylistName}
                onChangeText={setNewPlaylistName}
                placeholder="Tên playlist mới"
                placeholderTextColor={theme.textMuted}
                returnKeyType="done"
                onSubmitEditing={handleCreatePlaylist}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <Pressable
                onPress={handleCreatePlaylist}
                style={({ pressed }) => [
                  styles.createBtn,
                  { backgroundColor: theme.accent },
                  pressed && styles.pressed,
                ]}
              >
                <Plus size={16} color={theme.accentText} strokeWidth={2} />
                <Text style={[styles.createBtnText, { color: theme.accentText }]}>Tạo</Text>
              </Pressable>
            </View>
          ) : null}

          <FlatList
            data={filteredPlaylists}
            keyExtractor={(item) => item.id}
            contentContainerStyle={[styles.playlistList, { paddingBottom: bottomInset }]}
            ListEmptyComponent={
              trimmedListQuery && crossLibraryMatches.length > 0 ? undefined : (
                <View style={styles.empty}>
                  <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                    {trimmedListQuery
                      ? `Không tìm thấy playlist hoặc bài hát khớp "${trimmedListQuery}".`
                      : 'Chưa có playlist. Tạo mới ở trên hoặc đồng bộ từ PC trong Cài đặt.'}
                  </Text>
                </View>
              )
            }
            ListFooterComponent={
              trimmedListQuery && crossLibraryMatches.length > 0 ? (
                <View style={styles.crossMatchesBlock}>
                  <Text style={[styles.crossMatchesTitle, { color: theme.textSecondary }]}>
                    Bài hát trong thư viện ({crossLibraryMatches.length})
                  </Text>
                  {crossLibraryMatches.map((track, idx) => (
                    <TrackRow
                      key={`${track.id}_${idx}`}
                      track={track}
                      index={idx}
                      isActive={currentTrackId === track.id}
                      onPress={() => void playTracks(crossLibraryMatches, idx)}
                      onAddToPlaylist={() => setPickerTrack(track)}
                    />
                  ))}
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <View
                style={[
                  styles.playlistCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                {renamingId === item.id ? (
                  <View style={styles.renameRow}>
                    <TextInput
                      value={renameText}
                      onChangeText={setRenameText}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={() => {
                        renamePlaylist(item.id, renameText);
                        setRenamingId(null);
                      }}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.surfaceElevated,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                    <Pressable
                      onPress={() => {
                        renamePlaylist(item.id, renameText);
                        setRenamingId(null);
                      }}
                      style={({ pressed }) => [
                        styles.saveBtn,
                        { backgroundColor: theme.accent },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Check size={17} color={theme.accentText} strokeWidth={2} />
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.playlistRow}>
                    <Pressable
                      onPress={() => {
                        setSelectedPlaylistId(item.id);
                        setListQuery('');
                        setReorderMode(false);
                      }}
                      style={styles.playlistMain}
                    >
                      <View
                        style={[
                          styles.playlistIcon,
                          { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                        ]}
                      >
                        <ListMusic size={18} color={theme.accent} strokeWidth={1.75} />
                      </View>
                      <View style={styles.flex}>
                        <Text
                          numberOfLines={1}
                          style={[styles.playlistName, { color: theme.text }]}
                        >
                          {item.name}
                        </Text>
                        <Text style={[styles.playlistCount, { color: theme.textSecondary }]}>
                          {item.tracks.length} bài hát
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.plActions}>
                      <Pressable
                        onPress={() => {
                          setRenamingId(item.id);
                          setRenameText(item.name);
                        }}
                        accessibilityLabel="Đổi tên playlist"
                        style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
                      >
                        <Pencil size={16} color={theme.textSecondary} strokeWidth={1.75} />
                      </Pressable>
                      <Pressable
                        onPress={() => confirmDeletePlaylist(item)}
                        accessibilityLabel="Xóa playlist"
                        style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
                      >
                        <Trash2 size={16} color={theme.danger} strokeWidth={1.75} />
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setSelectedPlaylistId(item.id);
                          setListQuery('');
                          setReorderMode(false);
                        }}
                        style={styles.chevronBtn}
                      >
                        <ChevronRight size={17} color={theme.textMuted} strokeWidth={1.75} />
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            )}
          />
        </View>
      ) : (
        <View style={styles.flex}>
          {selectedPlaylist ? (
            <View style={[styles.subHeader, { borderBottomColor: theme.border }]}>
              <Pressable
                onPress={() => {
                  setSelectedPlaylistId(null);
                  setListQuery('');
                  setReorderMode(false);
                }}
                style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
              >
                <ChevronLeft size={18} color={theme.accent} strokeWidth={2} />
                <Text style={[styles.backText, { color: theme.accent }]}>Playlist</Text>
              </Pressable>
              <Text numberOfLines={1} style={[styles.subTitle, { color: theme.text }]}>
                {selectedPlaylist.name}
              </Text>
            </View>
          ) : null}

          {activeTracks.length > 0 ? (
            <View style={styles.playAllRow}>
              <Text style={[styles.countLabel, { color: theme.textSecondary }]}>
                {reorderMode && canReorder
                  ? 'Kéo biểu tượng ≡ để sắp xếp'
                  : trimmedListQuery
                    ? `Tìm thấy ${filteredTracks.length} / ${activeTracks.length} bài hát`
                    : `${activeTracks.length} bài hát`}
              </Text>
              <View style={styles.playAllActions}>
                {canReorder ? (
                  <Pressable
                    onPress={() => setReorderMode((prev) => !prev)}
                    style={({ pressed }) => [
                      styles.reorderToggleBtn,
                      {
                        backgroundColor: reorderMode ? theme.accentSoft : theme.surface,
                        borderColor: reorderMode ? theme.accentBorder : theme.border,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    {reorderMode ? (
                      <Check size={14} color={theme.accent} strokeWidth={2} />
                    ) : (
                      <ArrowUpDown size={14} color={theme.textSecondary} strokeWidth={1.85} />
                    )}
                    <Text
                      style={[
                        styles.reorderToggleText,
                        { color: reorderMode ? theme.accent : theme.textSecondary },
                      ]}
                    >
                      {reorderMode ? 'Xong' : 'Sắp xếp'}
                    </Text>
                  </Pressable>
                ) : null}
                {filteredTracks.length > 0 && !(reorderMode && canReorder) ? (
                  <Pressable
                    onPress={() => void playTracks(filteredTracks, 0)}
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
                      Phát tất cả
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          {reorderMode && canReorder && activeListId ? (
            <ReorderableTrackList
              tracks={activeTracks}
              currentTrackId={currentTrackId}
              bottomInset={bottomInset}
              onReorder={(from, to) => reorderListTrack(activeListId, from, to)}
            />
          ) : (
            <FlatList
              data={filteredTracks}
              keyExtractor={(item, idx) => `${item.id}_${idx}`}
              contentContainerStyle={{ paddingBottom: bottomInset }}
              ListEmptyComponent={
                <View style={styles.empty}>
                  <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                    {trimmedListQuery
                      ? `Không tìm thấy bài hát nào khớp "${trimmedListQuery}"`
                      : 'Danh sách đang trống'}
                  </Text>
                </View>
              }
              renderItem={({ item, index }) => {
                const originalIndex = activeTracks.findIndex((t) => t.id === item.id);
                return (
                  <TrackRow
                    track={item}
                    index={index}
                    isActive={currentTrackId === item.id}
                    onPress={() =>
                      void playTracks(
                        activeTracks,
                        originalIndex >= 0 ? originalIndex : index
                      )
                    }
                    onAddToPlaylist={() => setPickerTrack(item)}
                    onRemove={
                      selectedPlaylist
                        ? () => removeTrackFromPlaylist(selectedPlaylist.id, item.id)
                        : tab === 'love'
                          ? () => toggleFavorite(item)
                          : undefined
                    }
                  />
                );
              }}
            />
          )}
        </View>
      )}

      <PlaylistPickerModal track={pickerTrack} onClose={() => setPickerTrack(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerSearchBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerImportBtn: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerImportText: {
    fontSize: 13,
    fontWeight: '600',
  },
  title: {
    fontSize: 28,
    fontWeight: '500',
    lineHeight: 34,
    letterSpacing: -0.4,
  },
  railWrap: {
    flexShrink: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabsScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  tabsRow: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 12,
    gap: 8,
    alignItems: 'center',
  },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  tabCount: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    lineHeight: 16,
  },
  searchBarWrap: {
    paddingHorizontal: 16,
    paddingTop: 0,
    paddingBottom: 10,
  },
  searchBar: {
    height: 42,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crossMatchesBlock: {
    marginTop: 14,
    marginHorizontal: -16,
  },
  crossMatchesTitle: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  createRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  renameRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  createBtn: {
    height: 44,
    borderRadius: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  createBtnText: {
    fontWeight: '600',
    fontSize: 14,
  },
  saveBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  playlistCard: {
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  playlistMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  playlistIcon: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistName: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 20,
  },
  playlistCount: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  plActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronBtn: {
    width: 24,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
  playAllRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  playAllActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reorderToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reorderToggleText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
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
  empty: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.76,
    transform: [{ scale: 0.98 }],
  },
});
