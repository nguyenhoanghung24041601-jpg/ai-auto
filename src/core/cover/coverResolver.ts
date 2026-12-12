import { HttpTransport } from '../custom-source';

export interface CoverTrackLike {
  readonly id: string;
  readonly source: string;
  readonly songmid?: string;
  readonly hash?: string;
  readonly picUrl?: string;
  readonly meta?: Record<string, unknown>;
}

const MAX_CONCURRENT = 4;
const REQUEST_TIMEOUT_MS = 8000;

const defaultTransport: HttpTransport = async (req) => {
  const response = await fetch(req.url, {
    method: req.method,
    headers: req.headers,
    signal: req.signal,
  });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return { statusCode: response.status, headers, bodyText: await response.text() };
};

function isHttpUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value);
}

function str(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

export function buildDirectCoverUrl(track: CoverTrackLike): string | null {
  if (track.picUrl && isHttpUrl(track.picUrl)) {
    return track.picUrl;
  }
  const metaPic = str(track.meta?.picUrl);
  if (metaPic && isHttpUrl(metaPic)) {
    return metaPic;
  }
  if (track.source === 'tx') {
    const albumMid = str(track.meta?.albumMid);
    if (albumMid) {
      return `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`;
    }
  }
  return null;
}

export class CoverResolver {
  private readonly transport: HttpTransport;
  private readonly resolved = new Map<string, string | null>();
  private readonly inFlight = new Map<string, Promise<string | null>>();
  private readonly waiting: Array<() => void> = [];
  private active = 0;

  constructor(transport: HttpTransport = defaultTransport) {
    this.transport = transport;
  }

  peek(track: CoverTrackLike): string | null | undefined {
    const direct = buildDirectCoverUrl(track);
    if (direct) return direct;
    return this.resolved.get(track.id);
  }

  async resolve(track: CoverTrackLike): Promise<string | null> {
    const direct = buildDirectCoverUrl(track);
    if (direct) return direct;
    if (this.resolved.has(track.id)) {
      return this.resolved.get(track.id) ?? null;
    }
    const existing = this.inFlight.get(track.id);
    if (existing) return existing;

    const task = this.runLimited(() => this.fetchRemote(track))
      .catch(() => null)
      .then((url) => {
        this.resolved.set(track.id, url);
        return url;
      })
      .finally(() => {
        this.inFlight.delete(track.id);
      });
    this.inFlight.set(track.id, task);
    return task;
  }

  private async runLimited<T>(job: () => Promise<T>): Promise<T> {
    if (this.active >= MAX_CONCURRENT) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.active += 1;
    try {
      return await job();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }

  private async fetchText(url: string, headers: Record<string, string> = {}): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await this.transport({
        url,
        method: 'GET',
        headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', ...headers },
        timeoutMs: REQUEST_TIMEOUT_MS,
        signal: controller.signal,
      });
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error(`HTTP ${res.statusCode}`);
      }
      return res.bodyText.trim();
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchRemote(track: CoverTrackLike): Promise<string | null> {
    const songId = str(track.songmid) || str(track.meta?.songId);
    if (track.source === 'kw' && songId) {
      const text = await this.fetchText(
        `http://artistpicserver.kuwo.cn/pic.web?corp=kuwo&type=rid_pic&pictype=500&size=500&rid=${encodeURIComponent(songId)}`
      );
      return isHttpUrl(text) ? text : null;
    }
    if (track.source === 'wy' && songId) {
      const text = await this.fetchText(
        `https://music.163.com/api/song/detail?ids=${encodeURIComponent(`[${songId}]`)}`,
        { Referer: 'https://music.163.com/' }
      );
      const json = JSON.parse(text) as { songs?: Array<{ album?: { picUrl?: string } }> };
      const pic = json.songs?.[0]?.album?.picUrl;
      return pic && isHttpUrl(pic) ? pic : null;
    }
    if (track.source === 'kg') {
      const hash = str(track.hash) || str(track.meta?.hash);
      if (!hash) return null;
      const text = await this.fetchText(
        `https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${encodeURIComponent(hash)}`
      );
      const json = JSON.parse(text) as { imgUrl?: string; album_img?: string };
      const raw = json.album_img || json.imgUrl;
      const pic = raw ? raw.replace('{size}', '400') : '';
      return pic && isHttpUrl(pic) ? pic : null;
    }
    return null;
  }
}

let sharedResolver: CoverResolver | null = null;

export function getCoverResolver(): CoverResolver {
  if (!sharedResolver) {
    sharedResolver = new CoverResolver();
  }
  return sharedResolver;
}
