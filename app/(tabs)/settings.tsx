import { useEffect, useState } from 'react';
import {
  Download,
  FileCode2,
  HardDrive,
  Moon,
  Plus,
  RefreshCw,
  Share,
  Star,
  Sun,
  Trash2,
  Unplug,
  Wifi,
  X,
} from 'lucide-react-native';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AudioQuality,
  decodeCustomSourceScript,
  ManagedSourceSummary,
  parseScriptMetadata,
} from '../../src/core/custom-source';
import {
  pickBackupFileBytes,
  pickCustomSourceScriptText,
  sharePlayListV2Lxmc,
  sharePortableBackupJson,
} from '../../src/core/importer/iosFileImporter';
import { APP_VERSION } from '../../src/appInfo';
import { ActiveSyncMode, useAppStore } from '../../src/store/useAppStore';
import { getListBottomInset, getTheme } from '../../src/theme/theme';

const QUALITY_OPTIONS: ReadonlyArray<{ id: AudioQuality; label: string }> = [
  { id: 'auto', label: 'Tự động (Khuyên dùng)' },
  { id: '320k', label: '320K' },
  { id: '128k', label: '128K' },
  { id: 'flac', label: 'FLAC' },
  { id: 'flac24bit', label: 'FLAC 24-bit' },
  { id: 'hires', label: 'Hi-Res' },
];

const SYNC_MODE_OPTIONS: ReadonlyArray<{ id: ActiveSyncMode; label: string }> = [
  { id: 'merge_local_remote', label: 'Gộp 2 chiều (ưu tiên iPhone)' },
  { id: 'merge_remote_local', label: 'Gộp 2 chiều (ưu tiên PC)' },
  { id: 'overwrite_remote_local', label: 'Lấy từ PC sang iPhone' },
  { id: 'overwrite_local_remote', label: 'Đẩy từ iPhone sang PC' },
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type PendingSourceCandidate =
  | {
      readonly kind: 'script';
      readonly content: string;
      readonly previewName: string;
      readonly previewVersion?: string;
    }
  | {
      readonly kind: 'url';
      readonly url: string;
      readonly previewName: string;
    };

function previewScriptInfo(
  rawScript: string,
  fallbackName: string
): { name: string; version?: string } {
  try {
    const decoded = decodeCustomSourceScript(rawScript);
    const meta = parseScriptMetadata(decoded);
    return {
      name: meta.name || fallbackName,
      version: meta.version || undefined,
    };
  } catch {
    return { name: fallbackName };
  }
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const themeMode = useAppStore((s) => s.themeMode);
  const toggleThemeMode = useAppStore((s) => s.toggleThemeMode);
  const currentTrackId = useAppStore((s) => s.playback.currentTrack?.id ?? null);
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
  const [pendingSource, setPendingSource] = useState<PendingSourceCandidate | null>(null);
  const [syncUrlInput, setSyncUrlInput] = useState(syncServerUrl);
  const [syncAuthCode, setSyncAuthCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (syncServerUrl && !syncUrlInput) {
      setSyncUrlInput(syncServerUrl);
    }
  }, [syncServerUrl, syncUrlInput]);

  const theme = getTheme(themeMode);
  const bottomInset = getListBottomInset(insets.bottom, Boolean(currentTrackId));

  const commitPendingSource = async (
    candidate: PendingSourceCandidate,
    overwriteTarget: ManagedSourceSummary | null
  ) => {
    setPendingSource(null);
    setBusy(true);
    try {
      const opts = overwriteTarget
        ? { id: overwriteTarget.id, setAsDefault: overwriteTarget.isDefault }
        : { setAsDefault: managedSources.length === 0 };
      const summary =
        candidate.kind === 'script'
          ? await addCustomSourceFromScript(candidate.content, opts)
          : await addCustomSourceFromUrl(candidate.url, opts);

      if (candidate.kind === 'url') {
        setSourceUrlInput('');
      }

      if (summary.initStatus === 'ready') {
        const actionLabel = overwriteTarget
          ? `Đã ghi đè "${overwriteTarget.metadata.name}" bằng ${summary.metadata.name} (${summary.metadata.version})`
          : `${summary.metadata.name} (${summary.metadata.version}) sẵn sàng và đã lưu cục bộ`;
        Alert.alert(
          overwriteTarget ? 'Đã ghi đè nguồn nhạc' : 'Đã nạp nguồn nhạc',
          actionLabel
        );
      } else {
        Alert.alert('Lỗi khởi tạo nguồn nhạc', summary.initError ?? 'Unknown error');
      }
    } catch (err) {
      Alert.alert(
        candidate.kind === 'script'
          ? 'Không thể nạp file .js'
          : 'Không thể tải nguồn từ URL',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setBusy(false);
    }
  };

  const handleImportSourceFile = async () => {
    setBusy(true);
    try {
      const picked = await pickCustomSourceScriptText();
      if (!picked) return;
      const preview = previewScriptInfo(picked.content, picked.name);
      const candidate: PendingSourceCandidate = {
        kind: 'script',
        content: picked.content,
        previewName: preview.name,
        previewVersion: preview.version,
      };
      if (managedSources.length === 0) {
        await commitPendingSource(candidate, null);
        return;
      }
      setPendingSource(candidate);
    } catch (err) {
      Alert.alert('Không thể nạp file .js', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddSourceUrl = async () => {
    const trimmed = sourceUrlInput.trim();
    if (!trimmed) return;
    const candidate: PendingSourceCandidate = {
      kind: 'url',
      url: trimmed,
      previewName: trimmed.split('/').pop() || trimmed,
    };
    if (managedSources.length === 0) {
      await commitPendingSource(candidate, null);
      return;
    }
    setPendingSource(candidate);
  };

  const handleConnectSync = async () => {
    const targetUrl = syncUrlInput.trim();
    if (!targetUrl) {
      Alert.alert('Thiếu địa chỉ PC', 'Nhập IP LAN kèm cổng của LX Music PC (ví dụ 192.168.12.100:23332).');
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
        'Chuyển dữ liệu PC hoàn tất',
        `Đã lưu vào SQLite: ${report.totalTracksImported} bài hát, ${report.totalPlaylistsImported} playlist, ${report.totalCustomSourcesImported} nguồn nhạc.\nĐã bỏ qua ${report.ignoredLyricsCount} mục lyrics (ngoài phạm vi v1).`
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

  const syncDotColor =
    syncStatus === 'connected'
      ? theme.accent
      : syncStatus === 'error'
        ? theme.danger
        : syncStatus === 'syncing' || syncStatus === 'authenticating'
          ? theme.warning
          : theme.textMuted;

  const syncLabel =
    syncStatus === 'connected'
      ? 'Đã kết nối'
      : syncStatus === 'syncing' || syncStatus === 'authenticating'
        ? 'Đang đồng bộ'
        : syncStatus === 'error'
          ? 'Lỗi kết nối'
          : 'Ngoại tuyến';

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomInset }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.screenTitle, { color: theme.text }]}>Cài đặt</Text>

        {/* Wi-Fi LAN Sync */}
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
          Đồng bộ Wi-Fi
        </Text>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.rowBetween}>
            <View style={styles.cardHeaderLeft}>
              <Wifi size={17} color={theme.accent} strokeWidth={1.75} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>LX Music PC</Text>
            </View>
            <View style={styles.statusInline}>
              <View style={[styles.statusDot, { backgroundColor: syncDotColor }]} />
              <Text style={[styles.statusText, { color: theme.textSecondary }]}>
                {syncLabel}
              </Text>
            </View>
          </View>

          <Text style={[styles.helperText, { color: theme.textSecondary }]}>
            Bật Sync Server (cổng 23332) trên PC, nhập địa chỉ kèm cổng và mã 6 số lần đầu ghép đôi.
          </Text>

          <TextInput
            value={syncUrlInput}
            onChangeText={setSyncUrlInput}
            placeholder="192.168.12.100:23332"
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
            placeholder="Mã 6 số (để trống nếu đã ghép đôi)"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="number-pad"
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.text,
                marginBottom: 12,
              },
            ]}
          />

          <View style={styles.chipWrap}>
            {SYNC_MODE_OPTIONS.map((opt) => {
              const active = syncMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setSyncMode(opt.id)}
                  style={({ pressed }) => [
                    styles.optionChip,
                    {
                      backgroundColor: active ? theme.accentSoft : theme.surfaceElevated,
                      borderColor: active ? theme.accentBorder : theme.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.optionChipText,
                      { color: active ? theme.accent : theme.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actionStack}>
            {syncStatus === 'connected' ? (
              <Pressable
                onPress={disconnectSyncServer}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  { borderColor: theme.danger, backgroundColor: theme.dangerSoft },
                  pressed && styles.pressed,
                ]}
              >
                <Unplug size={15} color={theme.danger} strokeWidth={1.75} />
                <Text style={[styles.secondaryBtnText, { color: theme.danger }]}>
                  Ngắt kết nối ({syncServerName ?? 'PC'})
                </Text>
              </Pressable>
            ) : (
              <Pressable
                disabled={busy}
                onPress={() => void handleConnectSync()}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: theme.accent },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>
                  Kết nối và đồng bộ
                </Text>
              </Pressable>
            )}
          </View>

          <Text style={[styles.metaNote, { color: theme.textMuted }]}>
            {syncMessage}
          </Text>
        </View>

        {/* PC Backup Import / Export */}
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
          Sao lưu và chuyển dữ liệu
        </Text>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Tệp .lxmc và JSON
          </Text>
          <Text style={[styles.helperText, { color: theme.textSecondary }]}>
            Dữ liệu lưu bền vững vào SQLite trên máy, giữ nguyên khi cập nhật cùng Bundle ID.
          </Text>

          <Pressable
            disabled={busy}
            onPress={() => void handleImportPcBackup()}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: theme.primaryBtnBg, marginBottom: 8 },
              pressed && styles.pressed,
            ]}
          >
            <Download size={16} color={theme.primaryBtnText} strokeWidth={1.75} />
            <Text style={[styles.primaryBtnText, { color: theme.primaryBtnText }]}>
              Nhập tệp .lxmc hoặc JSON
            </Text>
          </Pressable>

          <View style={styles.btnPair}>
            <Pressable
              disabled={busy}
              onPress={() => void handleExportLxmcForPc()}
              style={({ pressed }) => [
                styles.secondaryBtn,
                styles.flex,
                { borderColor: theme.borderStrong, backgroundColor: theme.surfaceElevated },
                pressed && styles.pressed,
              ]}
            >
              <Share size={15} color={theme.text} strokeWidth={1.75} />
              <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                Xuất .lxmc (PC)
              </Text>
            </Pressable>

            <Pressable
              disabled={busy}
              onPress={() => void handleExportBackup()}
              style={({ pressed }) => [
                styles.secondaryBtn,
                styles.flex,
                { borderColor: theme.borderStrong, backgroundColor: theme.surfaceElevated },
                pressed && styles.pressed,
              ]}
            >
              <Share size={15} color={theme.textSecondary} strokeWidth={1.75} />
              <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                Xuất JSON
              </Text>
            </Pressable>
          </View>

          {lastMigrationReport ? (
            <View style={[styles.reportBox, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={[styles.reportTitle, { color: theme.text }]}>
                Lần nhập gần nhất: {lastMigrationReport.totalTracksImported} bài ·{' '}
                {lastMigrationReport.totalPlaylistsImported} playlist ·{' '}
                {lastMigrationReport.totalCustomSourcesImported} nguồn
              </Text>
              <Text style={[styles.reportSub, { color: theme.textSecondary }]}>
                Đã bỏ qua {lastMigrationReport.ignoredLyricsCount} mục lyrics
              </Text>
            </View>
          ) : null}
        </View>

        {/* Custom Sources */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionLabel, { color: theme.textSecondary, marginTop: 0, marginBottom: 0 }]}>
            Nguồn nhạc tùy chỉnh ({managedSources.filter((s) => s.enabled).length}/{managedSources.length} đang bật)
          </Text>
          {managedSources.some((s) => !s.enabled) ? (
            <Pressable
              disabled={busy}
              onPress={() => {
                setBusy(true);
                void Promise.all(
                  managedSources
                    .filter((s) => !s.enabled)
                    .map((s) => toggleCustomSource(s.id, true))
                ).finally(() => setBusy(false));
              }}
              style={({ pressed }) => [
                styles.enableAllBtn,
                { backgroundColor: theme.accentSoft, borderColor: theme.accentBorder },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.enableAllText, { color: theme.accent }]}>Bật tất cả</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeaderLeft}>
            <FileCode2 size={17} color={theme.accent} strokeWidth={1.75} />
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Script nguồn nhạc (.js)
            </Text>
          </View>
          <Text style={[styles.helperText, { color: theme.textSecondary }]}>
            Bật cùng lúc tất cả nguồn: mỗi bài sẽ tự hỏi song song các nguồn đang bật và phát ngay nguồn nào trả nhạc nhanh nhất — bài A ở nguồn 1, bài B ở nguồn 2 đều tự phát mà không cần đổi tay.
          </Text>

          <Pressable
            disabled={busy}
            onPress={() => void handleImportSourceFile()}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: theme.accent },
              pressed && styles.pressed,
            ]}
          >
            <Plus size={16} color={theme.accentText} strokeWidth={2} />
            <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>
              Thêm tệp nguồn nhạc (.js)
            </Text>
          </Pressable>

          <View style={styles.urlRow}>
            <TextInput
              value={sourceUrlInput}
              onChangeText={setSourceUrlInput}
              placeholder="Hoặc dán URL tệp .js"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.input,
                styles.flex,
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
              style={({ pressed }) => [
                styles.urlBtn,
                { borderColor: theme.borderStrong, backgroundColor: theme.surfaceElevated },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: theme.text }]}>Tải</Text>
            </Pressable>
          </View>

          {managedSources.map((src) => (
            <View key={src.id} style={[styles.sourceItem, { borderTopColor: theme.border }]}>
              <View style={styles.flex}>
                <View style={styles.sourceNameRow}>
                  <Text
                    numberOfLines={1}
                    style={[styles.sourceName, { color: theme.text }]}
                  >
                    {src.metadata.name}
                  </Text>
                  {src.isDefault ? (
                    <Star
                      size={13}
                      color={theme.accent}
                      fill={theme.accent}
                      strokeWidth={1.75}
                    />
                  ) : null}
                </View>
                <Text
                  numberOfLines={2}
                  style={[styles.sourceMeta, { color: theme.textSecondary }]}
                >
                  {src.metadata.version} ·{' '}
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
                  trackColor={{ false: theme.surfaceElevated, true: theme.accent }}
                />
                {!src.isDefault && src.initStatus === 'ready' ? (
                  <Pressable
                    onPress={() => setDefaultCustomSource(src.id)}
                    style={({ pressed }) => [styles.iconAction, pressed && styles.pressed]}
                    accessibilityLabel="Đặt làm mặc định"
                  >
                    <Star size={16} color={theme.textSecondary} strokeWidth={1.75} />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => removeCustomSource(src.id)}
                  style={({ pressed }) => [styles.iconAction, pressed && styles.pressed]}
                  accessibilityLabel="Xóa nguồn nhạc"
                >
                  <Trash2 size={16} color={theme.danger} strokeWidth={1.75} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>

        {/* Playback Quality & Theme */}
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
          Phát nhạc và giao diện
        </Text>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text, marginBottom: 4 }]}>
            Chất lượng phát nhạc
          </Text>
          <Text style={[styles.helperText, { color: theme.textSecondary, marginTop: 2 }]}>
            Tự động ưu tiên 320K / 128K ổn định giống LX Music PC, tự chuyển mức dự phòng khi cần.
          </Text>
          <View style={styles.chipWrap}>
            {QUALITY_OPTIONS.map((opt) => {
              const active = preferredQuality === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setPreferredQuality(opt.id)}
                  style={({ pressed }) => [
                    styles.qualityChip,
                    {
                      backgroundColor: active ? theme.primaryBtnBg : theme.surfaceElevated,
                      borderColor: active ? theme.primaryBtnBg : theme.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.qualityText,
                      { color: active ? theme.primaryBtnText : theme.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.rowBetween}>
            <View style={styles.settingRowLeft}>
              {themeMode === 'dark' ? (
                <Moon size={18} color={theme.textSecondary} strokeWidth={1.75} />
              ) : (
                <Sun size={18} color={theme.textSecondary} strokeWidth={1.75} />
              )}
              <View style={styles.flex}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>Chế độ tối</Text>
                <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
                  Chuyển đổi giữa nền Graphite tối và nền sáng ấm
                </Text>
              </View>
            </View>
            <Switch
              value={themeMode === 'dark'}
              onValueChange={toggleThemeMode}
              trackColor={{ false: theme.surfaceElevated, true: theme.accent }}
            />
          </View>
        </View>

        {/* Offline Cache */}
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
          Bộ nhớ ngoại tuyến
        </Text>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.rowBetween}>
            <View style={styles.settingRowLeft}>
              <HardDrive size={18} color={theme.textSecondary} strokeWidth={1.75} />
              <View style={styles.flex}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  Nhạc đã tải offline
                </Text>
                <Text style={[styles.rowSub, { color: theme.textSecondary }]}>
                  {cacheStats.entryCount} bài · {formatBytes(cacheStats.totalBytes)}
                </Text>
              </View>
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
              style={({ pressed }) => [
                styles.cacheClearBtn,
                { borderColor: theme.danger, backgroundColor: theme.dangerSoft },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.cacheClearText, { color: theme.danger }]}>Dọn cache</Text>
            </Pressable>
          </View>
        </View>

        <Text style={[styles.versionText, { color: theme.textMuted }]}>
          LX Music iOS · phiên bản {APP_VERSION}
        </Text>
      </ScrollView>

      <Modal
        visible={pendingSource !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setPendingSource(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setPendingSource(null)}
          />
          {pendingSource ? (
            <View
              style={[
                styles.modalCard,
                { backgroundColor: theme.surface, borderColor: theme.borderStrong },
              ]}
            >
              <View style={styles.modalHeaderRow}>
                <View style={styles.flex}>
                  <Text style={[styles.modalCaption, { color: theme.textMuted }]}>
                    Thêm nguồn nhạc
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.modalTitle, { color: theme.text }]}
                  >
                    {pendingSource.previewName}
                    {pendingSource.kind === 'script' && pendingSource.previewVersion
                      ? ` (${pendingSource.previewVersion})`
                      : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setPendingSource(null)}
                  accessibilityLabel="Đóng"
                  style={({ pressed }) => [
                    styles.modalCloseBtn,
                    { backgroundColor: theme.surfaceElevated },
                    pressed && styles.pressed,
                  ]}
                >
                  <X size={16} color={theme.textSecondary} strokeWidth={1.75} />
                </Pressable>
              </View>

              <Pressable
                onPress={() => void commitPendingSource(pendingSource, null)}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: theme.accent, marginBottom: 14 },
                  pressed && styles.pressed,
                ]}
              >
                <Plus size={16} color={theme.accentText} strokeWidth={2} />
                <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>
                  Thêm mới (giữ tất cả nguồn cũ)
                </Text>
              </Pressable>

              <Text style={[styles.modalSubLabel, { color: theme.textSecondary }]}>
                Hoặc chọn 1 nguồn cũ để ghi đè / thay thế:
              </Text>

              <ScrollView style={styles.modalSourceList} showsVerticalScrollIndicator={false}>
                {managedSources.map((src) => {
                  const sameName =
                    src.metadata.name.trim().toLowerCase() ===
                    pendingSource.previewName.trim().toLowerCase();
                  return (
                    <Pressable
                      key={src.id}
                      onPress={() => void commitPendingSource(pendingSource, src)}
                      style={({ pressed }) => [
                        styles.modalSourceRow,
                        {
                          borderColor: sameName ? theme.accentBorder : theme.border,
                          backgroundColor: sameName
                            ? theme.accentSoft
                            : theme.surfaceElevated,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <RefreshCw
                        size={15}
                        color={sameName ? theme.accent : theme.textSecondary}
                        strokeWidth={1.75}
                      />
                      <View style={styles.flex}>
                        <View style={styles.sourceNameRow}>
                          <Text
                            numberOfLines={1}
                            style={[styles.sourceName, { color: theme.text }]}
                          >
                            {src.metadata.name}
                          </Text>
                          {src.isDefault ? (
                            <Star
                              size={12}
                              color={theme.accent}
                              fill={theme.accent}
                              strokeWidth={1.75}
                            />
                          ) : null}
                          {sameName ? (
                            <Text style={[styles.sameNameTag, { color: theme.accent }]}>
                              Trùng tên
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          numberOfLines={1}
                          style={[styles.sourceMeta, { color: theme.textSecondary }]}
                        >
                          {src.metadata.version} · {src.id}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  screenTitle: {
    fontSize: 28,
    fontWeight: '500',
    lineHeight: 34,
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  enableAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  enableAllText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 16,
    marginBottom: 8,
    marginLeft: 2,
  },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 20,
  },
  helperText: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    marginBottom: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  settingRowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowSub: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  statusInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  optionChipText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
  qualityChip: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qualityText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  actionStack: {
    marginTop: 14,
  },
  primaryBtn: {
    height: 44,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 8,
  },
  primaryBtnText: {
    fontWeight: '600',
    fontSize: 14,
  },
  secondaryBtn: {
    height: 42,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 6,
  },
  secondaryBtnText: {
    fontWeight: '500',
    fontSize: 13,
  },
  urlBtn: {
    height: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  urlRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    alignItems: 'center',
  },
  input: {
    height: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  metaNote: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
  },
  sourceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  sourceNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sourceName: {
    flexShrink: 1,
    fontWeight: '500',
    fontSize: 14,
    lineHeight: 19,
  },
  sourceMeta: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  sourceActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconAction: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPair: {
    flexDirection: 'row',
    gap: 8,
  },
  reportBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
  },
  reportTitle: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
  reportSub: {
    fontSize: 12,
    marginTop: 3,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 16,
  },
  cacheClearBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cacheClearText: {
    fontSize: 12,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    maxHeight: '78%',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  modalCaption: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 2,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubLabel: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 8,
  },
  modalSourceList: {
    maxHeight: 240,
  },
  modalSourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  sameNameTag: {
    fontSize: 11,
    fontWeight: '600',
  },
  versionText: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 20,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.76,
    transform: [{ scale: 0.98 }],
  },
});
