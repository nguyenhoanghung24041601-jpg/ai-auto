export type MusicPlatform = 'kw' | 'kg' | 'tx' | 'wy' | 'mg' | 'qs' | 'local';

export type AudioQuality =
  | 'auto'
  | '128k'
  | '192k'
  | '320k'
  | 'flac'
  | 'flac24bit'
  | 'hires'
  | 'atmos'
  | 'atmos_plus'
  | 'master'
  | 'spatial';

export type LxSourceAction = 'musicUrl' | 'lyric' | 'pic';

export type ActiveV1SourceAction = 'musicUrl' | 'pic';

export interface CustomSourceMetadata {
  name: string;
  description: string;
  version: string;
  author: string;
  homepage: string;
}

export interface LxEventNames {
  readonly request: 'request';
  readonly inited: 'inited';
  readonly updateAlert: 'updateAlert';
}

export interface LxRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  form?: Record<string, unknown>;
  formData?: Record<string, unknown>;
  timeout?: number;
}

export interface LxRequestResponse {
  statusCode: number;
  statusMessage?: string;
  headers: Record<string, string>;
  body: unknown;
  raw: string;
}

export type LxRequestCallback = (
  err: Error | null,
  resp?: LxRequestResponse,
  body?: unknown
) => void;

export interface LxSourceDeclaration {
  name?: string;
  type: 'music';
  actions?: LxSourceAction[];
  qualitys: AudioQuality[];
}

export interface LxInitedPayload {
  openDevTools?: boolean;
  openDevMode?: boolean;
  status: boolean;
  sources?: Record<string, LxSourceDeclaration>;
}

export interface LxUpdateAlertPayload {
  log?: string;
  updateUrl?: string;
}

export interface LxMusicInfoPayload {
  id?: string | number;
  songmid?: string | number;
  hash?: string;
  name?: string;
  singer?: string;
  albumName?: string;
  source?: string;
  interval?: string;
  img?: string;
  albumId?: string;
  albumAudioId?: string;
  strMediaMid?: string;
  albumMid?: string;
  copyrightId?: string;
  types?: unknown[];
  _types?: object;
  typeUrl?: object;
  meta?: Record<string, unknown>;
}

export interface LxRequestEventPayload {
  source: string;
  action: LxSourceAction;
  info: {
    type?: AudioQuality;
    musicInfo: LxMusicInfoPayload;
  };
}

export type LxRequestHandler = (
  payload: LxRequestEventPayload
) => Promise<unknown> | unknown;

export interface LxUtils {
  buffer: {
    from(input: string | ArrayLike<number> | ArrayBuffer, encoding?: string): Uint8Array;
    bufToString(buf: Uint8Array | ArrayBuffer, format?: string): string;
  };
  crypto: {
    md5(input: string): string;
    randomBytes(size: number): Uint8Array;
    aesEncrypt(
      buffer: Uint8Array | string,
      mode: string,
      key: Uint8Array | string,
      iv: Uint8Array | string
    ): Uint8Array;
    rsaEncrypt(buffer: Uint8Array | string, key: string): Uint8Array;
  };
  zlib: {
    inflate(data: Uint8Array): Promise<Uint8Array>;
    deflate(data: Uint8Array): Promise<Uint8Array>;
  };
}

export interface LxApi {
  readonly EVENT_NAMES: LxEventNames;
  readonly env: 'mobile' | 'desktop';
  readonly version: string;
  readonly currentScriptInfo: CustomSourceMetadata;
  readonly currentScript: CustomSourceMetadata;
  readonly utils: LxUtils;
  request(
    url: string,
    optionsOrCallback: LxRequestOptions | LxRequestCallback,
    maybeCallback?: LxRequestCallback
  ): () => void;
  on(eventName: string, handler: LxRequestHandler): void;
  send(eventName: string, data: unknown): Promise<void>;
}

export interface HttpTransportRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  signal: AbortSignal;
}

export interface HttpTransportResponse {
  statusCode: number;
  headers: Record<string, string>;
  bodyText: string;
}

export type HttpTransport = (
  req: HttpTransportRequest
) => Promise<HttpTransportResponse>;

export interface NormalizedSourceCapability {
  id: string;
  name: string;
  type: 'music';
  declaredActions: LxSourceAction[];
  activeActions: ActiveV1SourceAction[];
  qualitys: AudioQuality[];
}

export interface CustomSourceRuntimeOptions {
  timeoutMs?: number;
  transport?: HttpTransport;
  onUpdateAlert?: (payload: LxUpdateAlertPayload) => void;
  onLog?: (level: 'log' | 'warn' | 'error', args: unknown[]) => void;
}

export interface CustomSourceHandle {
  readonly metadata: CustomSourceMetadata;
  readonly sources: Record<string, NormalizedSourceCapability>;
  readonly updateAlerts: readonly LxUpdateAlertPayload[];
  requestMusicUrl(params: {
    source: string;
    musicInfo: LxMusicInfoPayload;
    quality: AudioQuality;
    timeoutMs?: number;
  }): Promise<string>;
  requestPicUrl(params: {
    source: string;
    musicInfo: LxMusicInfoPayload;
  }): Promise<string | null>;
  dispose(): void;
}

export type CustomSourceErrorCode =
  | 'INVALID_SCRIPT'
  | 'INVALID_COMPRESSED_SCRIPT'
  | 'RUNTIME_EVAL_ERROR'
  | 'INIT_TIMEOUT'
  | 'INIT_FAILED'
  | 'UNSUPPORTED_SOURCE'
  | 'NO_REQUEST_HANDLER'
  | 'INVALID_AUDIO_URL'
  | 'DISPOSED';

export class CustomSourceError extends Error {
  readonly code: CustomSourceErrorCode;

  constructor(code: CustomSourceErrorCode, message: string) {
    super(message);
    this.name = 'CustomSourceError';
    this.code = code;
  }
}
