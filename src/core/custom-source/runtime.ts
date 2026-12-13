import CryptoJS from 'crypto-js';
import forge from 'node-forge';
import { deflate, inflate } from 'pako';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  bytesToUtf8,
  decodeCustomSourceScript,
  hexToBytes,
  parseScriptMetadata,
  utf8ToBytes,
} from './codec';
import {
  ActiveV1SourceAction,
  AudioQuality,
  CustomSourceError,
  CustomSourceHandle,
  CustomSourceMetadata,
  CustomSourceRuntimeOptions,
  HttpTransport,
  LxApi,
  LxEventNames,
  LxInitedPayload,
  LxRequestCallback,
  LxRequestHandler,
  LxRequestOptions,
  LxRequestResponse,
  LxSourceAction,
  LxUpdateAlertPayload,
  LxUtils,
  NormalizedSourceCapability,
} from './types';

export const LX_EVENT_NAMES: LxEventNames = Object.freeze({
  request: 'request',
  inited: 'inited',
  updateAlert: 'updateAlert',
});

export function isValidAudioUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

const HERMES_BYTECODE_MARKER = '[bytecode]';
const HERMES_SAFE_FUNCTION_SOURCE = "function(){return'x';}";

let hermesToStringPatched = false;

export function createHermesSafeFunctionToString(
  originalToString: (this: (...args: unknown[]) => unknown) => string
): (this: (...args: unknown[]) => unknown) => string {
  return function hermesSafeFunctionToString(
    this: (...args: unknown[]) => unknown
  ): string {
    const result = originalToString.call(this);
    if (typeof result === 'string' && result.includes(HERMES_BYTECODE_MARKER)) {
      return HERMES_SAFE_FUNCTION_SOURCE;
    }
    return result;
  };
}

export function ensureHermesFunctionToStringCompat(): void {
  if (hermesToStringPatched) return;
  hermesToStringPatched = true;
  const probe = function () {
    return 'ok';
  }.toString();
  if (!probe.includes(HERMES_BYTECODE_MARKER)) {
    return;
  }
  const originalToString = Function.prototype.toString;
  Function.prototype.toString = createHermesSafeFunctionToString(originalToString);
}

function toUint8Array(input: Uint8Array | ArrayBuffer): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

function bytesToWordArray(bytes: Uint8Array): CryptoJS.lib.WordArray {
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    words[i >>> 2] = (words[i >>> 2] ?? 0) | (bytes[i] << (24 - (i % 4) * 8));
  }
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}

function wordArrayToBytes(wordArray: CryptoJS.lib.WordArray): Uint8Array {
  const { words, sigBytes } = wordArray;
  const out = new Uint8Array(sigBytes);
  for (let i = 0; i < sigBytes; i += 1) {
    out[i] = (words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
  }
  return out;
}

export class LxBuffer extends Uint8Array {
  override toString(encoding?: string): string {
    const enc = (encoding ?? 'utf-8').toLowerCase();
    if (enc === 'base64') return bytesToBase64(this);
    if (enc === 'hex') return bytesToHex(this);
    if (enc === 'latin1' || enc === 'binary' || enc === 'ascii') {
      let out = '';
      for (let i = 0; i < this.length; i += 1) {
        out += String.fromCharCode(this[i]);
      }
      return out;
    }
    return bytesToUtf8(this);
  }

  toJSON(): { type: 'Buffer'; data: number[] } {
    return { type: 'Buffer', data: Array.from(this) };
  }
}

function wrapBuffer(bytes: ArrayLike<number>): LxBuffer {
  const out = new LxBuffer(bytes.length);
  out.set(bytes as ArrayLike<number>);
  return out;
}

export function createLxUtils(): LxUtils {
  return {
    buffer: {
      from(input: string | ArrayLike<number> | ArrayBuffer, encoding = 'utf-8'): Uint8Array {
        if (typeof input !== 'string') {
          return wrapBuffer(
            input instanceof ArrayBuffer ? new Uint8Array(input) : (input as ArrayLike<number>)
          );
        }
        const enc = encoding.toLowerCase();
        if (enc === 'base64') return wrapBuffer(base64ToBytes(input));
        if (enc === 'hex') return wrapBuffer(hexToBytes(input));
        if (enc === 'latin1' || enc === 'binary' || enc === 'ascii') {
          const out = new LxBuffer(input.length);
          for (let i = 0; i < input.length; i += 1) {
            out[i] = input.charCodeAt(i) & 0xff;
          }
          return out;
        }
        return wrapBuffer(utf8ToBytes(input));
      },
      bufToString(buf: Uint8Array | ArrayBuffer, format = 'utf-8'): string {
        const bytes = toUint8Array(buf);
        const fmt = format.toLowerCase();
        if (fmt === 'base64') return bytesToBase64(bytes);
        if (fmt === 'hex') return bytesToHex(bytes);
        if (fmt === 'latin1' || fmt === 'binary') {
          let out = '';
          for (let i = 0; i < bytes.length; i += 1) {
            out += String.fromCharCode(bytes[i]);
          }
          return out;
        }
        return bytesToUtf8(bytes);
      },
    },
    crypto: {
      md5(input: string): string {
        return CryptoJS.MD5(input).toString(CryptoJS.enc.Hex);
      },
      randomBytes(size: number): Uint8Array {
        const len = Math.max(0, Math.floor(size));
        const out = new LxBuffer(len);
        if (typeof globalThis.crypto?.getRandomValues === 'function') {
          globalThis.crypto.getRandomValues(out);
          return out;
        }
        for (let i = 0; i < len; i += 1) {
          out[i] = Math.floor(Math.random() * 256);
        }
        return out;
      },
      aesEncrypt(
        buffer: Uint8Array | string,
        mode: string,
        key: Uint8Array | string,
        iv: Uint8Array | string
      ): Uint8Array {
        const dataWords =
          typeof buffer === 'string'
            ? CryptoJS.enc.Utf8.parse(buffer)
            : bytesToWordArray(buffer);
        const keyWords =
          typeof key === 'string'
            ? CryptoJS.enc.Utf8.parse(key)
            : bytesToWordArray(key);
        const ivWords =
          typeof iv === 'string' ? CryptoJS.enc.Utf8.parse(iv) : bytesToWordArray(iv);
        const modeImpl =
          mode.toLowerCase().includes('ecb') ? CryptoJS.mode.ECB : CryptoJS.mode.CBC;
        const encrypted = CryptoJS.AES.encrypt(dataWords, keyWords, {
          iv: ivWords,
          mode: modeImpl,
          padding: CryptoJS.pad.Pkcs7,
        });
        return wrapBuffer(wordArrayToBytes(encrypted.ciphertext));
      },
      rsaEncrypt(buffer: Uint8Array | string, key: string): Uint8Array {
        const data = typeof buffer === 'string' ? utf8ToBytes(buffer) : buffer;
        const pem = key.includes('BEGIN')
          ? key
          : `-----BEGIN PUBLIC KEY-----\n${key}\n-----END PUBLIC KEY-----`;
        const publicKey = forge.pki.publicKeyFromPem(pem) as forge.pki.rsa.PublicKey;
        let binary = '';
        for (let i = 0; i < data.length; i += 1) {
          binary += String.fromCharCode(data[i]);
        }
        const encrypted = publicKey.encrypt(binary, 'RAW');
        const out = new LxBuffer(encrypted.length);
        for (let i = 0; i < encrypted.length; i += 1) {
          out[i] = encrypted.charCodeAt(i) & 0xff;
        }
        return out;
      },
    },
    zlib: {
      async inflate(data: Uint8Array): Promise<Uint8Array> {
        return wrapBuffer(inflate(data));
      },
      async deflate(data: Uint8Array): Promise<Uint8Array> {
        return wrapBuffer(deflate(data));
      },
    },
  };
}

const defaultFetchTransport: HttpTransport = async (req) => {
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
  return {
    statusCode: response.status,
    headers,
    bodyText,
  };
};

function parseResponseBody(bodyText: string): unknown {
  const trimmed = bodyText.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return bodyText;
    }
  }
  return bodyText;
}

function serializeRequestBody(
  opts: LxRequestOptions,
  headers: Record<string, string>
): string | undefined {
  if (typeof opts.body === 'string') return opts.body;
  if (opts.body !== undefined && opts.body !== null) {
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = 'application/json';
    }
    return JSON.stringify(opts.body);
  }
  const formObj = opts.form ?? opts.formData;
  if (formObj && typeof formObj === 'object') {
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(formObj)) {
      params.append(k, String(v ?? ''));
    }
    return params.toString();
  }
  return undefined;
}

function normalizeSources(
  rawSources: LxInitedPayload['sources']
): Record<string, NormalizedSourceCapability> {
  const normalized: Record<string, NormalizedSourceCapability> = {};
  if (!rawSources || typeof rawSources !== 'object') {
    return normalized;
  }
  for (const [id, decl] of Object.entries(rawSources)) {
    if (!decl || typeof decl !== 'object') continue;
    const declaredActions: LxSourceAction[] = Array.isArray(decl.actions)
      ? decl.actions
      : ['musicUrl'];
    const activeActions: ActiveV1SourceAction[] = declaredActions.filter(
      (action): action is ActiveV1SourceAction => action === 'musicUrl' || action === 'pic'
    );
    const qualitys: AudioQuality[] = Array.isArray(decl.qualitys)
      ? decl.qualitys
      : ['128k', '320k'];
    normalized[id] = {
      id,
      name: decl.name ?? id,
      type: 'music',
      declaredActions,
      activeActions: activeActions.length > 0 ? activeActions : ['musicUrl'],
      qualitys,
    };
  }
  return normalized;
}

export async function createCustomSourceRuntime(
  rawScript: string,
  options: CustomSourceRuntimeOptions = {}
): Promise<CustomSourceHandle> {
  ensureHermesFunctionToStringCompat();
  const script = decodeCustomSourceScript(rawScript);
  const metadata: CustomSourceMetadata = parseScriptMetadata(script);
  const transport = options.transport ?? defaultFetchTransport;
  const initTimeoutMs = options.timeoutMs ?? 10000;
  const updateAlerts: LxUpdateAlertPayload[] = [];
  const utils = createLxUtils();

  let disposed = false;
  let requestHandler: LxRequestHandler | null = null;
  let initResolved = false;
  let resolveInit!: (payload: LxInitedPayload) => void;
  let rejectInit!: (err: Error) => void;

  const initPromise = new Promise<LxInitedPayload>((resolve, reject) => {
    resolveInit = resolve;
    rejectInit = reject;
  });

  const activeAbortControllers = new Set<AbortController>();
  const activeTimers = new Set<ReturnType<typeof setTimeout>>();

  const lxRequest = (
    url: string,
    optionsOrCallback: LxRequestOptions | LxRequestCallback,
    maybeCallback?: LxRequestCallback
  ): (() => void) => {
    const opts: LxRequestOptions =
      typeof optionsOrCallback === 'function' ? {} : (optionsOrCallback ?? {});
    const callback: LxRequestCallback | undefined =
      typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback;

    if (disposed) {
      callback?.(new CustomSourceError('DISPOSED', 'Custom source runtime disposed'));
      return () => undefined;
    }

    const controller = new AbortController();
    activeAbortControllers.add(controller);

    const timeoutMs =
      typeof opts.timeout === 'number' && opts.timeout > 0 ? opts.timeout : 15000;
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    const method = (opts.method ?? 'GET').toUpperCase();
    const serializedBody = serializeRequestBody(opts, headers);

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        controller.abort();
      }
    }, timeoutMs);
    activeTimers.add(timer);

    void transport({
      url,
      method,
      headers,
      body: serializedBody,
      timeoutMs,
      signal: controller.signal,
    })
      .then((res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        activeTimers.delete(timer);
        activeAbortControllers.delete(controller);
        const parsedBody = parseResponseBody(res.bodyText);
        const lxResp: LxRequestResponse = {
          statusCode: res.statusCode,
          headers: res.headers,
          body: parsedBody,
          raw: res.bodyText,
        };
        callback?.(null, lxResp, parsedBody);
      })
      .catch((err: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        activeTimers.delete(timer);
        activeAbortControllers.delete(controller);
        const error = err instanceof Error ? err : new Error(String(err));
        callback?.(error);
      });

    return () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        activeTimers.delete(timer);
        activeAbortControllers.delete(controller);
        controller.abort();
      }
    };
  };

  const lxApi: LxApi = {
    EVENT_NAMES: LX_EVENT_NAMES,
    env: 'mobile',
    version: '2.0.0',
    currentScriptInfo: metadata,
    currentScript: metadata,
    utils,
    request: lxRequest,
    on(eventName: string, handler: LxRequestHandler): void {
      if (eventName === LX_EVENT_NAMES.request && typeof handler === 'function') {
        requestHandler = handler;
      }
    },
    async send(eventName: string, data: unknown): Promise<void> {
      if (disposed) return;
      if (eventName === LX_EVENT_NAMES.inited) {
        const payload = (data ?? {}) as LxInitedPayload;
        if (!initResolved) {
          initResolved = true;
          if (payload.status === false) {
            rejectInit(
              new CustomSourceError(
                'INIT_FAILED',
                `Custom source "${metadata.name}" reported status=false`
              )
            );
          } else {
            resolveInit(payload);
          }
        }
        return;
      }
      if (eventName === LX_EVENT_NAMES.updateAlert && data && typeof data === 'object') {
        const alertPayload = data as LxUpdateAlertPayload;
        updateAlerts.push(alertPayload);
        options.onUpdateAlert?.(alertPayload);
      }
    },
  };

  const sandboxGlobal: Record<string, unknown> = {
    lx: lxApi,
    console: {
      log: (...args: unknown[]) => options.onLog?.('log', args),
      info: (...args: unknown[]) => options.onLog?.('log', args),
      debug: (...args: unknown[]) => options.onLog?.('log', args),
      warn: (...args: unknown[]) => options.onLog?.('warn', args),
      error: (...args: unknown[]) => options.onLog?.('error', args),
    },
    btoa: (str: string) => bytesToBase64(utf8ToBytes(str)),
    atob: (b64: string) => bytesToUtf8(base64ToBytes(b64)),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    URL,
    URLSearchParams,
    Promise,
  };
  sandboxGlobal.globalThis = sandboxGlobal;
  sandboxGlobal.window = sandboxGlobal;
  sandboxGlobal.self = sandboxGlobal;

  const initTimer = setTimeout(() => {
    if (!initResolved) {
      initResolved = true;
      rejectInit(
        new CustomSourceError(
          'INIT_TIMEOUT',
          `Custom source "${metadata.name}" did not emit EVENT_NAMES.inited within ${initTimeoutMs}ms`
        )
      );
    }
  }, initTimeoutMs);
  activeTimers.add(initTimer);

  try {
    const fn = new Function(
      'globalThis',
      'window',
      'self',
      'lx',
      'console',
      'btoa',
      'atob',
      'setTimeout',
      'clearTimeout',
      `"use strict";\n${script}`
    );
    fn(
      sandboxGlobal,
      sandboxGlobal,
      sandboxGlobal,
      lxApi,
      sandboxGlobal.console,
      sandboxGlobal.btoa,
      sandboxGlobal.atob,
      setTimeout,
      clearTimeout
    );
  } catch (err) {
    clearTimeout(initTimer);
    activeTimers.delete(initTimer);
    const message = err instanceof Error ? err.message : String(err);
    throw new CustomSourceError(
      'RUNTIME_EVAL_ERROR',
      `Failed to evaluate custom source "${metadata.name}": ${message}`
    );
  }

  let initedPayload: LxInitedPayload;
  try {
    initedPayload = await initPromise;
  } finally {
    clearTimeout(initTimer);
    activeTimers.delete(initTimer);
  }

  const sources = normalizeSources(initedPayload.sources);

  return {
    metadata,
    sources,
    updateAlerts,
    async requestMusicUrl({ source, musicInfo, quality }): Promise<string> {
      if (disposed) {
        throw new CustomSourceError('DISPOSED', 'Custom source runtime disposed');
      }
      if (!requestHandler) {
        throw new CustomSourceError(
          'NO_REQUEST_HANDLER',
          'Custom source did not register EVENT_NAMES.request handler'
        );
      }
      if (!sources[source]) {
        throw new CustomSourceError(
          'UNSUPPORTED_SOURCE',
          `Source "${source}" is not declared by "${metadata.name}"`
        );
      }
      const result = await requestHandler({
        source,
        action: 'musicUrl',
        info: {
          type: quality,
          musicInfo,
        },
      });

      const candidate =
        typeof result === 'string'
          ? result
          : result && typeof result === 'object' && 'url' in result
            ? (result as { url?: unknown }).url
            : result;

      if (!isValidAudioUrl(candidate)) {
        throw new CustomSourceError(
          'INVALID_AUDIO_URL',
          `Invalid audio URL returned for source "${source}"`
        );
      }
      return candidate.trim();
    },
    async requestPicUrl({ source, musicInfo }): Promise<string | null> {
      if (disposed || !requestHandler || !sources[source]) {
        return null;
      }
      if (!sources[source].activeActions.includes('pic')) {
        return null;
      }
      const result = await requestHandler({
        source,
        action: 'pic',
        info: { musicInfo },
      });
      return isValidAudioUrl(result) ? result.trim() : null;
    },
    dispose(): void {
      disposed = true;
      for (const controller of activeAbortControllers) {
        controller.abort();
      }
      activeAbortControllers.clear();
      for (const timer of activeTimers) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    },
  };
}
