import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppStore } from '../store/useAppStore';
import { getTheme } from '../theme/theme';

interface MiniPlayerBarProps {
  onOpenQueue: () => void;
}

export function MiniPlayerBar({ onOpenQueue }: MiniPlayerBarProps) {
  const router = useRouter();
  const themeMode = useAppStore((s) => s.themeMode);
  const playback = useAppStore((s) => s.playback);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const nextTrack = useAppStore((s) => s.nextTrack);
  const theme = getTheme(themeMode);

  const track = playback.currentTrack;
  if (!track) return null;

  const progressPct = Math.round(playback.progress.ratio * 100);

  return (
    <View style={[styles.wrapper, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
      <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
        <View
          style={[
            styles.progressFill,
            { backgroundColor: theme.accent, width: `${progressPct}%` },
          ]}
        />
      </View>

      <Pressable
        onPress={() => router.push('/player')}
        style={styles.inner}
        accessibilityLabel="Mở trình phát nhạc"
      >
        {track.picUrl ? (
          <Image source={{ uri: track.picUrl }} style={styles.cover} />
        ) : (
          <View style={[styles.coverFallback, { backgroundColor: theme.surfaceElevated }]}>
            <Text style={{ color: theme.accent, fontWeight: '700' }}>♪</Text>
          </View>
        )}

        <View style={styles.meta}>
          <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>
            {track.name}
          </Text>
          <Text numberOfLines={1} style={[styles.subtitle, { color: theme.textSecondary }]}>
            {track.singer || 'Unknown'}
            {playback.activeQuality ? ` · ${playback.activeQuality.toUpperCase()}` : ''}
            {playback.isOfflineSource ? ' · OFFLINE' : ''}
          </Text>
        </View>

        <View style={styles.controls}>
          <Pressable
            onPress={() => void togglePlayPause()}
            hitSlop={8}
            style={[styles.playBtn, { backgroundColor: theme.accent }]}
          >
            <Text style={styles.playIcon}>{playback.playing ? '❚❚' : '▶'}</Text>
          </Pressable>

          <Pressable onPress={() => void nextTrack()} hitSlop={8} style={styles.ctrlBtn}>
            <Text style={{ fontSize: 16, color: theme.text }}>⏭</Text>
          </Pressable>

          <Pressable onPress={onOpenQueue} hitSlop={8} style={styles.ctrlBtn}>
            <Text style={{ fontSize: 16, color: theme.textSecondary }}>☰</Text>
          </Pressable>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  progressTrack: {
    height: 2,
    width: '100%',
  },
  progressFill: {
    height: 2,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  cover: {
    width: 42,
    height: 42,
    borderRadius: 8,
    marginRight: 10,
  },
  coverFallback: {
    width: 42,
    height: 42,
    borderRadius: 8,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    marginRight: 8,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  ctrlBtn: {
    width: 34,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
