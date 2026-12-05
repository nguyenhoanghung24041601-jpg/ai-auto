import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { PlayMode } from '../core/queue';
import { useAppStore } from '../store/useAppStore';
import { getTheme } from '../theme/theme';

interface QueueSheetModalProps {
  visible: boolean;
  onClose: () => void;
}

const MODE_LABELS: Record<PlayMode, string> = {
  listLoop: 'Lặp danh sách',
  random: 'Phát ngẫu nhiên',
  singleLoop: 'Lặp 1 bài',
  list: 'Phát tuần tự',
  none: 'Dừng sau bài hiện tại',
};

const MODE_CYCLE: readonly PlayMode[] = [
  'listLoop',
  'random',
  'singleLoop',
  'list',
  'none',
];

export function QueueSheetModal({ visible, onClose }: QueueSheetModalProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const playback = useAppStore((s) => s.playback);
  const playQueueIndex = useAppStore((s) => s.playQueueIndex);
  const removeFromQueue = useAppStore((s) => s.removeFromQueue);
  const moveInQueue = useAppStore((s) => s.moveInQueue);
  const setPlayMode = useAppStore((s) => s.setPlayMode);
  const theme = getTheme(themeMode);

  const { tracks, currentIndex, mode } = playback.queue;

  const cycleMode = () => {
    const idx = MODE_CYCLE.indexOf(mode);
    const nextMode = MODE_CYCLE[(idx + 1) % MODE_CYCLE.length];
    setPlayMode(nextMode);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropTap} onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <View>
              <Text style={[styles.heading, { color: theme.text }]}>
                Hàng đợi phát ({tracks.length})
              </Text>
              <Pressable onPress={cycleMode}>
                <Text style={[styles.modeText, { color: theme.accent }]}>
                  Chế độ: {MODE_LABELS[mode]} ↻
                </Text>
              </Pressable>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={{ color: theme.textSecondary, fontSize: 15, fontWeight: '600' }}>
                Đóng
              </Text>
            </Pressable>
          </View>

          <FlatList
            data={tracks}
            keyExtractor={(item, idx) => `${item.id}_${idx}`}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={{ color: theme.textMuted }}>Hàng đợi đang trống</Text>
              </View>
            }
            renderItem={({ item, index }) => {
              const isCurrent = index === currentIndex;
              return (
                <View
                  style={[
                    styles.itemRow,
                    {
                      borderBottomColor: theme.border,
                      backgroundColor: isCurrent ? theme.accentSoft : 'transparent',
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => void playQueueIndex(index)}
                    style={styles.itemMeta}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.itemTitle,
                        { color: isCurrent ? theme.accent : theme.text },
                      ]}
                    >
                      {isCurrent ? '▶ ' : `${index + 1}. `}
                      {item.name}
                    </Text>
                    <Text numberOfLines={1} style={{ color: theme.textSecondary, fontSize: 12 }}>
                      {item.singer || 'Unknown'} · {item.source.toUpperCase()}
                    </Text>
                  </Pressable>

                  <View style={styles.itemActions}>
                    {index > 0 && (
                      <Pressable
                        onPress={() => moveInQueue(index, index - 1)}
                        style={styles.smallBtn}
                      >
                        <Text style={{ color: theme.textSecondary }}>↑</Text>
                      </Pressable>
                    )}
                    {index < tracks.length - 1 && (
                      <Pressable
                        onPress={() => moveInQueue(index, index + 1)}
                        style={styles.smallBtn}
                      >
                        <Text style={{ color: theme.textSecondary }}>↓</Text>
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => removeFromQueue(item.id)}
                      style={styles.smallBtn}
                    >
                      <Text style={{ color: theme.danger }}>✕</Text>
                    </Pressable>
                  </View>
                </View>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  backdropTap: {
    flex: 1,
  },
  sheet: {
    height: '68%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heading: {
    fontSize: 17,
    fontWeight: '700',
  },
  modeText: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  empty: {
    padding: 36,
    alignItems: 'center',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  itemMeta: {
    flex: 1,
    marginRight: 8,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
