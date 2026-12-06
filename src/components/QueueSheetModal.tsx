import {
  AudioLines,
  ChevronDown,
  ChevronUp,
  ListOrdered,
  Repeat,
  Repeat1,
  Shuffle,
  Square,
  X,
} from 'lucide-react-native';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  singleLoop: 'Lặp một bài',
  list: 'Phát tuần tự',
  none: 'Dừng sau bài này',
};

const MODE_CYCLE: readonly PlayMode[] = [
  'listLoop',
  'random',
  'singleLoop',
  'list',
  'none',
];

function renderModeIcon(mode: PlayMode, color: string) {
  switch (mode) {
    case 'listLoop':
      return <Repeat size={14} color={color} strokeWidth={1.75} />;
    case 'random':
      return <Shuffle size={14} color={color} strokeWidth={1.75} />;
    case 'singleLoop':
      return <Repeat1 size={14} color={color} strokeWidth={1.75} />;
    case 'list':
      return <ListOrdered size={14} color={color} strokeWidth={1.75} />;
    case 'none':
      return <Square size={13} color={color} strokeWidth={1.75} />;
  }
}

export function QueueSheetModal({ visible, onClose }: QueueSheetModalProps) {
  const insets = useSafeAreaInsets();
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
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.borderStrong,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: theme.borderStrong }]} />
          </View>

          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <View style={styles.headerLeft}>
              <Text style={[styles.heading, { color: theme.text }]}>
                Hàng đợi phát{' '}
                <Text style={[styles.countText, { color: theme.textMuted }]}>
                  ({tracks.length})
                </Text>
              </Text>
              <Pressable
                onPress={cycleMode}
                style={({ pressed }) => [
                  styles.modeChip,
                  { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                  pressed && styles.pressed,
                ]}
              >
                {renderModeIcon(mode, theme.accent)}
                <Text style={[styles.modeText, { color: theme.textSecondary }]}>
                  {MODE_LABELS[mode]}
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityLabel="Đóng hàng đợi"
              style={({ pressed }) => [
                styles.closeBtn,
                { backgroundColor: theme.surfaceElevated },
                pressed && styles.pressed,
              ]}
            >
              <X size={18} color={theme.textSecondary} strokeWidth={1.75} />
            </Pressable>
          </View>

          <FlatList
            data={tracks}
            keyExtractor={(item, idx) => `${item.id}_${idx}`}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                  Hàng đợi đang trống
                </Text>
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
                  <View style={styles.indexCol}>
                    {isCurrent ? (
                      <AudioLines size={15} color={theme.accent} strokeWidth={2} />
                    ) : (
                      <Text style={[styles.indexNum, { color: theme.textMuted }]}>
                        {index + 1}
                      </Text>
                    )}
                  </View>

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
                      {item.name}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.itemSub, { color: theme.textSecondary }]}
                    >
                      {item.singer || 'Unknown'} · {item.source.toUpperCase()}
                    </Text>
                  </Pressable>

                  <View style={styles.itemActions}>
                    {index > 0 ? (
                      <Pressable
                        onPress={() => moveInQueue(index, index - 1)}
                        accessibilityLabel="Đưa lên"
                        style={({ pressed }) => [styles.smallBtn, pressed && styles.pressed]}
                      >
                        <ChevronUp size={17} color={theme.textSecondary} strokeWidth={1.75} />
                      </Pressable>
                    ) : null}
                    {index < tracks.length - 1 ? (
                      <Pressable
                        onPress={() => moveInQueue(index, index + 1)}
                        accessibilityLabel="Đưa xuống"
                        style={({ pressed }) => [styles.smallBtn, pressed && styles.pressed]}
                      >
                        <ChevronDown size={17} color={theme.textSecondary} strokeWidth={1.75} />
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => removeFromQueue(item.id)}
                      accessibilityLabel="Xóa khỏi hàng đợi"
                      style={({ pressed }) => [styles.smallBtn, pressed && styles.pressed]}
                    >
                      <X size={16} color={theme.danger} strokeWidth={1.75} />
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
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    justifyContent: 'flex-end',
  },
  backdropTap: {
    flex: 1,
  },
  sheet: {
    height: '70%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  headerLeft: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 8,
  },
  heading: {
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 22,
  },
  countText: {
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  modeText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 10,
    paddingVertical: 10,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  indexCol: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  indexNum: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  itemMeta: {
    flex: 1,
    marginRight: 8,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 19,
    marginBottom: 2,
  },
  itemSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  smallBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.96 }],
  },
});
