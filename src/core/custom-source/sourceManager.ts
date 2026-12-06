import { decodeCustomSourceScript, parseScriptMetadata } from './codec';
import { createCustomSourceRuntime, isValidAudioUrl } from './runtime';
import {
  AudioQuality,
  CustomSourceError,
  CustomSourceHandle,
  CustomSourceMetadata,
  HttpTransport,
  LxMusicInfoPayload,
  LxUpdateAlertPayload,
} from './types';

export type CustomSourceInitStatus = 'idle' | 'initializing' | 'ready' | 'failed';

export interface ManagedSourceSummary {
  readonly id: string;
  readonly metadata: CustomSourceMetadata;
  readonly enabled: boolean;
  readonly isDefault: boolean;
  readonly initStatus: CustomSourceInitStatus;
  readonly initError: string | null;
  readonly supportedPlatforms: readonly string[];
  readonly supportedQualities: Readonly<Record<string, readonly AudioQuality[]>>;
  readonly originUrl?: string;
}

export interface AddSourceOptions {
  readonly id?: string;
  readonly enabled?: boolean;
  readonly setAsDefault?: boolean;
  readonly originUrl?: string;
}

export interface ResolvedMusicUrl {
  readonly url: string;
  readonly quality: AudioQuality;
  readonly sourceId: string;
  readonly sourceName: string;
}

export interface CustomSourceManagerOptions {
  readonly defaultQuality?: AudioQuality;
  readonly initTimeoutMs?: number;
  readonly urlCacheTtlMs?: number;
  readonly transport?: HttpTransport;
  readonly onUpdateAlert?: (sourceId: string, payload: LxUpdateAlertPayload) => void;
}

export const QUALITY_PRIORITY: readonly AudioQuality[] = [
  'master',
  'atmos_plus',
  'atmos',
  'spatial',
  'hires',
  'flac24bit',
  'flac',
  '320k',
  '192k',
  '128k',
];

export const AUTO_QUALITY_PRIORITY: readonly AudioQuality[] = [
  '320k',
  '128k',
  '192k',
  'flac',
  'flac24bit',
  'hires',
  'spatial',
  'atmos',
  'atmos_plus',
  'master',
];

export function isSourceTransportFailure(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    message.includes('获取服务器令牌失败') ||
    message.includes('请检查网络') ||
    message.includes('无法连接') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('abort') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('econn') ||
    lower.includes('enotfound') ||
    lower.includes('http 5') ||
    message.includes('状态5')
  );
}

export function buildQualityFallbackChain(
  preferred: AudioQuality,
  supported: readonly AudioQuality[]
): AudioQuality[] {
  const concreteSupported = supported.filter((q) => q !== 'auto');
  if (concreteSupported.length === 0) {
    return preferred === 'auto' ? ['320k', '128k'] : [preferred];
  }
  const supportedSet = new Set<AudioQuality>(concreteSupported);
  const ordered: AudioQuality[] = [];

  if (preferred === 'auto') {
    for (const q of AUTO_QUALITY_PRIORITY) {
      if (supportedSet.has(q) && !ordered.includes(q)) {
        ordered.push(q);
      }
    }
    for (const q of concreteSupported) {
      if (!ordered.includes(q)) {
        ordered.push(q);
      }
    }
    return ordered;
  }

  const startIdx = QUALITY_PRIORITY.indexOf(preferred);

  if (supportedSet.has(preferred)) {
    ordered.push(preferred);
  }

  const downSlice =
    startIdx >= 0 ? QUALITY_PRIORITY.slice(startIdx + 1) : QUALITY_PRIORITY;
  for (const q of downSlice) {
    if (supportedSet.has(q) && !ordered.includes(q)) {
      ordered.push(q);
    }
  }

  const upSlice = startIdx > 0 ? [...QUALITY_PRIORITY.slice(0, startIdx)].reverse() : [];
  for (const q of upSlice) {
    if (supportedSet.has(q) && !ordered.includes(q)) {
      ordered.push(q);
    }
  }

  for (const q of concreteSupported) {
    if (!ordered.includes(q)) {
      ordered.push(q);
    }
  }

  return ordered;
}

interface InternalSourceRecord {
  id: string;
  rawScript: string;
  metadata: CustomSourceMetadata;
  enabled: boolean;
  initStatus: CustomSourceInitStatus;
  initError: string | null;
  handle: CustomSourceHandle | null;
  originUrl?: string;
}

const defaultManagerTransport: HttpTransport = async (req) => {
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

const DEFAULT_URL_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_URL_CACHE_ENTRIES = 200;
const SOURCE_FAILURE_COOLDOWN_MS = 2 * 60 * 1000;

interface CachedResolvedUrl {
  readonly resolved: ResolvedMusicUrl;
  readonly expiresAt: number;
}

function buildTrackCachePrefix(
  platform: string,
  musicInfo: LxMusicInfoPayload
): string {
  const trackKey = String(
    musicInfo.songmid ?? musicInfo.hash ?? musicInfo.id ?? musicInfo.name ?? ''
  ).trim();
  return `${platform}::${trackKey}`;
}

export class CustomSourceManager {
  private readonly records = new Map<string, InternalSourceRecord>();
  private readonly urlCache = new Map<string, CachedResolvedUrl>();
  private readonly inFlightResolves = new Map<string, Promise<ResolvedMusicUrl>>();
  private readonly sourceCooldownUntil = new Map<string, number>();
  private defaultSourceId: string | null = null;
  private preferredQuality: AudioQuality;
  private readonly initTimeoutMs: number;
  private readonly urlCacheTtlMs: number;
  private readonly transport: HttpTransport;
  private readonly onUpdateAlert?: (
    sourceId: string,
    payload: LxUpdateAlertPayload
  ) => void;
  private idCounter = 0;

  constructor(options: CustomSourceManagerOptions = {}) {
    this.preferredQuality = options.defaultQuality ?? 'auto';
    this.initTimeoutMs = options.initTimeoutMs ?? 10000;
    this.urlCacheTtlMs = options.urlCacheTtlMs ?? DEFAULT_URL_CACHE_TTL_MS;
    this.transport = options.transport ?? defaultManagerTransport;
    this.onUpdateAlert = options.onUpdateAlert;
  }

  getPreferredQuality(): AudioQuality {
    return this.preferredQuality;
  }

  setPreferredQuality(quality: AudioQuality): void {
    this.preferredQuality = quality;
  }

  getDefaultSourceId(): string | null {
    return this.defaultSourceId;
  }

  async addFromScript(
    rawScript: string,
    options: AddSourceOptions = {}
  ): Promise<ManagedSourceSummary> {
    const explicitId = options.id?.trim();
    const id = explicitId || this.allocateUniqueSourceId();
    if (explicitId) {
      this.syncIdCounterFromExistingId(explicitId);
    }
    const enabled = options.enabled ?? true;

    let metadata: CustomSourceMetadata;
    try {
      const decoded = decodeCustomSourceScript(rawScript);
      metadata = parseScriptMetadata(decoded);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const failedRecord: InternalSourceRecord = {
        id,
        rawScript,
        metadata: {
          name: id,
          description: '',
          version: '0.0.0',
          author: '',
          homepage: '',
        },
        enabled,
        initStatus: 'failed',
        initError: msg,
        handle: null,
        originUrl: options.originUrl,
      };
      this.disposeRecordHandle(this.records.get(id));
      this.records.set(id, failedRecord);
      return this.toSummary(failedRecord);
    }

    this.disposeRecordHandle(this.records.get(id));

    const record: InternalSourceRecord = {
      id,
      rawScript,
      metadata,
      enabled,
      initStatus: enabled ? 'initializing' : 'idle',
      initError: null,
      handle: null,
      originUrl: options.originUrl,
    };
    this.records.set(id, record);

    if (enabled) {
      await this.initializeRecord(record);
    }

    this.clearUrlCache();

    if (options.setAsDefault || this.defaultSourceId === null) {
      if (record.enabled && record.initStatus === 'ready') {
        this.defaultSourceId = record.id;
      } else if (options.setAsDefault) {
        this.defaultSourceId = record.id;
      }
    }

    return this.toSummary(record);
  }

  async addFromUrl(
    url: string,
    options: AddSourceOptions = {}
  ): Promise<ManagedSourceSummary> {
    if (!isValidAudioUrl(url)) {
      throw new CustomSourceError(
        'INVALID_SCRIPT',
        `Invalid custom source script URL: "${url}"`
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.initTimeoutMs);
    let response;
    try {
      response = await this.transport({
        url,
        method: 'GET',
        headers: { 'User-Agent': 'lx-music-ios' },
        timeoutMs: this.initTimeoutMs,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new CustomSourceError(
        'INVALID_SCRIPT',
        `Failed to download custom source script (HTTP ${response.statusCode})`
      );
    }

    return this.addFromScript(response.bodyText, {
      ...options,
      originUrl: url,
    });
  }

  async setSourceEnabled(id: string, enabled: boolean): Promise<ManagedSourceSummary> {
    const record = this.records.get(id);
    if (!record) {
      throw new CustomSourceError(
        'UNSUPPORTED_SOURCE',
        `Custom source "${id}" not found`
      );
    }

    record.enabled = enabled;
    this.sourceCooldownUntil.delete(id);
    this.clearUrlCache();
    if (!enabled) {
      this.disposeRecordHandle(record);
      record.initStatus = 'idle';
      record.initError = null;
      if (this.defaultSourceId === id) {
        this.defaultSourceId = this.findNextReadySourceId(id);
      }
      return this.toSummary(record);
    }

    await this.initializeRecord(record);
    if (this.defaultSourceId === null && record.initStatus === 'ready') {
      this.defaultSourceId = id;
    }
    return this.toSummary(record);
  }

  setDefaultSource(id: string): ManagedSourceSummary {
    const record = this.records.get(id);
    if (!record) {
      throw new CustomSourceError(
        'UNSUPPORTED_SOURCE',
        `Custom source "${id}" not found`
      );
    }
    this.defaultSourceId = id;
    this.sourceCooldownUntil.delete(id);
    this.clearUrlCache();
    return this.toSummary(record);
  }

  removeSource(id: string): boolean {
    const record = this.records.get(id);
    if (!record) return false;
    this.disposeRecordHandle(record);
    this.records.delete(id);
    this.sourceCooldownUntil.delete(id);
    this.clearUrlCache();
    if (this.defaultSourceId === id) {
      this.defaultSourceId = this.findNextReadySourceId(id);
    }
    return true;
  }

  listSources(): ManagedSourceSummary[] {
    return Array.from(this.records.values()).map((r) => this.toSummary(r));
  }

  exportPersistedRecords(): Array<{
    id: string;
    rawScript: string;
    enabled: boolean;
    originUrl?: string;
  }> {
    return Array.from(this.records.values()).map((r) => ({
      id: r.id,
      rawScript: r.rawScript,
      enabled: r.enabled,
      ...(r.originUrl ? { originUrl: r.originUrl } : {}),
    }));
  }

  getSource(id: string): ManagedSourceSummary | null {
    const record = this.records.get(id);
    return record ? this.toSummary(record) : null;
  }

  clearUrlCache(): void {
    this.urlCache.clear();
  }

  invalidateCachedUrl(platform: string, musicInfo: LxMusicInfoPayload): void {
    const prefix = `${buildTrackCachePrefix(platform, musicInfo)}::`;
    for (const key of this.urlCache.keys()) {
      if (key.startsWith(prefix)) {
        this.urlCache.delete(key);
      }
    }
  }

  async resolveMusicUrl(params: {
    platform: string;
    musicInfo: LxMusicInfoPayload;
    preferredQuality?: AudioQuality;
    bypassCache?: boolean;
  }): Promise<ResolvedMusicUrl> {
    const preferred = params.preferredQuality ?? this.preferredQuality;
    const trackPrefix = buildTrackCachePrefix(params.platform, params.musicInfo);
    const cacheKey = `${trackPrefix}::${preferred}`;

    if (!params.bypassCache && this.urlCacheTtlMs > 0) {
      const cached = this.urlCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.resolved;
      }
      if (cached) {
        this.urlCache.delete(cacheKey);
      }

      const existing = this.inFlightResolves.get(cacheKey);
      if (existing) {
        return existing;
      }
    }

    const resolvePromise = this.resolveMusicUrlUncached(
      params.platform,
      params.musicInfo,
      preferred
    ).then((resolved) => {
      if (this.urlCacheTtlMs > 0) {
        if (this.urlCache.size >= MAX_URL_CACHE_ENTRIES) {
          const oldestKey = this.urlCache.keys().next().value;
          if (oldestKey) {
            this.urlCache.delete(oldestKey);
          }
        }
        this.urlCache.set(cacheKey, {
          resolved,
          expiresAt: Date.now() + this.urlCacheTtlMs,
        });
      }
      return resolved;
    });

    this.inFlightResolves.set(cacheKey, resolvePromise);
    try {
      return await resolvePromise;
    } finally {
      if (this.inFlightResolves.get(cacheKey) === resolvePromise) {
        this.inFlightResolves.delete(cacheKey);
      }
    }
  }

  private async resolveMusicUrlUncached(
    platform: string,
    musicInfo: LxMusicInfoPayload,
    preferred: AudioQuality
  ): Promise<ResolvedMusicUrl> {
    const candidates = this.getOrderedCandidateRecords(platform);

    if (candidates.length === 0) {
      throw new CustomSourceError(
        'UNSUPPORTED_SOURCE',
        `No enabled ready custom source supports platform "${platform}"`
      );
    }

    const errors: string[] = [];

    for (const record of candidates) {
      const handle = record.handle;
      if (!handle) continue;
      const capability = handle.sources[platform];
      if (!capability) continue;

      const qualityChain = buildQualityFallbackChain(preferred, capability.qualitys);
      for (const quality of qualityChain) {
        try {
          const url = await handle.requestMusicUrl({
            source: platform,
            musicInfo,
            quality,
          });
          this.sourceCooldownUntil.delete(record.id);
          return {
            url,
            quality,
            sourceId: record.id,
            sourceName: record.metadata.name,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${record.id}[${quality}]: ${msg}`);
          // Do not hammer the same unreachable/token-failed source across 3-8 qualities;
          // temporarily demote it so subsequent tracks immediately try healthy backup sources.
          if (isSourceTransportFailure(msg)) {
            this.sourceCooldownUntil.set(
              record.id,
              Date.now() + SOURCE_FAILURE_COOLDOWN_MS
            );
            break;
          }
        }
      }
    }

    throw new CustomSourceError(
      'INVALID_AUDIO_URL',
      `Failed to resolve audio URL for "${platform}": ${errors.join('; ')}`
    );
  }

  async resolvePicUrl(params: {
    platform: string;
    musicInfo: LxMusicInfoPayload;
  }): Promise<string | null> {
    const candidates = this.getOrderedCandidateRecords(params.platform);
    for (const record of candidates) {
      const handle = record.handle;
      if (!handle) continue;
      try {
        const picUrl = await handle.requestPicUrl({
          source: params.platform,
          musicInfo: params.musicInfo,
        });
        if (picUrl) return picUrl;
      } catch {
        // Ignore artwork failure and try next source
      }
    }
    return null;
  }

  disposeAll(): void {
    for (const record of this.records.values()) {
      this.disposeRecordHandle(record);
    }
    this.records.clear();
    this.urlCache.clear();
    this.inFlightResolves.clear();
    this.sourceCooldownUntil.clear();
    this.defaultSourceId = null;
  }

  private async initializeRecord(record: InternalSourceRecord): Promise<void> {
    record.initStatus = 'initializing';
    record.initError = null;
    this.disposeRecordHandle(record);

    try {
      const handle = await createCustomSourceRuntime(record.rawScript, {
        timeoutMs: this.initTimeoutMs,
        transport: this.transport,
        onUpdateAlert: (payload) => this.onUpdateAlert?.(record.id, payload),
      });
      record.handle = handle;
      record.metadata = handle.metadata;
      record.initStatus = 'ready';
      record.initError = null;
    } catch (err) {
      record.handle = null;
      record.initStatus = 'failed';
      record.initError = err instanceof Error ? err.message : String(err);
    }
  }

  private disposeRecordHandle(record: InternalSourceRecord | undefined): void {
    if (record?.handle) {
      record.handle.dispose();
      record.handle = null;
    }
  }

  private findNextReadySourceId(excludeId: string): string | null {
    for (const record of this.records.values()) {
      if (record.id !== excludeId && record.enabled && record.initStatus === 'ready') {
        return record.id;
      }
    }
    return null;
  }

  private allocateUniqueSourceId(): string {
    let candidate: string;
    do {
      this.idCounter += 1;
      candidate = `custom_source_${this.idCounter}`;
    } while (this.records.has(candidate));
    return candidate;
  }

  private syncIdCounterFromExistingId(id: string): void {
    const match = /^custom_source_(\d+)$/.exec(id);
    if (match) {
      const num = Number(match[1]);
      if (Number.isFinite(num) && num > this.idCounter) {
        this.idCounter = num;
      }
    }
  }

  private getOrderedCandidateRecords(platform: string): InternalSourceRecord[] {
    const now = Date.now();
    const all = Array.from(this.records.values()).filter(
      (r) =>
        r.enabled &&
        r.initStatus === 'ready' &&
        r.handle !== null &&
        Boolean(r.handle.sources[platform])
    );

    const isCoolingDown = (id: string): boolean => {
      const until = this.sourceCooldownUntil.get(id);
      if (until === undefined) return false;
      if (until <= now) {
        this.sourceCooldownUntil.delete(id);
        return false;
      }
      return true;
    };

    all.sort((a, b) => {
      const aCooling = isCoolingDown(a.id);
      const bCooling = isCoolingDown(b.id);
      if (aCooling !== bCooling) return aCooling ? 1 : -1;
      if (a.id === this.defaultSourceId) return -1;
      if (b.id === this.defaultSourceId) return 1;
      return 0;
    });

    return all;
  }

  private toSummary(record: InternalSourceRecord): ManagedSourceSummary {
    const supportedPlatforms = record.handle ? Object.keys(record.handle.sources) : [];
    const supportedQualities: Record<string, readonly AudioQuality[]> = {};
    if (record.handle) {
      for (const [platform, cap] of Object.entries(record.handle.sources)) {
        supportedQualities[platform] = [...cap.qualitys];
      }
    }

    return {
      id: record.id,
      metadata: record.metadata,
      enabled: record.enabled,
      isDefault: this.defaultSourceId === record.id,
      initStatus: record.initStatus,
      initError: record.initError,
      supportedPlatforms,
      supportedQualities,
      ...(record.originUrl ? { originUrl: record.originUrl } : {}),
    };
  }
}

export function createCustomSourceManager(
  options: CustomSourceManagerOptions = {}
): CustomSourceManager {
  return new CustomSourceManager(options);
}
