import { useState } from 'react';
import { ListMusic, Plus, X } from 'lucide-react-native';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.borderStrong },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={[styles.caption, { color: theme.textMuted }]}>
                Thêm vào playlist
              </Text>
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                {track.name}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityLabel="Đóng"
              style={({ pressed }) => [
                styles.closeBtn,
                { backgroundColor: theme.surfaceElevated },
                pressed && styles.pressed,
              ]}
            >
              <X size={16} color={theme.textSecondary} strokeWidth={1.75} />
            </Pressable>
          </View>

          <Pressable
            onPress={() => {
              addToDefaultList(track);
              onClose();
            }}
            style={({ pressed }) => [
              styles.row,
              { borderBottomColor: theme.border },
              pressed && { backgroundColor: theme.surfaceSubtle },
            ]}
          >
            <View style={styles.rowLeft}>
              <ListMusic size={17} color={theme.accent} strokeWidth={1.75} />
              <Text style={[styles.rowText, { color: theme.text }]}>
                Danh sách mặc định
              </Text>
            </View>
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
                style={({ pressed }) => [
                  styles.row,
                  { borderBottomColor: theme.border },
                  pressed && { backgroundColor: theme.surfaceSubtle },
                ]}
              >
                <View style={styles.rowLeft}>
                  <ListMusic size={17} color={theme.textSecondary} strokeWidth={1.75} />
                  <Text
                    numberOfLines={1}
                    style={[styles.rowText, { color: theme.text }]}
                  >
                    {item.name}
                  </Text>
                </View>
                <Text style={[styles.countText, { color: theme.textMuted }]}>
                  {item.tracks.length}
                </Text>
              </Pressable>
            )}
          />

          <View style={styles.createRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Tên playlist mới"
              placeholderTextColor={theme.textMuted}
              returnKeyType="done"
              onSubmitEditing={handleCreateAndAdd}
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
              style={({ pressed }) => [
                styles.createBtn,
                { backgroundColor: theme.accent },
                pressed && styles.pressed,
              ]}
            >
              <Plus size={16} color={theme.accentText} strokeWidth={2} />
              <Text style={[styles.createBtnText, { color: theme.accentText }]}>
                Tạo
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    maxHeight: '76%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  headerText: {
    flex: 1,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 2,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    maxHeight: 220,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  rowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 20,
  },
  countText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  createRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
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
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  createBtnText: {
    fontWeight: '600',
    fontSize: 14,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.97 }],
  },
});
