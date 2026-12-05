import { decodeCustomSourceScript, parseScriptMetadata } from '../custom-source';
import {
  ImportedCustomSource,
  ImportedLibrary,
  ImportedSettings,
  ImporterError,
  LxBackupListInput,
  LxBackupTrackInput,
  LxDatasSnapshotInput,
  LxDesktopBackupInput,
  LxIosPortableExport,
  LxUserApiEntry,
  NormalizedPlaylist,
  NormalizedTrack,
  NormalizedTrackMeta,
  TrackQualityOption,
} from './types';

const DEFAULT_SETTINGS: ImportedSettings = {
  playQuality: '320k',
  togglePlayMethod: 'listLoop',
  autoSkipOnError: true,
  playbackRate: 1,
  activeUserApiId: null,
};

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function asOptionalString(val: unknown): string | undefined {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return undefined;
}

function normalizeQualitys(raw: unknown): TrackQualityOption[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackQualityOption[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const type = asOptionalString(item.type);
    if (!type) continue;
    const entry: TrackQualityOption = {
      type,
      ...(asOptionalString(item.size) ? { size: asOptionalString(item.size) } : {}),
      ...(asOptionalString(item.hash) ? { hash: asOptionalString(item.hash) } : {}),
    };
    out.push(entry);
  }
  return out;
}

function normalizeMeta(
  rawMeta: unknown,
  fallbackId: string,
  warnings: string[],
  contextLabel: string
): NormalizedTrackMeta {
  let parsed: Record<string, unknown> = {};
  if (typeof rawMeta === 'string') {
    if (rawMeta.trim().length > 0) {
      try {
        const candidate: unknown = JSON.parse(rawMeta);
        if (isRecord(candidate)) {
          parsed = candidate;
        }
      } catch {
        warnings.push(`Malformed meta JSON for track "${contextLabel}", using empty fallback.`);
      }
    }
  } else if (isRecord(rawMeta)) {
    parsed = rawMeta;
  }

  const songId = asOptionalString(parsed.songId) ?? fallbackId;
  const albumName = asOptionalString(parsed.albumName) ?? '';
  const picUrl = asOptionalString(parsed.picUrl) ?? '';
  const albumId = asOptionalString(parsed.albumId);
  const hash = asOptionalString(parsed.hash);
  const albumAudioId = asOptionalString(parsed.albumAudioId);
  const strMediaMid = asOptionalString(parsed.strMediaMid);
  const albumMid = asOptionalString(parsed.albumMid);
  const filePath = asOptionalString(parsed.filePath);
  const ext = asOptionalString(parsed.ext);

  return {
    songId,
    albumName,
    picUrl,
    ...(albumId !== undefined ? { albumId } : {}),
    ...(hash !== undefined ? { hash } : {}),
    ...(albumAudioId !== undefined ? { albumAudioId } : {}),
    ...(strMediaMid !== undefined ? { strMediaMid } : {}),
    ...(albumMid !== undefined ? { albumMid } : {}),
    ...(filePath !== undefined ? { filePath } : {}),
    ...(ext !== undefined ? { ext } : {}),
    qualitys: normalizeQualitys(parsed.qualitys),
  };
}

function countLyricFields(obj: Record<string, unknown>): number {
  let count = 0;
  for (const key of ['lyric', 'tlyric', 'rlyric', 'lxlyric']) {
    if (key in obj && obj[key] !== undefined && obj[key] !== null && obj[key] !== '') {
      count += 1;
    }
  }
  return count;
}

function normalizeTrack(
  raw: {
    id: string;
    name?: string;
    singer?: string;
    source?: string;
    interval?: string | null;
    meta?: unknown;
  },
  warnings: string[]
): NormalizedTrack {
  const source = (raw.source ?? 'kw').trim() || 'kw';
  return {
    id: String(raw.id),
    name: raw.name ?? 'Unknown Track',
    singer: raw.singer ?? '',
    source,
    interval: raw.interval ?? null,
    isLocalUnsupportedOnIos: source === 'local',
    meta: normalizeMeta(raw.meta, String(raw.id), warnings, String(raw.id)),
  };
}

function deduplicateTracks(tracks: readonly NormalizedTrack[]): NormalizedTrack[] {
  const seen = new Set<string>();
  const out: NormalizedTrack[] = [];
  for (const track of tracks) {
    if (seen.has(track.id)) continue;
    seen.add(track.id);
    out.push(track);
  }
  return out;
}

function importUserApis(
  entries: readonly LxUserApiEntry[] | undefined,
  warnings: string[]
): ImportedCustomSource[] {
  if (!Array.isArray(entries)) return [];
  const out: ImportedCustomSource[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry.script !== 'string') continue;
    try {
      const decoded = decodeCustomSourceScript(entry.script);
      const headerMeta = parseScriptMetadata(decoded);
      out.push({
        id: entry.id || `user_api_${out.length + 1}`,
        name: entry.name ?? headerMeta.name,
        description: entry.description ?? headerMeta.description,
        version: entry.version ?? headerMeta.version,
        author: entry.author ?? headerMeta.author,
        homepage: entry.homepage ?? headerMeta.homepage,
        allowShowUpdateAlert: entry.allowShowUpdateAlert ?? true,
        script: decoded,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`Skipped invalid custom source "${entry.id || 'unknown'}": ${msg}`);
    }
  }
  return out;
}

function extractSettingsAndCountLyrics(
  setting: Record<string, unknown> | undefined
): { settings: ImportedSettings; ignoredLyricConfigKeys: number } {
  if (!setting) {
    return { settings: { ...DEFAULT_SETTINGS }, ignoredLyricConfigKeys: 0 };
  }

  let ignoredLyricConfigKeys = 0;
  for (const key of Object.keys(setting)) {
    if (/lyric|lrc/i.test(key)) {
      ignoredLyricConfigKeys += 1;
    }
  }

  const playQuality =
    typeof setting['player.playQuality'] === 'string'
      ? setting['player.playQuality']
      : DEFAULT_SETTINGS.playQuality;
  const togglePlayMethod =
    typeof setting['player.togglePlayMethod'] === 'string'
      ? setting['player.togglePlayMethod']
      : DEFAULT_SETTINGS.togglePlayMethod;
  const autoSkipOnError =
    typeof setting['player.autoSkipOnError'] === 'boolean'
      ? setting['player.autoSkipOnError']
      : DEFAULT_SETTINGS.autoSkipOnError;
  const playbackRate =
    typeof setting['player.playbackRate'] === 'number' &&
    Number.isFinite(setting['player.playbackRate'])
      ? setting['player.playbackRate']
      : DEFAULT_SETTINGS.playbackRate;
  const activeUserApiId =
    typeof setting['common.apiSource'] === 'string'
      ? setting['common.apiSource']
      : null;

  return {
    settings: {
      playQuality,
      togglePlayMethod,
      autoSkipOnError,
      playbackRate,
      activeUserApiId,
    },
    ignoredLyricConfigKeys,
  };
}

function normalizeSearchHistory(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function buildStats(
  defaultList: readonly NormalizedTrack[],
  loveList: readonly NormalizedTrack[],
  userLists: readonly NormalizedPlaylist[],
  customSources: readonly ImportedCustomSource[],
  ignoredLyricsCount: number
): ImportedLibrary['stats'] {
  const allTracks = [
    ...defaultList,
    ...loveList,
    ...userLists.flatMap((pl) => pl.tracks),
  ];
  return {
    totalTracksImported: allTracks.length,
    totalPlaylistsImported: userLists.length,
    totalCustomSourcesImported: customSources.length,
    localTracksFlagged: allTracks.filter((t) => t.isLocalUnsupportedOnIos).length,
    ignoredLyricsCount,
  };
}

function importFromLxDatasSnapshot(snapshot: LxDatasSnapshotInput): ImportedLibrary {
  const warnings: string[] = [];
  const orderMap = new Map<string, Map<string, number>>();
  for (const row of snapshot.db.my_list_music_info_order ?? []) {
    if (!orderMap.has(row.listId)) {
      orderMap.set(row.listId, new Map<string, number>());
    }
    orderMap.get(row.listId)?.set(row.musicInfoId, row.order);
  }

  const tracksByList = new Map<string, NormalizedTrack[]>();
  for (const row of snapshot.db.my_list_music_info) {
    const normalized = normalizeTrack(row, warnings);
    const bucket = tracksByList.get(row.listId) ?? [];
    bucket.push(normalized);
    tracksByList.set(row.listId, bucket);
  }

  const sortBucket = (listId: string): NormalizedTrack[] => {
    const bucket = tracksByList.get(listId) ?? [];
    const orders = orderMap.get(listId);
    if (!orders || orders.size === 0) {
      return deduplicateTracks(bucket);
    }
    const indexed = bucket.map((track, idx) => ({
      track,
      idx,
      order: orders.get(track.id) ?? Number.MAX_SAFE_INTEGER,
    }));
    indexed.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.idx - b.idx));
    return deduplicateTracks(indexed.map((item) => item.track));
  };

  const defaultList = sortBucket('default');
  const loveList = sortBucket('love');

  const declaredLists = [...(snapshot.db.my_list ?? [])].sort(
    (a, b) => a.position - b.position
  );
  const declaredIds = new Set<string>(['default', 'love']);
  const userLists: NormalizedPlaylist[] = [];

  for (const listRow of declaredLists) {
    declaredIds.add(listRow.id);
    userLists.push({
      id: listRow.id,
      name: listRow.name,
      source: listRow.source ?? null,
      sourceListId: listRow.sourceListId ?? null,
      position: listRow.position,
      tracks: sortBucket(listRow.id),
    });
  }

  for (const listId of tracksByList.keys()) {
    if (declaredIds.has(listId)) continue;
    userLists.push({
      id: listId,
      name: listId,
      source: null,
      sourceListId: null,
      position: userLists.length,
      tracks: sortBucket(listId),
    });
  }

  const customSources = importUserApis(snapshot.userApi?.userApis, warnings);
  const { settings, ignoredLyricConfigKeys } = extractSettingsAndCountLyrics(
    snapshot.config?.setting
  );
  const searchHistory = normalizeSearchHistory(snapshot.data?.searchHistoryList);
  const ignoredLyricsCount =
    (snapshot.db.lyric?.length ?? 0) + ignoredLyricConfigKeys;

  return {
    defaultList,
    loveList,
    userLists,
    customSources,
    searchHistory,
    settings,
    warnings,
    stats: buildStats(
      defaultList,
      loveList,
      userLists,
      customSources,
      ignoredLyricsCount
    ),
  };
}

function importFromDesktopBackup(backup: LxDesktopBackupInput): ImportedLibrary {
  const warnings: string[] = [];
  let ignoredLyricsCount = 0;

  const payload = isRecord(backup.data) ? backup.data : backup;
  const convertTrackList = (rawList: unknown): NormalizedTrack[] => {
    if (!Array.isArray(rawList)) return [];
    const out: NormalizedTrack[] = [];
    for (const item of rawList) {
      if (!isRecord(item)) continue;
      const trackObj = item as LxBackupTrackInput;
      if (!trackObj.id) continue;
      ignoredLyricsCount += countLyricFields(trackObj);
      out.push(normalizeTrack(trackObj, warnings));
    }
    return deduplicateTracks(out);
  };

  const defaultList = convertTrackList(payload.defaultList);
  const loveList = convertTrackList(payload.loveList);

  const userLists: NormalizedPlaylist[] = [];
  const rawUserLists = Array.isArray(payload.userList)
    ? (payload.userList as LxBackupListInput[])
    : [];
  rawUserLists.forEach((pl, idx) => {
    if (!pl || typeof pl !== 'object') return;
    userLists.push({
      id: pl.id ?? `imported_${idx}`,
      name: pl.name ?? `Playlist ${idx + 1}`,
      source: pl.source ?? null,
      sourceListId: pl.sourceListId ?? null,
      position: idx,
      tracks: convertTrackList(pl.list),
    });
  });

  const customSources = importUserApis(payload.userApis, warnings);
  const settingObj = isRecord(payload.setting) ? payload.setting : undefined;
  const { settings, ignoredLyricConfigKeys } = extractSettingsAndCountLyrics(settingObj);
  ignoredLyricsCount += ignoredLyricConfigKeys;

  const searchHistory = normalizeSearchHistory(payload.searchHistoryList);

  return {
    defaultList,
    loveList,
    userLists,
    customSources,
    searchHistory,
    settings,
    warnings,
    stats: buildStats(
      defaultList,
      loveList,
      userLists,
      customSources,
      ignoredLyricsCount
    ),
  };
}

function importFromIosPortable(portable: LxIosPortableExport): ImportedLibrary {
  const warnings: string[] = [];
  const sanitizeTracks = (tracks: readonly NormalizedTrack[]): NormalizedTrack[] =>
    deduplicateTracks(
      tracks.map((t) => ({
        id: String(t.id),
        name: t.name,
        singer: t.singer,
        source: t.source,
        interval: t.interval ?? null,
        isLocalUnsupportedOnIos: t.source === 'local',
        meta: normalizeMeta(t.meta, String(t.id), warnings, String(t.id)),
      }))
    );

  const defaultList = sanitizeTracks(portable.defaultList ?? []);
  const loveList = sanitizeTracks(portable.loveList ?? []);
  const userLists: NormalizedPlaylist[] = (portable.userLists ?? []).map((pl, idx) => ({
    id: pl.id,
    name: pl.name,
    source: pl.source ?? null,
    sourceListId: pl.sourceListId ?? null,
    position: typeof pl.position === 'number' ? pl.position : idx,
    tracks: sanitizeTracks(pl.tracks ?? []),
  }));
  const customSources = importUserApis(portable.customSources, warnings);
  const searchHistory = normalizeSearchHistory(portable.searchHistory);
  const settings: ImportedSettings = {
    ...DEFAULT_SETTINGS,
    ...(portable.settings ?? {}),
  };

  return {
    defaultList,
    loveList,
    userLists,
    customSources,
    searchHistory,
    settings,
    warnings,
    stats: buildStats(defaultList, loveList, userLists, customSources, 0),
  };
}

export function importLxData(input: unknown): ImportedLibrary {
  if (!isRecord(input)) {
    throw new ImporterError('Import payload must be a JSON object');
  }

  if (input.format === 'lx-music-ios-v1') {
    return importFromIosPortable(input as unknown as LxIosPortableExport);
  }

  if (isRecord(input.db) && Array.isArray(input.db.my_list_music_info)) {
    return importFromLxDatasSnapshot(input as unknown as LxDatasSnapshotInput);
  }

  if (
    input.type === 'allData' ||
    input.type === 'playList_v2' ||
    input.type === 'playListPart_v2' ||
    isRecord(input.data) ||
    Array.isArray(input.defaultList) ||
    Array.isArray(input.loveList) ||
    Array.isArray(input.userList)
  ) {
    return importFromDesktopBackup(input as unknown as LxDesktopBackupInput);
  }

  throw new ImporterError('Unrecognized LX Music data format');
}

export function exportIosPortableData(
  library: ImportedLibrary,
  exportedAt = new Date().toISOString()
): LxIosPortableExport {
  return {
    format: 'lx-music-ios-v1',
    exportedAt,
    lyricsIncluded: false,
    defaultList: library.defaultList,
    loveList: library.loveList,
    userLists: library.userLists,
    customSources: library.customSources,
    searchHistory: library.searchHistory,
    settings: library.settings,
  };
}
