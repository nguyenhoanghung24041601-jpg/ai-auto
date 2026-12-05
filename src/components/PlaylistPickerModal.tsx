import { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PlayableTrack } from '../core/player';
import { useAppStore } from '../store/useAppStore';
import { getTheme } from '../theme/theme';

interface PlaylistPickerModalProps {
  track: PlayableTrack | null;
  onClose: () => void;
}

export function PlaylistPickerModal({ track, onClose }: PlaylistPickerModalProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const userLists = useAppStore((s) => s.userLists);
  const addToDefaultList = useAppStore((s) => s.addToDefaultList);
  const createPlaylist = useAppStore((s) => s.createPlaylist);
  const addTrackToPlaylist = useAppStore((s) => s.addTrackToPlaylist);
  const [newName, setNewName] = useState('');
  const theme = getTheme(themeMode);

  if (!track) return null;

  const handleCreateAndAdd = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const pl = createPlaylist(trimmed);
    addTrackToPlaylist(pl.id, track);
    setNewName('');
    onClose();
  };

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            Thêm “{track.name}” vào playlist
          </Text>

          <Pressable
            onPress={() => {
              addToDefaultList(track);
              onClose();
            }}
            style={[styles.row, { borderBottomColor: theme.border }]}
          >
            <Text style={[styles.rowText, { color: theme.text }]}>
              Danh sách mặc định (Default)
            </Text>
          </Pressable>

          <FlatList
            data={userLists}
            keyExtractor={(item) => item.id}
            style={styles.list}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  addTrackToPlaylist(item.id, track);
                  onClose();
                }}
                style={[styles.row, { borderBottomColor: theme.border }]}
              >
                <Text style={[styles.rowText, { color: theme.text }]}>{item.name}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  {item.tracks.length} bài
                </Text>
              </Pressable>
            )}
          />

          <View style={styles.createRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Tên playlist mới..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.surfaceElevated,
                  color: theme.text,
                  borderColor: theme.border,
                },
              ]}
            />
            <Pressable
              onPress={handleCreateAndAdd}
              style={[styles.createBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={styles.createBtnText}>Tạo & Thêm</Text>
            </Pressable>
          </View>

          <Pressable onPress={onClose} style={styles.cancelBtn}>
            <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>Đóng</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    maxHeight: '75%',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  list: {
    maxHeight: 220,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: {
    fontSize: 15,
    fontWeight: '500',
  },
  createRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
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
  createBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  cancelBtn: {
    alignItems: 'center',
    paddingTop: 14,
  },
});
