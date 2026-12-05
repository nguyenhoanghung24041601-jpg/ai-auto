import { HttpTransport } from '../custom-source';

export type SyncMode =
  | 'merge_local_remote'
  | 'merge_remote_local'
  | 'overwrite_local_remote'
  | 'overwrite_remote_local'
  | 'overwrite_local_remote_full'
  | 'overwrite_remote_local_full'
  | 'cancel';

export type SyncConnectionState =
  | 'disconnected'
  | 'authenticating'
  | 'syncing'
  | 'connected'
  | 'error';

export interface SyncClientKeyInfo {
  readonly serverId: string;
  readonly clientId: string;
  readonly key: string;
  readonly serverName: string;
}

export interface SyncMusicItem {
  readonly id: string;
  readonly name: string;
  readonly singer: string;
  readonly source: string;
  readonly interval: string | null;
  readonly meta: Record<string, unknown>;
}

export interface SyncUserListInfo {
  readonly id: string;
  readonly name: string;
  readonly source?: string | null;
  readonly sourceListId?: string | null;
  readonly locationUpdateTime?: number | null;
}

export interface SyncUserListFull extends SyncUserListInfo {
  readonly list: readonly SyncMusicItem[];
}

export interface SyncListData {
  readonly defaultList: readonly SyncMusicItem[];
  readonly loveList: readonly SyncMusicItem[];
  readonly userList: readonly SyncUserListFull[];
}

export type SyncListAction =
  | { readonly action: 'list_data_overwrite'; readonly data: SyncListData }
  | {
      readonly action: 'list_create';
      readonly data: { readonly position: number; readonly listInfos: readonly SyncUserListInfo[] };
    }
  | { readonly action: 'list_remove'; readonly data: readonly string[] }
  | { readonly action: 'list_update'; readonly data: readonly SyncUserListInfo[] }
  | {
      readonly action: 'list_update_position';
      readonly data: { readonly position: number; readonly ids: readonly string[] };
    }
  | {
      readonly action: 'list_music_overwrite';
      readonly data: { readonly listId: string; readonly musicInfos: readonly SyncMusicItem[] };
    }
  | {
      readonly action: 'list_music_add';
      readonly data: {
        readonly id: string;
        readonly musicInfos: readonly SyncMusicItem[];
        readonly addMusicLocationType: 'top' | 'bottom';
      };
    }
  | {
      readonly action: 'list_music_move';
      readonly data: {
        readonly fromId: string;
        readonly toId: string;
        readonly musicInfos: readonly SyncMusicItem[];
        readonly addMusicLocationType: 'top' | 'bottom';
      };
    }
  | {
      readonly action: 'list_music_remove';
      readonly data: { readonly listId: string; readonly ids: readonly string[] };
    }
  | {
      readonly action: 'list_music_update';
      readonly data: readonly { readonly id: string; readonly musicInfo: SyncMusicItem }[];
    }
  | { readonly action: 'list_music_clear'; readonly data: readonly string[] }
  | {
      readonly action: 'list_music_update_position';
      readonly data: {
        readonly listId: string;
        readonly position: number;
        readonly ids: readonly string[];
      };
    };

export interface SyncStatusEvent {
  readonly state: SyncConnectionState;
  readonly message: string;
  readonly serverName?: string;
  readonly serverId?: string;
}

export interface SyncWebSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
}

export type WebSocketFactory = (url: string) => SyncWebSocketLike;

export interface SyncClientCallbacks {
  getLocalListData(): Promise<SyncListData> | SyncListData;
  setLocalListData(data: SyncListData): Promise<void> | void;
  applyRemoteListAction(action: SyncListAction): Promise<void> | void;
  onKeyInfoSaved(keyInfo: SyncClientKeyInfo): Promise<void> | void;
  onStatusChange(event: SyncStatusEvent): void;
}

export interface LxSyncClientOptions {
  readonly deviceName?: string;
  readonly transport?: HttpTransport;
  readonly webSocketFactory?: WebSocketFactory;
  readonly rsaKeyBits?: number;
  readonly requestTimeoutMs?: number;
}
