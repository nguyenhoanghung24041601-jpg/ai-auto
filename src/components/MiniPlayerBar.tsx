import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import { ListMusic, Music2, Pause, Play, SkipForward } from 'lucide-react-native';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppStore } from '../store/useAppStore';
import { getTheme, MINI_PLAYER_HEIGHT } from '../theme/theme';
import { useTrackCover } from './useTrackCover';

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
  const isDark = theme.mode === 'dark';

  const track = playback.currentTrack;
  const coverUri = useTrackCover(track);
  if (!track) return null;

  const progressPct = Math.max(0, Math.min(100, Math.round(playback.progress.ratio * 100)));

  return (
    <View
      style={[
        styles.shadowShell,
        {
          shadowColor: theme.shadowColor,
          shadowOpacity: isDark ? 0.4 : 0.12,
        },
      ]}
    >
      <View
        style={[
          styles.capsule,
          { borderColor: theme.borderStrong },
        ]}
      >
        <BlurView
          intensity={isDark ? 65 : 82}
          tint={theme.blurTint}
          style={StyleSheet.absoluteFill}
        />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: theme.miniPlayerBg },
          ]}
        />

        <Pressable
          onPress={() => router.push('/player')}
          style={({ pressed }) => [styles.inner, pressed && styles.innerPressed]}
          accessibilityLabel="Mở trình phát nhạc"
        >
          {coverUri ? (
            <Image
              source={{ uri: coverUri }}
              style={[styles.cover, { borderColor: theme.border }]}
            />
          ) : (
            <View
              style={[
                styles.coverFallback,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
            >
              <Music2 size={18} color={theme.accent} strokeWidth={1.75} />
            </View>
          )}

          <View style={styles.meta}>
            <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>
              {track.name}
            </Text>
            <View style={styles.subRow}>
              <Text numberOfLines={1} style={[styles.subtitle, { color: theme.textSecondary }]}>
                {track.singer || 'Unknown'}
              </Text>
              {playback.activeQuality ? (
                <View style={[styles.qualityTag, { backgroundColor: theme.surfaceElevated }]}>
                  <Text style={[styles.qualityText, { color: theme.accent }]}>
                    {playback.activeQuality.toUpperCase()}
                  </Text>
                </View>
              ) : null}
              {playback.isOfflineSource ? (
                <View style={[styles.qualityTag, { backgroundColor: theme.accentSoft }]}>
                  <Text style={[styles.qualityText, { color: theme.accent }]}>OFFLINE</Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.controls}>
            <Pressable
              onPress={() => void togglePlayPause()}
              accessibilityLabel={playback.playing ? 'Tạm dừng' : 'Phát'}
              style={({ pressed }) => [
                styles.playBtn,
                { backgroundColor: theme.primaryBtnBg },
                pressed && styles.btnPressed,
              ]}
            >
              {playback.playing ? (
                <Pause
                  size={16}
                  color={theme.primaryBtnText}
                  fill={theme.primaryBtnText}
                  strokeWidth={1.75}
                />
              ) : (
                <Play
                  size={16}
                  color={theme.primaryBtnText}
                  fill={theme.primaryBtnText}
                  strokeWidth={1.75}
                  style={{ marginLeft: 1.5 }}
                />
              )}
            </Pressable>

            <Pressable
              onPress={() => void nextTrack()}
              accessibilityLabel="Bài tiếp theo"
              style={({ pressed }) => [styles.ctrlBtn, pressed && styles.btnPressed]}
            >
              <SkipForward size={18} color={theme.text} strokeWidth={1.75} />
            </Pressable>

            <Pressable
              onPress={onOpenQueue}
              accessibilityLabel="Hàng đợi phát"
              style={({ pressed }) => [styles.ctrlBtn, pressed && styles.btnPressed]}
            >
              <ListMusic size={18} color={theme.textSecondary} strokeWidth={1.75} />
            </Pressable>
          </View>
        </Pressable>

        <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
          <View
            style={[
              styles.progressFill,
              { backgroundColor: theme.accent, width: `${progressPct}%` },
            ]}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadowShell: {
    borderRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 16,
    elevation: Platform.OS === 'android' ? 8 : 0,
  },
  capsule: {
    height: MINI_PLAYER_HEIGHT,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  inner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 10,
    paddingRight: 8,
  },
  innerPressed: {
    opacity: 0.92,
  },
  cover: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginRight: 10,
  },
  coverFallback: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    marginRight: 8,
    justifyContent: 'center',
  },
  title: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 18,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  subtitle: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  qualityTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  qualityText: {
    fontSize: 10,
    fontWeight: '600',
    lineHeight: 13,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  ctrlBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.95 }],
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
  },
  progressFill: {
    height: 2,
  },
});
