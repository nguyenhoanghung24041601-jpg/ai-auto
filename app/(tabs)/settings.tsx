import { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AudioQuality } from '../../src/core/custom-source';
import {
  pickBackupFileBytes,
  pickCustomSourceScriptText,
  sharePortableBackupJson,
} from '../../src/core/importer/iosFileImporter';
import { useAppStore } from '../../src/store/useAppStore';
import { getTheme } from '../../src/theme/theme';

const QUALITIES: readonly AudioQuality[] = [
  '128k',
  '192k',
  '320k',
  'flac',
  'flac24bit',
  'hires',
  'master',
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SettingsScreen() {
  const themeMode = useAppStore((s) => s.themeMode);
  const toggleThemeMode = useAppStore((s) => s.toggleThemeMode);
  const preferredQuality = useAppStore((s) => s.preferredQuality);
  const setPreferredQuality = useAppStore((s) => s.setPreferredQuality);
  const managedSources = useAppStore((s) => s.managedSources);
  const addCustomSourceFromScript = useAppStore((s) => s.addCustomSourceFromScript);
  const addCustomSourceFromUrl = useAppStore((s) => s.addCustomSourceFromUrl);
  const toggleCustomSource = useAppStore((s) => s.toggleCustomSource);
  const setDefaultCustomSource = useAppStore((s) => s.setDefaultCustomSource);
  const removeCustomSource = useAppStore((s) => s.removeCustomSource);
  const cacheStats = useAppStore((s) => s.cacheStats);
  const clearOfflineCache = useAppStore((s) => s.clearOfflineCache);
  const importFromBackupBytes = useAppStore((s) => s.importFromBackupBytes);
  const exportPortableBackup = useAppStore((s) => s.exportPortableBackup);
  const lastMigrationReport = useAppStore((s) => s.lastMigrationReport);

  const [sourceUrlInput, setSourceUrlInput] = useState('');
  const [busy, setBusy] = useState(false);

  const theme = getTheme(themeMode);

  const handleImportSourceFile = async () => {
    setBusy(true);
    try {
      const picked = await pickCustomSourceScriptText();
      if (!picked) return;
      const summary = await addCustomSourceFromScript(picked.content, {
        setAsDefault: true,
      });
      if (summary.initStatus === 'ready') {
        Alert.alert('Đã nạp nguồn nhạc', `${summary.metadata.name} (${summary.metadata.version})`);
      } else {
        Alert.alert('Lỗi khởi tạo nguồn nhạc', summary.initError ?? 'Unknown error');
      }
    } catch (err) {
      Alert.alert('Không thể nạp file .js', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddSourceUrl = async () => {
    const trimmed = sourceUrlInput.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const summary = await addCustomSourceFromUrl(trimmed, { setAsDefault: true });
      setSourceUrlInput('');
      Alert.alert(
        summary.initStatus === 'ready' ? 'Đã thêm nguồn từ URL' : 'Khởi tạo nguồn thất bại',
        summary.initStatus === 'ready'
          ? `${summary.metadata.name} sẵn sàng`
          : (summary.initError ?? 'Lỗi không xác định')
      );
    } catch (err) {
      Alert.alert('Không thể tải nguồn từ URL', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImportPcBackup = async () => {
    setBusy(true);
    try {
      const picked = await pickBackupFileBytes();
      if (!picked) return;
      const report = await importFromBackupBytes(picked.bytes);
      Alert.alert(
        'Chuyển dữ liệu PC → iPhone hoàn tất',
        `Đã nhập ${report.totalTracksImported} bài hát, ${report.totalPlaylistsImported} playlist, ${report.totalCustomSourcesImported} nguồn nhạc.\nĐã bỏ qua an toàn ${report.ignoredLyricsCount} mục lyrics (OUT_OF_SCOPE_V1).`
      );
    } catch (err) {
      Alert.alert('Import thất bại', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExportBackup = async () => {
    setBusy(true);
    try {
      const payload = exportPortableBackup();
      await sharePortableBackupJson(payload);
    } catch (err) {
      Alert.alert('Xuất dữ liệu thất bại', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={[styles.screenTitle, { color: theme.text }]}>Cài đặt & Quản lý</Text>

        {/* Theme */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Giao diện Tối (Dark)</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                Chuyển nhanh giữa theme sáng và tối
              </Text>
            </View>
            <Switch
              value={themeMode === 'dark'}
              onValueChange={toggleThemeMode}
              trackColor={{ false: theme.border, true: theme.accent }}
            />
          </View>
        </View>

        {/* Quality */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text, marginBottom: 10 }]}>
            Chất lượng nhạc mặc định
          </Text>
          <View style={styles.chipWrap}>
            {QUALITIES.map((q) => {
              const active = preferredQuality === q;
              return (
                <Pressable
                  key={q}
                  onPress={() => setPreferredQuality(q)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.accent : theme.surfaceElevated,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? '#ffffff' : theme.text,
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

        {/* Custom Sources */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Nguồn nhạc Custom (.js) ({managedSources.length})
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2, marginBottom: 12 }}>
            Tương thích trực tiếp script LX Music PC (kể cả định dạng nén gz_)
          </Text>

          <Pressable
            disabled={busy}
            onPress={() => void handleImportSourceFile()}
            style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
          >
            <Text style={styles.primaryBtnText}>+ Thêm file nguồn nhạc (.js)</Text>
          </Pressable>

          <View style={styles.urlRow}>
            <TextInput
              value={sourceUrlInput}
              onChangeText={setSourceUrlInput}
              placeholder="Hoặc dán URL file .js..."
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              style={[
                styles.input,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                  color: theme.text,
                },
              ]}
            />
            <Pressable
              disabled={busy}
              onPress={() => void handleAddSourceUrl()}
              style={[styles.secondaryBtn, { borderColor: theme.accent }]}
            >
              <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 12 }}>Tải</Text>
            </Pressable>
          </View>

          {managedSources.map((src) => (
            <View
              key={src.id}
              style={[styles.sourceItem, { borderTopColor: theme.border }]}
            >
              <View style={styles.flex}>
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                  {src.metadata.name} {src.isDefault ? '★' : ''}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 2 }}>
                  {src.metadata.version} · Trạng thái:{' '}
                  {src.initStatus === 'ready'
                    ? `Sẵn sàng (${src.supportedPlatforms.join(', ')})`
                    : src.initStatus === 'failed'
                      ? `Lỗi: ${src.initError}`
                      : 'Đang tắt'}
                </Text>
              </View>
              <View style={styles.sourceActions}>
                <Switch
                  value={src.enabled}
                  onValueChange={(val) => void toggleCustomSource(src.id, val)}
                  trackColor={{ false: theme.border, true: theme.accent }}
                />
                {!src.isDefault && src.initStatus === 'ready' && (
                  <Pressable onPress={() => setDefaultCustomSource(src.id)}>
                    <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>
                      Mặc định
                    </Text>
                  </Pressable>
                )}
                <Pressable onPress={() => removeCustomSource(src.id)}>
                  <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>Xóa</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>

        {/* PC -> iPhone Migration */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Chuyển dữ liệu PC → iPhone
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2, marginBottom: 12 }}>
            Import trực tiếp file backup `.lxmc` hoặc JSON xuất từ `LxDatas` của LX Music PC
            (giữ nguyên playlist, yêu thích, nguồn nhạc; bỏ qua lyrics ở v1).
          </Text>

          <View style={styles.btnPair}>
            <Pressable
              disabled={busy}
              onPress={() => void handleImportPcBackup()}
              style={[styles.primaryBtn, styles.flex, { backgroundColor: theme.accent }]}
            >
              <Text style={styles.primaryBtnText}>Import .lxmc / JSON</Text>
            </Pressable>

            <Pressable
              disabled={busy}
              onPress={() => void handleExportBackup()}
              style={[styles.secondaryBtn, { borderColor: theme.border }]}
            >
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>Xuất JSON</Text>
            </Pressable>
          </View>

          {lastMigrationReport && (
            <View style={[styles.reportBox, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
                Lần import gần nhất: {lastMigrationReport.totalTracksImported} bài ·{' '}
                {lastMigrationReport.totalPlaylistsImported} playlist ·{' '}
                {lastMigrationReport.totalCustomSourcesImported} nguồn nhạc
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 3 }}>
                Lyrics đã lọc bỏ an toàn: {lastMigrationReport.ignoredLyricsCount} mục
              </Text>
            </View>
          )}
        </View>

        {/* Offline Cache */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Cache & Tải Offline</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2 }}>
                {cacheStats.entryCount} bài đã lưu · {formatBytes(cacheStats.totalBytes)}
              </Text>
            </View>
            <Pressable
              onPress={() =>
                Alert.alert('Dọn bộ nhớ đệm', 'Xóa toàn bộ bài hát đã tải offline?', [
                  { text: 'Hủy', style: 'cancel' },
                  {
                    text: 'Xóa',
                    style: 'destructive',
                    onPress: () => void clearOfflineCache(),
                  },
                ])
              }
              style={[styles.secondaryBtn, { borderColor: theme.danger }]}
            >
              <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 12 }}>Dọn cache</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 96, gap: 12 },
  screenTitle: { fontSize: 20, fontWeight: '700', marginBottom: 4 },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
  },
  primaryBtn: {
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  secondaryBtn: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  urlRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  sourceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  sourceActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btnPair: { flexDirection: 'row', gap: 8 },
  reportBox: { marginTop: 10, padding: 10, borderRadius: 10 },
});
