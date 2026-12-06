import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ListMusic,
  Pencil,
  Play,
  Plus,
  Trash2,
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
import { TrackRow } from '../../src/components/TrackRow';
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
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);

  const theme = getTheme(themeMode);
  const bottomInset = getListBottomInset(insets.bottom, Boolean(currentTrackId));

  const [tab, setTab] = useState<LibraryTab>('love');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [pickerTrack, setPickerTrack] = useState<PlayableTrack | null>(null);

  const selectedPlaylist: UserPlaylist | null =
    userLists.find((pl) => pl.id === selectedPlaylistId) ?? null;

  const activeTracks: readonly PlayableTrack[] =
    tab === 'love'
      ? loveList
      : tab === 'default'
        ? defaultList
        : tab === 'recent'
          ? recentHistory
          : selectedPlaylist?.tracks ?? [];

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
      </View>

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

          <FlatList
            data={userLists}
            keyExtractor={(item) => item.id}
            contentContainerStyle={[styles.playlistList, { paddingBottom: bottomInset }]}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                  Chưa có playlist. Tạo mới ở trên hoặc đồng bộ từ PC trong Cài đặt.
                </Text>
              </View>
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
                      onPress={() => setSelectedPlaylistId(item.id)}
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
                        onPress={() => setSelectedPlaylistId(item.id)}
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
                onPress={() => setSelectedPlaylistId(null)}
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
                {activeTracks.length} bài hát
              </Text>
              <Pressable
                onPress={() => void playTracks(activeTracks, 0)}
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
            </View>
          ) : null}

          <FlatList
            data={activeTracks}
            keyExtractor={(item, idx) => `${item.id}_${idx}`}
            contentContainerStyle={{ paddingBottom: bottomInset }}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                  Danh sách đang trống
                </Text>
              </View>
            }
            renderItem={({ item, index }) => (
              <TrackRow
                track={item}
                index={index}
                isActive={currentTrackId === item.id}
                onPress={() => void playTracks(activeTracks, index)}
                onAddToPlaylist={() => setPickerTrack(item)}
                onRemove={
                  selectedPlaylist
                    ? () => removeTrackFromPlaylist(selectedPlaylist.id, item.id)
                    : tab === 'love'
                      ? () => toggleFavorite(item)
                      : undefined
                }
              />
            )}
          />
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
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
