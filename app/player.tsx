import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Check,
  ChevronDown,
  Disc3,
  Download,
  Heart,
  ListMusic,
  ListOrdered,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react-native';
import {
  Alert,
  Image,
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlaylistPickerModal } from '../src/components/PlaylistPickerModal';
import { QueueSheetModal } from '../src/components/QueueSheetModal';
import { AudioQuality } from '../src/core/custom-source';
import { PlayMode } from '../src/core/queue';
import { useAppStore } from '../src/store/useAppStore';
import { formatDuration, getTheme } from '../src/theme/theme';

const SELECTABLE_QUALITIES: readonly AudioQuality[] = [
  '128k',
  '320k',
  'flac',
  'flac24bit',
  'hires',
  'master',
];

const MODE_LABELS: Record<PlayMode, string> = {
  listLoop: 'Lặp danh sách',
  random: 'Ngẫu nhiên',
  singleLoop: 'Lặp một bài',
  list: 'Tuần tự',
  none: 'Dừng sau bài',
};

const MODE_ORDER: readonly PlayMode[] = [
  'listLoop',
  'random',
  'singleLoop',
  'list',
  'none',
];

function renderModeIcon(mode: PlayMode, color: string, size = 20) {
  switch (mode) {
    case 'listLoop':
      return <Repeat size={size} color={color} strokeWidth={1.75} />;
    case 'random':
      return <Shuffle size={size} color={color} strokeWidth={1.75} />;
    case 'singleLoop':
      return <Repeat1 size={size} color={color} strokeWidth={1.75} />;
    case 'list':
      return <ListOrdered size={size} color={color} strokeWidth={1.75} />;
    case 'none':
      return <Square size={size - 2} color={color} strokeWidth={1.75} />;
  }
}

export default function FullPlayerScreen() {
  const router = useRouter();
  const themeMode = useAppStore((s) => s.themeMode);
  const playback = useAppStore((s) => s.playback);
  const preferredQuality = useAppStore((s) => s.preferredQuality);
  const loveList = useAppStore((s) => s.loveList);
  const offlineEntries = useAppStore((s) => s.offlineEntries);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const nextTrack = useAppStore((s) => s.nextTrack);
  const prevTrack = useAppStore((s) => s.prevTrack);
  const seekTo = useAppStore((s) => s.seekTo);
  const setPlayMode = useAppStore((s) => s.setPlayMode);
  const setPreferredQuality = useAppStore((s) => s.setPreferredQuality);
  const downloadTrackOffline = useAppStore((s) => s.downloadTrackOffline);

  const [queueOpen, setQueueOpen] = useState(false);
  const [pickingPlaylist, setPickingPlaylist] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [barWidth, setBarWidth] = useState(1);

  const theme = getTheme(themeMode);
  const isDark = theme.mode === 'dark';
  const track = playback.currentTrack;

  if (!track) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            accessibilityLabel="Đóng"
          >
            <ChevronDown size={24} color={theme.text} strokeWidth={1.75} />
          </Pressable>
          <Text style={[styles.topTitle, { color: theme.textSecondary }]}>Đang phát</Text>
          <View style={styles.topSpacer} />
        </View>
        <View style={styles.emptyWrap}>
          <Disc3 size={40} color={theme.textMuted} strokeWidth={1.25} />
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Chưa có bài hát nào đang phát
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const isFav = loveList.some((t) => t.id === track.id);
  const isCached = offlineEntries.some((e) => e.trackId === track.id);
  const modeLabel = MODE_LABELS[playback.queue.mode];
  const progressRatio = Math.max(0, Math.min(1, playback.progress.ratio));
  const progressPct = Math.round(progressRatio * 100);

  const cycleMode = () => {
    const idx = MODE_ORDER.indexOf(playback.queue.mode);
    setPlayMode(MODE_ORDER[(idx + 1) % MODE_ORDER.length]);
  };

  const handleBarLayout = (e: LayoutChangeEvent) => {
    setBarWidth(Math.max(1, e.nativeEvent.layout.width));
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadTrackOffline(track);
      Alert.alert('Tải offline thành công', `Đã lưu "${track.name}" trên máy.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      Alert.alert('Không thể tải offline', msg);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={styles.grabberWrap}>
        <View style={[styles.grabber, { backgroundColor: theme.borderStrong }]} />
      </View>

      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          accessibilityLabel="Thu gọn trình phát"
        >
          <ChevronDown size={24} color={theme.text} strokeWidth={1.75} />
        </Pressable>

        <View style={styles.headerMeta}>
          <Text style={[styles.topTitle, { color: theme.textSecondary }]}>Đang phát</Text>
        </View>

        <View style={styles.headerBadges}>
          <View style={[styles.techTag, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            <Text style={[styles.techTagText, { color: theme.accent }]}>
              {track.source.toUpperCase()} · {(playback.activeQuality ?? preferredQuality).toUpperCase()}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.artworkShadow,
            {
              shadowColor: theme.shadowColor,
              shadowOpacity: isDark ? 0.5 : 0.16,
            },
          ]}
        >
          <View
            style={[
              styles.artworkWrap,
              { backgroundColor: theme.surface, borderColor: theme.borderStrong },
            ]}
          >
            {track.picUrl ? (
              <Image source={{ uri: track.picUrl }} style={styles.artwork} />
            ) : (
              <Disc3 size={76} color={theme.textMuted} strokeWidth={1.2} />
            )}
          </View>
        </View>

        <View style={styles.trackRow}>
          <View style={styles.trackMeta}>
            <Text numberOfLines={2} style={[styles.trackTitle, { color: theme.text }]}>
              {track.name}
            </Text>
            <Text numberOfLines={1} style={[styles.trackArtist, { color: theme.textSecondary }]}>
              {track.singer || 'Unknown Artist'}
              {track.albumName ? ` — ${track.albumName}` : ''}
            </Text>
          </View>
          <Pressable
            onPress={() => toggleFavorite(track)}
            accessibilityLabel={isFav ? 'Bỏ yêu thích' : 'Yêu thích'}
            style={({ pressed }) => [
              styles.favBtn,
              { backgroundColor: theme.surface, borderColor: theme.border },
              pressed && styles.pressed,
            ]}
          >
            <Heart
              size={20}
              color={isFav ? theme.danger : theme.textSecondary}
              fill={isFav ? theme.danger : 'none'}
              strokeWidth={1.75}
            />
          </Pressable>
        </View>

        {playback.isOfflineSource ? (
          <View style={styles.offlineInline}>
            <View style={[styles.techTag, { backgroundColor: theme.accentSoft, borderColor: theme.accentBorder }]}>
              <Text style={[styles.techTagText, { color: theme.accent }]}>OFFLINE</Text>
            </View>
          </View>
        ) : null}

        {playback.lastError ? (
          <Text style={[styles.errorBanner, { color: theme.danger }]}>
            {playback.lastError}
          </Text>
        ) : null}

        <View style={styles.progressSection}>
          <Pressable
            onLayout={handleBarLayout}
            onPress={(e) => {
              const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / barWidth));
              void seekTo(ratio * playback.progress.durationSec);
            }}
            style={styles.seekHitArea}
          >
            <View style={[styles.seekTrack, { backgroundColor: theme.surfaceElevated }]}>
              <View
                style={[
                  styles.seekFill,
                  { backgroundColor: theme.accent, width: `${progressPct}%` },
                ]}
              />
            </View>
            <View
              pointerEvents="none"
              style={[
                styles.seekThumb,
                {
                  backgroundColor: theme.text,
                  left: Math.max(0, Math.min(barWidth - 12, barWidth * progressRatio - 6)),
                },
              ]}
            />
          </Pressable>
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>
              {formatDuration(playback.progress.positionSec)}
            </Text>
            <Text style={[styles.timeText, { color: theme.textMuted }]}>
              {formatDuration(playback.progress.durationSec)}
            </Text>
          </View>
        </View>

        <View style={styles.controlsRow}>
          <Pressable
            onPress={cycleMode}
            style={({ pressed }) => [styles.sideCtrl, pressed && styles.pressed]}
            accessibilityLabel={modeLabel}
          >
            {renderModeIcon(playback.queue.mode, theme.textSecondary, 20)}
          </Pressable>

          <Pressable
            onPress={() => void prevTrack()}
            accessibilityLabel="Bài trước"
            style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
          >
            <SkipBack size={26} color={theme.text} fill={theme.text} strokeWidth={1.75} />
          </Pressable>

          <Pressable
            onPress={() => void togglePlayPause()}
            accessibilityLabel={playback.playing ? 'Tạm dừng' : 'Phát'}
            style={({ pressed }) => [
              styles.mainPlayBtn,
              { backgroundColor: theme.primaryBtnBg },
              pressed && styles.mainPlayPressed,
            ]}
          >
            {playback.isBuffering ? (
              <Loader2 size={26} color={theme.primaryBtnText} strokeWidth={2} />
            ) : playback.playing ? (
              <Pause
                size={28}
                color={theme.primaryBtnText}
                fill={theme.primaryBtnText}
                strokeWidth={1.75}
              />
            ) : (
              <Play
                size={28}
                color={theme.primaryBtnText}
                fill={theme.primaryBtnText}
                strokeWidth={1.75}
                style={{ marginLeft: 3 }}
              />
            )}
          </Pressable>

          <Pressable
            onPress={() => void nextTrack()}
            accessibilityLabel="Bài tiếp theo"
            style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
          >
            <SkipForward size={26} color={theme.text} fill={theme.text} strokeWidth={1.75} />
          </Pressable>

          <Pressable
            onPress={() => setQueueOpen(true)}
            accessibilityLabel="Mở hàng đợi"
            style={({ pressed }) => [styles.sideCtrl, pressed && styles.pressed]}
          >
            <ListMusic size={20} color={theme.textSecondary} strokeWidth={1.75} />
            <Text style={[styles.queueBadge, { color: theme.textMuted }]}>
              {playback.queue.tracks.length}
            </Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.actionBar,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Pressable
            onPress={cycleMode}
            style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
          >
            {renderModeIcon(playback.queue.mode, theme.accent, 17)}
            <Text numberOfLines={1} style={[styles.actionLabel, { color: theme.textSecondary }]}>
              {modeLabel}
            </Text>
          </Pressable>

          <View style={[styles.actionDivider, { backgroundColor: theme.border }]} />

          <Pressable
            onPress={() => void handleDownload()}
            style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
          >
            {downloading ? (
              <Loader2 size={17} color={theme.accent} strokeWidth={1.75} />
            ) : isCached ? (
              <Check size={17} color={theme.accent} strokeWidth={2} />
            ) : (
              <Download size={17} color={theme.textSecondary} strokeWidth={1.75} />
            )}
            <Text numberOfLines={1} style={[styles.actionLabel, { color: theme.textSecondary }]}>
              {isCached ? 'Đã lưu' : 'Tải offline'}
            </Text>
          </Pressable>

          <View style={[styles.actionDivider, { backgroundColor: theme.border }]} />

          <Pressable
            onPress={() => setPickingPlaylist(true)}
            style={({ pressed }) => [styles.actionItem, pressed && styles.pressed]}
          >
            <ListPlus size={17} color={theme.textSecondary} strokeWidth={1.75} />
            <Text numberOfLines={1} style={[styles.actionLabel, { color: theme.textSecondary }]}>
              Vào playlist
            </Text>
          </Pressable>
        </View>

        <View style={styles.qualitySection}>
          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            Chất lượng phát ưu tiên
          </Text>
          <View style={styles.qualityRow}>
            {SELECTABLE_QUALITIES.map((q) => {
              const selected = preferredQuality === q;
              return (
                <Pressable
                  key={q}
                  onPress={() => setPreferredQuality(q)}
                  style={({ pressed }) => [
                    styles.qualityChip,
                    {
                      backgroundColor: selected ? theme.accentSoft : theme.surface,
                      borderColor: selected ? theme.accentBorder : theme.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.qualityChipText,
                      { color: selected ? theme.accent : theme.textSecondary },
                    ]}
                  >
                    {q.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <QueueSheetModal visible={queueOpen} onClose={() => setQueueOpen(false)} />
      <PlaylistPickerModal
        track={pickingPlaylist ? track : null}
        onClose={() => setPickingPlaylist(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 8,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMeta: {
    flex: 1,
    alignItems: 'center',
  },
  topTitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  topSpacer: {
    width: 40,
  },
  headerBadges: {
    minWidth: 40,
    alignItems: 'flex-end',
  },
  techTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  techTagText: {
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  emptyText: {
    fontSize: 15,
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 36,
  },
  artworkShadow: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 320,
    marginTop: 12,
    marginBottom: 24,
    borderRadius: 20,
    shadowOffset: { width: 0, height: 14 },
    shadowRadius: 28,
    elevation: Platform.OS === 'android' ? 10 : 0,
  },
  artworkWrap: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 8,
  },
  trackMeta: {
    flex: 1,
  },
  trackTitle: {
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 28,
    letterSpacing: -0.2,
  },
  trackArtist: {
    fontSize: 15,
    lineHeight: 20,
    marginTop: 4,
  },
  favBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineInline: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  errorBanner: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 8,
  },
  progressSection: {
    marginTop: 8,
    marginBottom: 20,
  },
  seekHitArea: {
    height: 36,
    justifyContent: 'center',
  },
  seekTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  seekFill: {
    height: 4,
    borderRadius: 2,
  },
  seekThumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  sideCtrl: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueBadge: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  skipBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainPlayBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainPlayPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.95 }],
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    marginBottom: 24,
  },
  actionItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
  },
  actionLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  actionDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
  },
  qualitySection: {
    gap: 10,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  qualityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  qualityChip: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qualityChipText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
});
