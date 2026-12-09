import { PlayableTrack } from '../player';

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;
const SEPARATOR_PUNCT_RE =
  /[-–—_|/\\·•、，,。.：:()[\]【】《》「」『』'"“”‘’!?！？]+/g;

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFKC')
    .replace(ZERO_WIDTH_RE, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLooseTokens(input: string): string {
  return normalizeSearchText(input)
    .replace(SEPARATOR_PUNCT_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesSearch(haystackRaw: string, queryRaw: string): boolean {
  const exactQuery = normalizeSearchText(queryRaw);
  if (!exactQuery) {
    return true;
  }

  const exactHaystack = normalizeSearchText(haystackRaw);
  if (exactHaystack.includes(exactQuery)) {
    return true;
  }

  const looseQuery = normalizeLooseTokens(queryRaw);
  if (!looseQuery) {
    return false;
  }

  const looseHaystack = normalizeLooseTokens(haystackRaw);
  const tokens = looseQuery.split(' ').filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => looseHaystack.includes(token));
}

export function filterTracksByQuery(
  tracks: readonly PlayableTrack[],
  rawQuery: string
): PlayableTrack[] {
  if (!normalizeSearchText(rawQuery)) {
    return [...tracks];
  }

  return tracks.filter((track) => {
    const haystack = `${track.name} ${track.singer} ${track.albumName ?? ''}`;
    return matchesSearch(haystack, rawQuery);
  });
}

export function filterNamedItemsByQuery<T extends { readonly name: string }>(
  items: readonly T[],
  rawQuery: string
): T[] {
  if (!normalizeSearchText(rawQuery)) {
    return [...items];
  }

  return items.filter((item) => matchesSearch(item.name, rawQuery));
}
