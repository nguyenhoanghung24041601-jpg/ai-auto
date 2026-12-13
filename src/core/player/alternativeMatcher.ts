import type { PlayableTrack } from './playbackController';

const BRACKET_RE = /[(（[【《「『][^)）\]】》」』]*[)）\]】》」』]/g;
const PUNCT_RE = /[\s\-–—_|/\\·•、，,。.：:'"“”‘’!?！？~～&＆+]+/g;
const VERSION_MARKER_RE =
  /(live|现场|演唱会|remix|dj|伴奏|纯音乐|instrumental|karaoke|cover|翻唱|翻自|piano|钢琴|inst\.?|acoustic)/i;

export function normalizeTitleForMatch(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(BRACKET_RE, '')
    .replace(PUNCT_RE, '');
}

function splitSingers(singer: string): string[] {
  return singer
    .normalize('NFKC')
    .toLowerCase()
    .split(/[、,，&＆/／;；+()（）[\]【】]|\sfeat\.?\s|\s×\s|\sx\s/)
    .map((part) => part.replace(PUNCT_RE, ''))
    .filter((part) => part.length > 0);
}

function singerMatches(original: string, candidate: string): boolean {
  const originalParts = splitSingers(original);
  const candidateNorm = candidate.normalize('NFKC').toLowerCase().replace(PUNCT_RE, '');
  if (originalParts.length === 0 || candidateNorm.length === 0) {
    return true;
  }
  return originalParts.some((part) => candidateNorm.includes(part));
}

export function scoreAlternativeCandidate(
  original: PlayableTrack,
  candidate: PlayableTrack
): number {
  if (candidate.source === original.source) return 0;
  if (candidate.isLocalUnsupportedOnIos || candidate.source === 'local') return 0;

  const originalTitle = normalizeTitleForMatch(original.name);
  const candidateTitle = normalizeTitleForMatch(candidate.name);
  if (!originalTitle || !candidateTitle) return 0;

  const originalHasMarker = VERSION_MARKER_RE.test(original.name);
  const candidateHasMarker = VERSION_MARKER_RE.test(candidate.name);
  if (originalHasMarker !== candidateHasMarker) return 0;

  const titleEqual = originalTitle === candidateTitle;
  const titleContains =
    !titleEqual &&
    Math.min(originalTitle.length, candidateTitle.length) >= 2 &&
    (originalTitle.includes(candidateTitle) || candidateTitle.includes(originalTitle));
  if (!titleEqual && !titleContains) return 0;

  const singerOk = singerMatches(original.singer, candidate.singer);
  if (!singerOk) return 0;
  if (titleContains && splitSingers(original.singer).length === 0) return 0;

  let score = titleEqual ? 70 : 40;
  if (splitSingers(original.singer).length > 0) score += 20;

  const a = original.durationSec;
  const b = candidate.durationSec;
  if (typeof a === 'number' && a > 0 && typeof b === 'number' && b > 0) {
    const diff = Math.abs(a - b);
    if (diff > 15) return 0;
    if (diff <= 3) score += 10;
    else if (diff <= 8) score += 4;
  }
  return score;
}

export function pickAlternativeCandidates(
  original: PlayableTrack,
  candidates: readonly PlayableTrack[],
  max = 3
): PlayableTrack[] {
  const seen = new Set<string>();
  return candidates
    .map((candidate) => ({ candidate, score: scoreAlternativeCandidate(original, candidate) }))
    .filter((entry) => entry.score > 0)
    .sort((x, y) => y.score - x.score)
    .filter((entry) => {
      if (seen.has(entry.candidate.id)) return false;
      seen.add(entry.candidate.id);
      return true;
    })
    .slice(0, max)
    .map((entry) => entry.candidate);
}

export interface AlternativeSearchPort {
  searchTracks(params: {
    query: string;
    platform: 'kw' | 'kg' | 'tx' | 'wy' | 'mg';
    page?: number;
    limit?: number;
  }): Promise<{ readonly tracks: readonly PlayableTrack[] }>;
}

const ALTERNATIVE_PLATFORMS: ReadonlyArray<'kw' | 'wy' | 'kg' | 'tx'> = [
  'wy',
  'kw',
  'kg',
  'tx',
];

const ALT_SEARCH_TIMEOUT_MS = 3500;

function withSearchTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('alt search timeout')), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function createAlternativeTrackFinder(
  discovery: AlternativeSearchPort
): (track: PlayableTrack) => Promise<readonly PlayableTrack[]> {
  return async (track) => {
    const cleanSinger = track.singer
      .normalize('NFKC')
      .replace(/[()（）[\]【】]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const query = `${track.name} ${cleanSinger}`.trim();
    if (!query) return [];
    const platforms = ALTERNATIVE_PLATFORMS.filter((p) => p !== track.source);
    const settled = await Promise.allSettled(
      platforms.map((platform) =>
        withSearchTimeout(
          discovery.searchTracks({ query, platform, page: 1, limit: 8 }),
          ALT_SEARCH_TIMEOUT_MS
        )
      )
    );
    const pool: PlayableTrack[] = [];
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        pool.push(...result.value.tracks);
      }
    }
    return pickAlternativeCandidates(track, pool, 3);
  };
}
