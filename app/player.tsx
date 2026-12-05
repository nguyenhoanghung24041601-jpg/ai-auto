import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Alert,
  Image,
  LayoutChangeEvent,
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

const MODE_META: Record<PlayMode, { icon: string; label: string }> = {
  listLoop: { icon: '🔁', label: 'Lặp danh sách' },
  random: { icon: '🔀', label: 'Ngẫu nhiên' },
  singleLoop: { icon: '🔂', label: 'Lặp 1 bài' },
  list: { icon: '➡', label: 'Tuần tự' },
  none: { icon: '⏹', label: 'Dừng sau bài' },
};

const MODE_ORDER: readonly PlayMode[] = [
  'listLoop',
  'random',
  'singleLoop',
  'list',
  'none',
];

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
  const track = playback.currentTrack;

  if (!track) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={{ color: theme.text, fontSize: 16 }}>⌄ Đóng</Text>
          </Pressable>
        </View>
        <View style={styles.emptyWrap}>
          <Text style={{ color: theme.textSecondary, fontSize: 15 }}>
            Chưa có bài hát nào đang phát
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const isFav = loveList.some((t) => t.id === track.id);
  const isCached = offlineEntries.some((e) => e.trackId === track.id);
  const modeInfo = MODE_META[playback.queue.mode];
  const progressPct = Math.round(playback.progress.ratio * 100);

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
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>⌄ Thu gọn</Text>
        </Pressable>
        <View style={styles.headerBadges}>
          <View style={[styles.pill, { backgroundColor: theme.accentSoft }]}>
            <Text style={{ color: theme.accent, fontSize: 11, fontWeight: '700' }}>
              {track.source.toUpperCase()} · {(playback.activeQuality ?? preferredQuality).toUpperCase()}
            </Text>
          </View>
          {playback.isOfflineSource && (
            <View style={[styles.pill, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={{ color: theme.text, fontSize: 11, fontWeight: '700' }}>OFFLINE</Text>
            </View>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.artworkWrap, { backgroundColor: theme.surfaceElevated }]}>
          {track.picUrl ? (
            <Image source={{ uri: track.picUrl }} style={styles.artwork} />
          ) : (
            <Text style={[styles.artworkFallback, { color: theme.accent }]}>♪</Text>
          )}
        </View>

        <View style={styles.trackHeader}>
          <Text numberOfLines={2} style={[styles.trackTitle, { color: theme.text }]}>
            {track.name}
          </Text>
          <Text numberOfLines={1} style={[styles.trackArtist, { color: theme.textSecondary }]}>
            {track.singer || 'Unknown Artist'}
            {track.albumName ? ` — ${track.albumName}` : ''}
          </Text>
          {playback.lastError && (
            <Text style={[styles.errorBanner, { color: theme.danger }]}>
              {playback.lastError}
            </Text>
          )}
        </View>

        <View style={styles.progressSection}>
          <Pressable
            onLayout={handleBarLayout}
            onPress={(e) => {
              const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / barWidth));
              void seekTo(ratio * playback.progress.durationSec);
            }}
            style={styles.seekHitArea}
          >
            <View style={[styles.seekTrack, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.seekFill,
                  { backgroundColor: theme.accent, width: `${progressPct}%` },
                ]}
              />
            </View>
          </Pressable>
          <View style={styles.timeRow}>
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              {formatDuration(playback.progress.positionSec)}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              {formatDuration(playback.progress.durationSec)}
            </Text>
          </View>
        </View>

        <View style={styles.controlsRow}>
          <Pressable onPress={cycleMode} style={styles.sideCtrl} accessibilityLabel={modeInfo.label}>
            <Text style={{ fontSize: 20 }}>{modeInfo.icon}</Text>
            <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 2 }}>
              {modeInfo.label}
            </Text>
          </Pressable>

          <Pressable onPress={() => void prevTrack()} style={styles.skipBtn}>
            <Text style={{ fontSize: 26, color: theme.text }}>⏮</Text>
          </Pressable>

          <Pressable
            onPress={() => void togglePlayPause()}
            style={[styles.mainPlayBtn, { backgroundColor: theme.accent }]}
          >
            <Text style={styles.mainPlayText}>
              {playback.isBuffering ? '⋯' : playback.playing ? '❚❚' : '▶'}
            </Text>
          </Pressable>

          <Pressable onPress={() => void nextTrack()} style={styles.skipBtn}>
            <Text style={{ fontSize: 26, color: theme.text }}>⏭</Text>
          </Pressable>

          <Pressable onPress={() => setQueueOpen(true)} style={styles.sideCtrl}>
            <Text style={{ fontSize: 20, color: theme.text }}>☰</Text>
            <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 2 }}>
              Hàng đợi ({playback.queue.tracks.length})
            </Text>
          </Pressable>
        </View>

        <View style={[styles.actionRow, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <Pressable onPress={() => toggleFavorite(track)} style={styles.actionBtn}>
            <Text style={{ fontSize: 18, color: isFav ? theme.danger : theme.textSecondary }}>
              {isFav ? '♥' : '♡'}
            </Text>
            <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 3 }}>
              {isFav ? 'Đã thích' : 'Yêu thích'}
            </Text>
          </Pressable>

          <Pressable onPress={() => void handleDownload()} style={styles.actionBtn}>
            <Text style={{ fontSize: 18, color: isCached ? theme.accent : theme.textSecondary }}>
              {downloading ? '⏳' : isCached ? '✓' : '⬇'}
            </Text>
            <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 3 }}>
              {isCached ? 'Đã lưu' : 'Tải offline'}
            </Text>
          </Pressable>

          <Pressable onPress={() => setPickingPlaylist(true)} style={styles.actionBtn}>
            <Text style={{ fontSize: 18, color: theme.textSecondary }}>＋</Text>
            <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 3 }}>
              Vào Playlist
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
                  style={[
                    styles.qualityChip,
                    {
                      backgroundColor: selected ? theme.accent : theme.surface,
                      borderColor: selected ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: selected ? '#ffffff' : theme.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backBtn: { paddingVertical: 6, paddingRight: 12 },
  headerBadges: { flexDirection: 'row', gap: 6 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 22, paddingBottom: 32 },
  artworkWrap: {
    width: '100%',
    aspectRatio: 1,
    maxWidth: 320,
    alignSelf: 'center',
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 22,
  },
  artwork: { width: '100%', height: '100%' },
  artworkFallback: { fontSize: 88, fontWeight: '700' },
  trackHeader: { alignItems: 'center', marginBottom: 20 },
  trackTitle: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  trackArtist: { fontSize: 14, marginTop: 6, textAlign: 'center' },
  errorBanner: { fontSize: 12, marginTop: 8, textAlign: 'center' },
  progressSection: { marginBottom: 20 },
  seekHitArea: { paddingVertical: 12 },
  seekTrack: { height: 5, borderRadius: 3, overflow: 'hidden' },
  seekFill: { height: 5, borderRadius: 3 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 22,
  },
  sideCtrl: { alignItems: 'center', width: 72 },
  skipBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  mainPlayBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainPlayText: { color: '#ffffff', fontSize: 24, fontWeight: '700' },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 20,
  },
  actionBtn: { alignItems: 'center', minWidth: 76 },
  qualitySection: { marginTop: 4 },
  sectionLabel: { fontSize: 13, fontWeight: '600', marginBottom: 10 },
  qualityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  qualityChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
