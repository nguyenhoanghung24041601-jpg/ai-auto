import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { PlayableTrack } from '../core/player';
import { useAppStore } from '../store/useAppStore';
import { formatDuration, getTheme } from '../theme/theme';

interface TrackRowProps {
  track: PlayableTrack;
  index?: number;
  isActive?: boolean;
  onPress: () => void;
  onAddToPlaylist?: () => void;
  onRemove?: () => void;
}

export function TrackRow({
  track,
  index,
  isActive = false,
  onPress,
  onAddToPlaylist,
  onRemove,
}: TrackRowProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const isFav = useAppStore((s) => s.loveList.some((t) => t.id === track.id));
  const isCached = useAppStore((s) => s.offlineEntries.some((e) => e.trackId === track.id));
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const insertNextInQueue = useAppStore((s) => s.insertNextInQueue);
  const theme = getTheme(themeMode);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: isActive
            ? theme.accentSoft
            : pressed
              ? theme.surfaceElevated
              : theme.surface,
          borderBottomColor: theme.border,
        },
      ]}
    >
      {typeof index === 'number' && (
        <Text style={[styles.indexText, { color: isActive ? theme.accent : theme.textMuted }]}>
          {index + 1}
        </Text>
      )}

      {track.picUrl ? (
        <Image source={{ uri: track.picUrl }} style={styles.cover} />
      ) : (
        <View style={[styles.coverPlaceholder, { backgroundColor: theme.surfaceElevated }]}>
          <Text style={[styles.coverInitial, { color: theme.textMuted }]}>♪</Text>
        </View>
      )}

      <View style={styles.meta}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: isActive ? theme.accent : theme.text }]}
        >
          {track.name}
        </Text>
        <View style={styles.subRow}>
          <View style={[styles.badge, { backgroundColor: theme.surfaceElevated }]}>
            <Text style={[styles.badgeText, { color: theme.accent }]}>
              {track.source.toUpperCase()}
            </Text>
          </View>
          {isCached && (
            <View style={[styles.badge, { backgroundColor: theme.accentSoft }]}>
              <Text style={[styles.badgeText, { color: theme.accent }]}>OFFLINE</Text>
            </View>
          )}
          {track.isLocalUnsupportedOnIos && (
            <View style={[styles.badge, { backgroundColor: 'rgba(245,158,11,0.18)' }]}>
              <Text style={[styles.badgeText, { color: theme.warning }]}>PC LOCAL</Text>
            </View>
          )}
          <Text numberOfLines={1} style={[styles.singer, { color: theme.textSecondary }]}>
            {track.singer || 'Unknown'}
            {track.durationSec ? ` · ${formatDuration(track.durationSec)}` : ''}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable
          onPress={() => toggleFavorite(track)}
          hitSlop={8}
          style={styles.iconBtn}
          accessibilityLabel="Yêu thích"
        >
          <Text style={{ fontSize: 16, color: isFav ? theme.danger : theme.textMuted }}>
            {isFav ? '♥' : '♡'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => insertNextInQueue(track)}
          hitSlop={8}
          style={styles.iconBtn}
          accessibilityLabel="Phát tiếp theo"
        >
          <Text style={{ fontSize: 15, color: theme.textSecondary }}>⏭</Text>
        </Pressable>

        {onAddToPlaylist && (
          <Pressable
            onPress={onAddToPlaylist}
            hitSlop={8}
            style={styles.iconBtn}
            accessibilityLabel="Thêm vào playlist"
          >
            <Text style={{ fontSize: 18, color: theme.textSecondary }}>＋</Text>
          </Pressable>
        )}

        {onRemove && (
          <Pressable
            onPress={onRemove}
            hitSlop={8}
            style={styles.iconBtn}
            accessibilityLabel="Xóa khỏi danh sách"
          >
            <Text style={{ fontSize: 15, color: theme.danger }}>✕</Text>
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  indexText: {
    width: 24,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginRight: 6,
  },
  cover: {
    width: 44,
    height: 44,
    borderRadius: 8,
    marginRight: 12,
  },
  coverPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 8,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverInitial: {
    fontSize: 18,
    fontWeight: '700',
  },
  meta: {
    flex: 1,
    marginRight: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  badge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  singer: {
    flex: 1,
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconBtn: {
    width: 30,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
