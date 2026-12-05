import { useEffect, useState } from 'react';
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
  sharePlayListV2Lxmc,
  sharePortableBackupJson,
} from '../../src/core/importer/iosFileImporter';
import { ActiveSyncMode, useAppStore } from '../../src/store/useAppStore';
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

const SYNC_MODE_OPTIONS: ReadonlyArray<{ id: ActiveSyncMode; label: string }> = [
  { id: 'merge_local_remote', label: 'Gộp 2 chiều (ưu tiên iPhone)' },
  { id: 'merge_remote_local', label: 'Gộp 2 chiều (ưu tiên PC)' },
  { id: 'overwrite_remote_local', label: 'Lấy toàn bộ từ PC → iPhone' },
  { id: 'overwrite_local_remote', label: 'Đẩy từ iPhone → PC' },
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
  const exportPlayListV2Bytes = useAppStore((s) => s.exportPlayListV2Bytes);
  const lastMigrationReport = useAppStore((s) => s.lastMigrationReport);

  const syncStatus = useAppStore((s) => s.syncStatus);
  const syncMessage = useAppStore((s) => s.syncMessage);
  const syncServerUrl = useAppStore((s) => s.syncServerUrl);
  const syncServerName = useAppStore((s) => s.syncServerName);
  const syncMode = useAppStore((s) => s.syncMode);
  const setSyncMode = useAppStore((s) => s.setSyncMode);
  const connectSyncServer = useAppStore((s) => s.connectSyncServer);
  const disconnectSyncServer = useAppStore((s) => s.disconnectSyncServer);

  const [sourceUrlInput, setSourceUrlInput] = useState('');
  const [syncUrlInput, setSyncUrlInput] = useState(syncServerUrl);
  const [syncAuthCode, setSyncAuthCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (syncServerUrl && !syncUrlInput) {
      setSyncUrlInput(syncServerUrl);
    }
  }, [syncServerUrl, syncUrlInput]);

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
          ? `${summary.metadata.name} sẵn sàng (đã lưu vào SQLite)`
          : (summary.initError ?? 'Lỗi không xác định')
      );
    } catch (err) {
      Alert.alert('Không thể tải nguồn từ URL', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConnectSync = async () => {
    const targetUrl = syncUrlInput.trim();
    if (!targetUrl) {
      Alert.alert('Thiếu địa chỉ PC', 'Nhập IP LAN của LX Music PC (ví dụ 192.168.1.10:23332).');
      return;
    }
    setBusy(true);
    try {
      await connectSyncServer({
        serverUrl: targetUrl,
        authCode: syncAuthCode.trim() || undefined,
        mode: syncMode,
      });
      setSyncAuthCode('');
      Alert.alert('Đồng bộ thành công', 'Danh sách nhạc giữa iPhone và LX Music PC đã đồng bộ.');
    } catch (err) {
      Alert.alert(
        'Kết nối đồng bộ thất bại',
        err instanceof Error ? err.message : String(err)
      );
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
        `Đã lưu vĩnh viễn vào SQLite: ${report.totalTracksImported} bài hát, ${report.totalPlaylistsImported} playlist, ${report.totalCustomSourcesImported} nguồn nhạc.\nĐã bỏ qua an toàn ${report.ignoredLyricsCount} mục lyrics (OUT_OF_SCOPE_V1).`
      );
    } catch (err) {
      Alert.alert('Import thất bại', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExportLxmcForPc = async () => {
    setBusy(true);
    try {
      const bytes = exportPlayListV2Bytes();
      await sharePlayListV2Lxmc(bytes);
    } catch (err) {
      Alert.alert('Xuất .lxmc thất bại', err instanceof Error ? err.message : String(err));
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

  const syncBadgeColor =
    syncStatus === 'connected'
      ? theme.accent
      : syncStatus === 'error'
        ? theme.danger
        : theme.warning;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={[styles.screenTitle, { color: theme.text }]}>Cài đặt & Đồng bộ</Text>

        {/* Wi-Fi LAN Sync with LX Music PC */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Đồng bộ Wi-Fi với LX Music PC
            </Text>
            <View style={[styles.statusBadge, { borderColor: syncBadgeColor }]}>
              <Text style={{ color: syncBadgeColor, fontSize: 11, fontWeight: '700' }}>
                {syncStatus === 'connected'
                  ? 'ĐÃ KẾT NỐI'
                  : syncStatus === 'syncing' || syncStatus === 'authenticating'
                    ? 'ĐANG ĐỒNG BỘ'
                    : syncStatus === 'error'
                      ? 'LỖI'
                      : 'NGOẠI TUYẾN'}
              </Text>
            </View>
          </View>

          <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 4, marginBottom: 10 }}>
            Bật Sync Server (cổng 23332) trong LX Music PC, nhập IP LAN + mã 6 số lần đầu để đồng bộ 2 chiều tự động.
          </Text>

          <TextInput
            value={syncUrlInput}
            onChangeText={setSyncUrlInput}
            placeholder="http://192.168.1.x:23332"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.text,
                marginBottom: 8,
              },
            ]}
          />

          <TextInput
            value={syncAuthCode}
            onChangeText={setSyncAuthCode}
            placeholder="Auth Code 6 số (để trống nếu đã ghép đôi)"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.text,
                marginBottom: 10,
              },
            ]}
          />

          <View style={[styles.chipWrap, { marginBottom: 12 }]}>
            {SYNC_MODE_OPTIONS.map((opt) => {
              const active = syncMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setSyncMode(opt.id)}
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
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.btnPair}>
            {syncStatus === 'connected' ? (
              <Pressable
                onPress={disconnectSyncServer}
                style={[styles.secondaryBtn, styles.flex, { borderColor: theme.danger }]}
              >
                <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 13 }}>
                  Ngắt kết nối ({syncServerName ?? 'PC'})
                </Text>
              </Pressable>
            ) : (
              <Pressable
                disabled={busy}
                onPress={() => void handleConnectSync()}
                style={[styles.primaryBtn, styles.flex, { backgroundColor: theme.accent }]}
              >
                <Text style={styles.primaryBtnText}>Kết nối & Đồng bộ ngay</Text>
              </Pressable>
            )}
          </View>

          <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 8 }}>
            Trạng thái: {syncMessage}
          </Text>
        </View>

        {/* PC -> iPhone Migration */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Import / Export File `.lxmc` (PC ↔ iPhone)
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2, marginBottom: 12 }}>
            Lưu vĩnh viễn vào SQLite trên iPhone (không mất khi thoát app hoặc cài đè ESign cùng Bundle ID).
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
              onPress={() => void handleExportLxmcForPc()}
              style={[styles.secondaryBtn, { borderColor: theme.accent }]}
            >
              <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 12 }}>
                Xuất .lxmc (PC)
              </Text>
            </Pressable>

            <Pressable
              disabled={busy}
              onPress={() => void handleExportBackup()}
              style={[styles.secondaryBtn, { borderColor: theme.border }]}
            >
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>JSON</Text>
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

        {/* Custom Sources */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Nguồn nhạc Custom (.js) ({managedSources.length})
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 2, marginBottom: 12 }}>
            Tự động lưu & khôi phục mỗi khi mở lại app (tương thích script LX Music PC).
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
            <View key={src.id} style={[styles.sourceItem, { borderTopColor: theme.border }]}>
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
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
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
    paddingHorizontal: 12,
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
