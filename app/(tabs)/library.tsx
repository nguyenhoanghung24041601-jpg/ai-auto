import { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlaylistPickerModal } from '../../src/components/PlaylistPickerModal';
import { TrackRow } from '../../src/components/TrackRow';
import { PlayableTrack } from '../../src/core/player';
import { useAppStore, UserPlaylist } from '../../src/store/useAppStore';
import { getTheme } from '../../src/theme/theme';

type LibraryTab = 'love' | 'default' | 'playlists' | 'recent';

export default function LibraryScreen() {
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

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Thư viện cá nhân</Text>
      </View>

      <View style={[styles.tabsRow, { borderBottomColor: theme.border }]}>
        {(
          [
            ['love', `Yêu thích (${loveList.length})`],
            ['default', `Mặc định (${defaultList.length})`],
            ['playlists', `Playlist (${userLists.length})`],
            ['recent', `Gần đây (${recentHistory.length})`],
          ] as const
        ).map(([key, label]) => {
          const active = tab === key;
          return (
            <Pressable
              key={key}
              onPress={() => {
                setTab(key);
                setSelectedPlaylistId(null);
              }}
              style={[
                styles.tabBtn,
                active && { borderBottomColor: theme.accent, borderBottomWidth: 2 },
              ]}
            >
              <Text
                style={{
                  color: active ? theme.accent : theme.textSecondary,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'playlists' && !selectedPlaylist ? (
        <View style={styles.flex}>
          <View style={styles.createRow}>
            <TextInput
              value={newPlaylistName}
              onChangeText={setNewPlaylistName}
              placeholder="Tên playlist mới..."
              placeholderTextColor={theme.textMuted}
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
              style={[styles.createBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13 }}>+ Tạo</Text>
            </Pressable>
          </View>

          <FlatList
            data={userLists}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listPad}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={{ color: theme.textMuted }}>
                  Chưa có playlist tự tạo. Tạo mới hoặc Import từ PC ở mục Cài đặt.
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
                      style={[styles.createBtn, { backgroundColor: theme.accent }]}
                    >
                      <Text style={{ color: '#ffffff', fontWeight: '700' }}>Lưu</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.playlistRow}>
                    <Pressable
                      onPress={() => setSelectedPlaylistId(item.id)}
                      style={styles.flex}
                    >
                      <Text style={[styles.playlistName, { color: theme.text }]}>
                        {item.name}
                      </Text>
                      <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2 }}>
                        {item.tracks.length} bài hát
                      </Text>
                    </Pressable>
                    <View style={styles.plActions}>
                      <Pressable
                        onPress={() => {
                          setRenamingId(item.id);
                          setRenameText(item.name);
                        }}
                        style={styles.smallBtn}
                      >
                        <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Sửa</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => confirmDeletePlaylist(item)}
                        style={styles.smallBtn}
                      >
                        <Text style={{ color: theme.danger, fontSize: 12 }}>Xóa</Text>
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
          {selectedPlaylist && (
            <View style={[styles.subHeader, { borderBottomColor: theme.border }]}>
              <Pressable onPress={() => setSelectedPlaylistId(null)}>
                <Text style={{ color: theme.accent, fontWeight: '700' }}>‹ Danh sách</Text>
              </Pressable>
              <Text numberOfLines={1} style={[styles.subTitle, { color: theme.text }]}>
                {selectedPlaylist.name} ({selectedPlaylist.tracks.length})
              </Text>
            </View>
          )}

          {activeTracks.length > 0 && (
            <View style={styles.playAllRow}>
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                {activeTracks.length} bài hát
              </Text>
              <Pressable
                onPress={() => void playTracks(activeTracks, 0)}
                style={[styles.playAllBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
                  ▶ Phát tất cả
                </Text>
              </Pressable>
            </View>
          )}

          <FlatList
            data={activeTracks}
            keyExtractor={(item, idx) => `${item.id}_${idx}`}
            contentContainerStyle={styles.listPad}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={{ color: theme.textMuted }}>Danh sách đang trống</Text>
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
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 20, fontWeight: '700' },
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
  },
  createRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 14,
  },
  renameRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  createBtn: {
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistCard: {
    marginHorizontal: 14,
    marginBottom: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  playlistName: { fontSize: 15, fontWeight: '700' },
  plActions: { flexDirection: 'row', gap: 12 },
  smallBtn: { paddingVertical: 6, paddingHorizontal: 6 },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  subTitle: { flex: 1, fontSize: 15, fontWeight: '700' },
  playAllRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  playAllBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  empty: { padding: 36, alignItems: 'center' },
  listPad: { paddingBottom: 84 },
});
