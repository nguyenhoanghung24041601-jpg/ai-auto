import { createMsg2call } from 'message2call';
import { HttpTransport } from '../custom-source';
import {
  decodeSyncWireMessage,
  deriveAuthCodeKey,
  encodeSyncWireMessage,
  generateSyncRsaKeyPair,
  rsaDecryptOaep,
  syncAesDecrypt,
  syncAesEncrypt,
  syncMd5,
} from './crypto';
import {
  LxSyncClientOptions,
  SyncClientCallbacks,
  SyncClientKeyInfo,
  SyncListAction,
  SyncListData,
  SyncMode,
  SyncWebSocketLike,
  WebSocketFactory,
} from './types';

export const LX_SYNC_CODE = {
  helloMsg: 'Hello~::^-^::~v4~',
  idPrefix: 'OjppZDo6',
  authMsg: 'lx-music auth::',
  msgAuthFailed: 'Auth failed',
  msgBlockedIp: 'Blocked IP',
  msgConnect: 'lx-music connect',
  missingAuthCode: 'Missing auth code',
} as const;

export const LX_SYNC_CLOSE_CODE = {
  normal: 1000,
  failed: 4100,
} as const;

export interface ParsedSyncUrl {
  readonly httpProtocol: 'http:' | 'https:';
  readonly wsProtocol: 'ws:' | 'wss:';
  readonly hostPath: string;
  readonly normalizedUrl: string;
}

export function parseSyncServerUrl(rawInput: string): ParsedSyncUrl {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Địa chỉ máy chủ Sync không được để trống');
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error(`Địa chỉ máy chủ Sync không hợp lệ: "${rawInput}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Chỉ hỗ trợ giao thức http:// hoặc https://');
  }
  const httpProtocol: 'http:' | 'https:' =
    parsed.protocol === 'https:' ? 'https:' : 'http:';
  const wsProtocol: 'ws:' | 'wss:' = httpProtocol === 'https:' ? 'wss:' : 'ws:';
  const rawHostPath = `${parsed.host}${parsed.pathname}`.replace(/\/+$/, '');
  return {
    httpProtocol,
    wsProtocol,
    hostPath: rawHostPath,
    normalizedUrl: `${httpProtocol}//${rawHostPath}`,
  };
}

const defaultHttpTransport: HttpTransport = async (req) => {
  const response = await fetch(req.url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    signal: req.signal,
  });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const bodyText = await response.text();
  return { statusCode: response.status, headers, bodyText };
};

const defaultWebSocketFactory: WebSocketFactory = (url: string) => {
  return new WebSocket(url) as unknown as SyncWebSocketLike;
};

interface RemoteListQueueApi {
  onListSyncAction(action: SyncListAction): Promise<void>;
}

export class LxSyncClient {
  private readonly deviceName: string;
  private readonly transport: HttpTransport;
  private readonly webSocketFactory: WebSocketFactory;
  private readonly rsaKeyBits: number;
  private readonly requestTimeoutMs: number;
  private readonly callbacks: SyncClientCallbacks;

  private socket: SyncWebSocketLike | null = null;
  private msg2call: ReturnType<typeof createMsg2call> | null = null;
  private remoteQueueList: RemoteListQueueApi | null = null;
  private listReady = false;
  private connected = false;
  private activeKeyInfo: SyncClientKeyInfo | null = null;

  constructor(callbacks: SyncClientCallbacks, options: LxSyncClientOptions = {}) {
    this.callbacks = callbacks;
    this.deviceName = options.deviceName ?? 'LX Music iOS';
    this.transport = options.transport ?? defaultHttpTransport;
    this.webSocketFactory = options.webSocketFactory ?? defaultWebSocketFactory;
    this.rsaKeyBits = options.rsaKeyBits ?? 2048;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 10000;
  }

  isConnected(): boolean {
    return this.connected && this.listReady;
  }

  getActiveKeyInfo(): SyncClientKeyInfo | null {
    return this.activeKeyInfo;
  }

  async connect(params: {
    serverUrl: string;
    authCode?: string;
    syncMode: SyncMode;
    savedKeys?: Readonly<Record<string, SyncClientKeyInfo>>;
  }): Promise<SyncClientKeyInfo> {
    this.disconnect();

    const urlInfo = parseSyncServerUrl(params.serverUrl);
    this.callbacks.onStatusChange({
      state: 'authenticating',
      message: 'Đang kiểm tra máy chủ LX Music PC...',
    });

    const helloResp = await this.httpGet(`${urlInfo.httpProtocol}//${urlInfo.hostPath}/hello`);
    if (helloResp.statusCode !== 200 || helloResp.bodyText !== LX_SYNC_CODE.helloMsg) {
      const errMsg = 'Máy chủ không phản hồi chuẩn LX Music Sync v4';
      this.callbacks.onStatusChange({ state: 'error', message: errMsg });
      throw new Error(errMsg);
    }

    const idResp = await this.httpGet(`${urlInfo.httpProtocol}//${urlInfo.hostPath}/id`);
    if (idResp.statusCode !== 200 || !idResp.bodyText.startsWith(LX_SYNC_CODE.idPrefix)) {
      const errMsg = 'Không lấy được Server ID từ LX Music PC';
      this.callbacks.onStatusChange({ state: 'error', message: errMsg });
      throw new Error(errMsg);
    }
    const serverId = idResp.bodyText.slice(LX_SYNC_CODE.idPrefix.length);

    let keyInfo: SyncClientKeyInfo;
    const trimmedCode = params.authCode?.trim() ?? '';

    if (trimmedCode) {
      keyInfo = await this.authenticateWithCode(urlInfo, serverId, trimmedCode);
      await this.callbacks.onKeyInfoSaved(keyInfo);
    } else {
      const saved = params.savedKeys?.[serverId];
      if (!saved) {
        const errMsg = 'Cần nhập mã kết nối (Auth Code) 6 số cho lần ghép đôi đầu tiên';
        this.callbacks.onStatusChange({ state: 'error', message: errMsg });
        throw new Error(errMsg);
      }
      await this.authenticateWithKey(urlInfo, saved);
      keyInfo = saved;
    }

    this.activeKeyInfo = keyInfo;
    await this.openSyncSocket(urlInfo, keyInfo, params.syncMode);
    return keyInfo;
  }

  async sendListAction(action: SyncListAction): Promise<void> {
    if (!this.connected || !this.listReady || !this.remoteQueueList) {
      return;
    }
    await this.remoteQueueList.onListSyncAction(action);
  }

  disconnect(): void {
    this.connected = false;
    this.listReady = false;
    this.remoteQueueList = null;

    if (this.msg2call) {
      try {
        this.msg2call.destroy();
      } catch {
        // Ignore cleanup errors
      }
      this.msg2call = null;
    }

    if (this.socket) {
      const sock = this.socket;
      this.socket = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        sock.close(LX_SYNC_CLOSE_CODE.normal, 'client disconnect');
      } catch {
        // Ignore already-closed socket errors
      }
    }

    this.callbacks.onStatusChange({
      state: 'disconnected',
      message: 'Đã ngắt kết nối đồng bộ',
    });
  }

  private async authenticateWithCode(
    urlInfo: ParsedSyncUrl,
    serverId: string,
    authCode: string
  ): Promise<SyncClientKeyInfo> {
    const aesKey = deriveAuthCodeKey(authCode);
    const { publicKeyBody, privateKeyPem } = generateSyncRsaKeyPair(this.rsaKeyBits);
    const plain = `${LX_SYNC_CODE.authMsg}\n${publicKeyBody}\n${this.deviceName}\nlx_music_mobile`;
    const encryptedMsg = syncAesEncrypt(plain, aesKey);

    const resp = await this.httpGet(`${urlInfo.httpProtocol}//${urlInfo.hostPath}/ah`, {
      m: encryptedMsg,
    });

    if (resp.bodyText === LX_SYNC_CODE.msgBlockedIp) {
      this.callbacks.onStatusChange({
        state: 'error',
        message: 'IP bị máy chủ PC tạm chặn do nhập sai mã nhiều lần',
      });
      throw new Error(LX_SYNC_CODE.msgBlockedIp);
    }
    if (resp.statusCode !== 200 || resp.bodyText === LX_SYNC_CODE.msgAuthFailed) {
      this.callbacks.onStatusChange({
        state: 'error',
        message: 'Xác thực thất bại — vui lòng kiểm tra lại Auth Code trên PC',
      });
      throw new Error(LX_SYNC_CODE.msgAuthFailed);
    }

    let parsed: { clientId?: string; key?: string; serverName?: string };
    try {
      const decryptedJson = rsaDecryptOaep(resp.bodyText, privateKeyPem);
      parsed = JSON.parse(decryptedJson) as {
        clientId?: string;
        key?: string;
        serverName?: string;
      };
    } catch {
      this.callbacks.onStatusChange({
        state: 'error',
        message: 'Không giải mã được khóa ghép đôi từ PC',
      });
      throw new Error(LX_SYNC_CODE.msgAuthFailed);
    }

    if (!parsed.clientId || !parsed.key) {
      throw new Error(LX_SYNC_CODE.msgAuthFailed);
    }

    return {
      serverId,
      clientId: parsed.clientId,
      key: parsed.key,
      serverName: parsed.serverName ?? 'LX Music PC',
    };
  }

  private async authenticateWithKey(
    urlInfo: ParsedSyncUrl,
    keyInfo: SyncClientKeyInfo
  ): Promise<void> {
    const encryptedMsg = syncAesEncrypt(
      `${LX_SYNC_CODE.authMsg}${this.deviceName}`,
      keyInfo.key
    );
    const resp = await this.httpGet(`${urlInfo.httpProtocol}//${urlInfo.hostPath}/ah`, {
      i: keyInfo.clientId,
      m: encryptedMsg,
    });
    if (resp.statusCode !== 200) {
      this.callbacks.onStatusChange({
        state: 'error',
        message: 'Khóa ghép đôi đã hết hạn — hãy nhập lại Auth Code 6 số',
      });
      throw new Error(LX_SYNC_CODE.msgAuthFailed);
    }
    const decrypted = syncAesDecrypt(resp.bodyText, keyInfo.key);
    if (decrypted !== LX_SYNC_CODE.helloMsg) {
      throw new Error(LX_SYNC_CODE.msgAuthFailed);
    }
  }

  private openSyncSocket(
    urlInfo: ParsedSyncUrl,
    keyInfo: SyncClientKeyInfo,
    syncMode: SyncMode
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const token = syncAesEncrypt(LX_SYNC_CODE.msgConnect, keyInfo.key);
      const wsUrl = `${urlInfo.wsProtocol}//${urlInfo.hostPath}/socket?i=${encodeURIComponent(keyInfo.clientId)}&t=${encodeURIComponent(token)}`;

      this.callbacks.onStatusChange({
        state: 'syncing',
        message: `Đang đồng bộ với ${keyInfo.serverName}...`,
        serverName: keyInfo.serverName,
        serverId: keyInfo.serverId,
      });

      const socket = this.webSocketFactory(wsUrl);
      this.socket = socket;
      let settled = false;

      const finishResolve = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      const finishReject = (err: Error) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      };

      const m2c = createMsg2call({
        timeout: 120_000,
        funcsObj: {
          getEnabledFeatures: async (
            _serverType: string,
            supportedFeatures: Record<string, number>
          ) => {
            const enabled: Record<string, { skipSnapshot: boolean }> = {};
            if (supportedFeatures?.list === 1) {
              enabled.list = { skipSnapshot: false };
            }
            return enabled;
          },
          list_sync_get_md5: async () => {
            const listData = await this.callbacks.getLocalListData();
            return syncMd5(JSON.stringify(listData));
          },
          list_sync_get_sync_mode: async () => syncMode,
          list_sync_get_list_data: async () => this.callbacks.getLocalListData(),
          list_sync_set_list_data: async (data: SyncListData) => {
            await this.callbacks.setLocalListData(data);
          },
          list_sync_finished: async () => {
            this.listReady = true;
          },
          onListSyncAction: async (action: SyncListAction) => {
            if (!this.listReady) return;
            await this.callbacks.applyRemoteListAction(action);
          },
          finished: async () => {
            this.connected = true;
            this.listReady = true;
            this.callbacks.onStatusChange({
              state: 'connected',
              message: `Đã đồng bộ với ${keyInfo.serverName}`,
              serverName: keyInfo.serverName,
              serverId: keyInfo.serverId,
            });
            finishResolve();
          },
        },
        sendMessage: (data: Record<string, unknown>) => {
          if (this.socket !== socket) {
            throw new Error('disconnected');
          }
          const encoded = encodeSyncWireMessage(JSON.stringify(data));
          socket.send(encoded);
        },
      });

      this.msg2call = m2c;
      this.remoteQueueList = m2c.createQueueRemote<RemoteListQueueApi>('list');

      socket.onopen = () => {
        this.callbacks.onStatusChange({
          state: 'syncing',
          message: `Đã kết nối WebSocket — đang đối chiếu danh sách với ${keyInfo.serverName}...`,
          serverName: keyInfo.serverName,
          serverId: keyInfo.serverId,
        });
      };

      socket.onmessage = (event) => {
        const raw = event.data;
        if (raw === 'ping' || typeof raw !== 'string') return;
        try {
          const decoded = decodeSyncWireMessage(raw);
          const payload = JSON.parse(decoded) as Record<string, unknown>;
          m2c.message(payload);
        } catch {
          socket.close(LX_SYNC_CLOSE_CODE.failed, 'parse error');
        }
      };

      socket.onerror = () => {
        const err = new Error('Lỗi kết nối WebSocket tới LX Music PC');
        this.callbacks.onStatusChange({ state: 'error', message: err.message });
        finishReject(err);
      };

      socket.onclose = (event) => {
        const wasConnected = this.connected;
        this.connected = false;
        this.listReady = false;
        this.remoteQueueList = null;
        if (this.msg2call === m2c) {
          m2c.destroy();
          this.msg2call = null;
        }
        if (this.socket === socket) {
          this.socket = null;
        }
        const reason =
          event.code === LX_SYNC_CLOSE_CODE.normal
            ? 'Đã ngắt kết nối đồng bộ'
            : `Mất kết nối đồng bộ (mã ${event.code ?? 'unknown'})`;
        this.callbacks.onStatusChange({
          state: event.code === LX_SYNC_CLOSE_CODE.normal ? 'disconnected' : 'error',
          message: reason,
        });
        if (!wasConnected) {
          finishReject(new Error(reason));
        }
      };
    });
  }

  private async httpGet(
    url: string,
    headers: Record<string, string> = {}
  ): Promise<{ statusCode: number; bodyText: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    try {
      const resp = await this.transport({
        url,
        method: 'GET',
        headers,
        timeoutMs: this.requestTimeoutMs,
        signal: controller.signal,
      });
      return { statusCode: resp.statusCode, bodyText: resp.bodyText };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createLxSyncClient(
  callbacks: SyncClientCallbacks,
  options?: LxSyncClientOptions
): LxSyncClient {
  return new LxSyncClient(callbacks, options);
}
