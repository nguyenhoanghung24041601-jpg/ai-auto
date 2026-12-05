import { AudioQuality } from '../custom-source';

export interface LxDbMyListRow {
  id: string;
  name: string;
  source?: string | null;
  sourceListId?: string | null;
  position: number;
  locationUpdateTime?: number | null;
}

export interface LxDbMusicInfoRow {
  id: string;
  listId: string;
  name: string;
  singer: string;
  source: string;
  interval?: string | null;
  meta: string | Record<string, unknown>;
}

export interface LxDbMusicOrderRow {
  listId: string;
  musicInfoId: string;
  order: number;
}

export interface LxDbLyricRow {
  id: string;
  source: string;
  type: string;
  text: string;
}

export interface LxUserApiEntry {
  id: string;
  name?: string;
  description?: string;
  version?: string;
  author?: string;
  homepage?: string;
  allowShowUpdateAlert?: boolean;
  script: string;
}

export interface LxDatasSnapshotInput {
  db: {
    my_list?: LxDbMyListRow[];
    my_list_music_info: LxDbMusicInfoRow[];
    my_list_music_info_order?: LxDbMusicOrderRow[];
    lyric?: LxDbLyricRow[];
  };
  userApi?: {
    userApis?: LxUserApiEntry[];
  };
  config?: {
    version?: string;
    setting?: Record<string, unknown>;
  };
  data?: {
    searchHistoryList?: unknown[];
    searchSetting?: Record<string, unknown>;
    songListSetting?: Record<string, unknown>;
    leaderboardSetting?: Record<string, unknown>;
  };
}

export interface LxBackupTrackInput {
  id: string;
  name?: string;
  singer?: string;
  source?: string;
  interval?: string | null;
  meta?: Record<string, unknown>;
  lyric?: unknown;
  tlyric?: unknown;
  rlyric?: unknown;
  lxlyric?: unknown;
  [key: string]: unknown;
}

export interface LxBackupListInput {
  id?: string;
  name?: string;
  source?: string | null;
  sourceListId?: string | null;
  list?: LxBackupTrackInput[];
}

export interface LxDesktopBackupInput {
  type?:
    | 'allData'
    | 'allData_v2'
    | 'playList'
    | 'playList_v2'
    | 'playListPart'
    | 'playListPart_v2'
    | 'defautlList'
    | string;
  data?:
    | {
        defaultList?: LxBackupTrackInput[];
        loveList?: LxBackupTrackInput[];
        userList?: LxBackupListInput[];
        userApis?: LxUserApiEntry[];
        setting?: Record<string, unknown>;
        searchHistoryList?: unknown[];
        id?: string;
        name?: string;
        source?: string | null;
        sourceListId?: string | null;
        list?: LxBackupTrackInput[];
      }
    | LxBackupListInput[];
  playList?: LxBackupListInput[];
  defaultList?: LxBackupTrackInput[];
  loveList?: LxBackupTrackInput[];
  userList?: LxBackupListInput[];
  userApis?: LxUserApiEntry[];
  setting?: Record<string, unknown>;
  searchHistoryList?: unknown[];
}

export interface TrackQualityOption {
  readonly type: AudioQuality | string;
  readonly size?: string;
  readonly hash?: string;
}

export interface NormalizedTrackMeta {
  readonly songId: string;
  readonly albumName: string;
  readonly picUrl: string;
  readonly albumId?: string;
  readonly hash?: string;
  readonly albumAudioId?: string;
  readonly strMediaMid?: string;
  readonly albumMid?: string;
  readonly filePath?: string;
  readonly ext?: string;
  readonly qualitys: readonly TrackQualityOption[];
}

export interface NormalizedTrack {
  readonly id: string;
  readonly name: string;
  readonly singer: string;
  readonly source: string;
  readonly interval: string | null;
  readonly isLocalUnsupportedOnIos: boolean;
  readonly meta: NormalizedTrackMeta;
}

export interface NormalizedPlaylist {
  readonly id: string;
  readonly name: string;
  readonly source: string | null;
  readonly sourceListId: string | null;
  readonly position: number;
  readonly tracks: readonly NormalizedTrack[];
}

export interface ImportedCustomSource {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: string;
  readonly author: string;
  readonly homepage: string;
  readonly allowShowUpdateAlert: boolean;
  readonly script: string;
}

export interface ImportedSettings {
  readonly playQuality: string;
  readonly togglePlayMethod: string;
  readonly autoSkipOnError: boolean;
  readonly playbackRate: number;
  readonly activeUserApiId: string | null;
}

export interface ImportStats {
  readonly totalTracksImported: number;
  readonly totalPlaylistsImported: number;
  readonly totalCustomSourcesImported: number;
  readonly localTracksFlagged: number;
  readonly ignoredLyricsCount: number;
}

export interface ImportedLibrary {
  readonly defaultList: readonly NormalizedTrack[];
  readonly loveList: readonly NormalizedTrack[];
  readonly userLists: readonly NormalizedPlaylist[];
  readonly customSources: readonly ImportedCustomSource[];
  readonly searchHistory: readonly string[];
  readonly settings: ImportedSettings;
  readonly warnings: readonly string[];
  readonly stats: ImportStats;
}

export interface LxIosPortableExport {
  readonly format: 'lx-music-ios-v1';
  readonly exportedAt: string;
  readonly lyricsIncluded: false;
  readonly defaultList: readonly NormalizedTrack[];
  readonly loveList: readonly NormalizedTrack[];
  readonly userLists: readonly NormalizedPlaylist[];
  readonly customSources: readonly ImportedCustomSource[];
  readonly searchHistory: readonly string[];
  readonly settings: ImportedSettings;
}

export class ImporterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImporterError';
  }
}
