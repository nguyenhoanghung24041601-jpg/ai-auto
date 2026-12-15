import { AudioLines, Heart, ListPlus, Music2, Plus, X } from 'lucide-react-native';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { PlayableTrack } from '../core/player';
import { useAppStore } from '../store/useAppStore';
import { formatDuration, getTheme } from '../theme/theme';
import { useTrackCover } from './useTrackCover';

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
  const isPlayableLocal = track.source === 'local' && !track.isLocalUnsupportedOnIos;
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const insertNextInQueue = useAppStore((s) => s.insertNextInQueue);
  const theme = getTheme(themeMode);
  const coverUri = useTrackCover(track);

  const hasDuration = typeof track.durationSec === 'number' && track.durationSec > 0;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: isActive
            ? theme.surfaceSubtle
            : pressed
              ? theme.surfaceSubtle
              : 'transparent',
          borderBottomColor: theme.border,
        },
      ]}
    >
      {isActive ? (
        <View style={[styles.activeRail, { backgroundColor: theme.accent }]} />
      ) : null}

      {typeof index === 'number' ? (
        <View style={styles.indexBox}>
          {isActive ? (
            <AudioLines size={15} color={theme.accent} strokeWidth={2} />
          ) : (
            <Text style={[styles.indexText, { color: theme.textMuted }]}>
              {index + 1}
            </Text>
          )}
        </View>
      ) : null}

      {coverUri ? (
        <Image
          source={{ uri: coverUri }}
          style={[styles.cover, { borderColor: theme.border }]}
        />
      ) : (
        <View
          style={[
            styles.coverPlaceholder,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
          ]}
        >
          <Music2
            size={18}
            color={isActive ? theme.accent : theme.textMuted}
            strokeWidth={1.6}
          />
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
          <View style={[styles.tag, { backgroundColor: theme.surfaceElevated }]}>
            <Text style={[styles.tagText, { color: theme.textSecondary }]}>
              {track.source.toUpperCase()}
            </Text>
          </View>
          {isCached || isPlayableLocal ? (
            <View style={[styles.tag, { backgroundColor: theme.accentSoft }]}>
              <Text style={[styles.tagText, { color: theme.accent }]}>OFFLINE</Text>
            </View>
          ) : null}
          {track.isLocalUnsupportedOnIos ? (
            <View style={[styles.tag, { backgroundColor: theme.warningSoft }]}>
              <Text style={[styles.tagText, { color: theme.warning }]}>PC</Text>
            </View>
          ) : null}
          <Text numberOfLines={1} style={[styles.singer, { color: theme.textSecondary }]}>
            {track.singer || 'Unknown'}
            {hasDuration ? ` · ${formatDuration(track.durationSec)}` : ''}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable
          onPress={() => toggleFavorite(track)}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
          accessibilityLabel={isFav ? 'Bỏ yêu thích' : 'Yêu thích'}
        >
          <Heart
            size={17}
            color={isFav ? theme.danger : theme.textMuted}
            fill={isFav ? theme.danger : 'none'}
            strokeWidth={1.75}
          />
        </Pressable>

        <Pressable
          onPress={() => insertNextInQueue(track)}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
          accessibilityLabel="Phát tiếp theo"
        >
          <ListPlus size={17} color={theme.textSecondary} strokeWidth={1.75} />
        </Pressable>

        {onAddToPlaylist ? (
          <Pressable
            onPress={onAddToPlaylist}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            accessibilityLabel="Thêm vào playlist"
          >
            <Plus size={18} color={theme.textSecondary} strokeWidth={1.75} />
          </Pressable>
        ) : null}

        {onRemove ? (
          <Pressable
            onPress={onRemove}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            accessibilityLabel="Xóa khỏi danh sách"
          >
            <X size={17} color={theme.danger} strokeWidth={1.75} />
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 10,
    paddingVertical: 10,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  activeRail: {
    position: 'absolute',
    left: 0,
    top: 16,
    bottom: 16,
    width: 3,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  indexBox: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  indexText: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  cover: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginRight: 12,
  },
  coverPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    marginRight: 4,
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 20,
    marginBottom: 4,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tag: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  tagText: {
    fontSize: 10,
    fontWeight: '600',
    lineHeight: 13,
  },
  singer: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnPressed: {
    opacity: 0.65,
    transform: [{ scale: 0.94 }],
  },
});
