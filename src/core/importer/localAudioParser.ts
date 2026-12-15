import { PlayableTrack } from '../player';

export const SUPPORTED_LOCAL_AUDIO_EXTENSIONS = [
  '.mp3',
  '.m4a',
  '.flac',
  '.wav',
  '.aac',
  '.ogg',
] as const;

export function isSupportedLocalAudioFile(
  fileName: string,
  mimeType?: string | null
): boolean {
  const lower = fileName.trim().toLowerCase();
  if (SUPPORTED_LOCAL_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return true;
  }
  return Boolean(mimeType && mimeType.toLowerCase().startsWith('audio/'));
}

export function parseLocalAudioFileName(fileName: string): {
  name: string;
  singer: string;
  ext: string;
} {
  const trimmed = fileName.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  const ext = dotIdx > 0 ? trimmed.slice(dotIdx).toLowerCase() : '';
  const stem = (dotIdx > 0 ? trimmed.slice(0, dotIdx) : trimmed).trim();

  const sepIdx = stem.indexOf(' - ');
  if (sepIdx > 0) {
    const left = stem.slice(0, sepIdx).trim();
    const right = stem.slice(sepIdx + 3).trim();
    if (left && right) {
      return { name: left, singer: right, ext };
    }
  }

  return {
    name: stem || 'Local Track',
    singer: 'Nhạc cục bộ',
    ext,
  };
}

export function inferLocalAudioQuality(fileName: string): 'flac' | '320k' {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.flac') || lower.endsWith('.wav')) {
    return 'flac';
  }
  return '320k';
}

export function sanitizeLocalFileName(fileName: string, uniquePrefix: string): string {
  const trimmed = fileName.trim() || 'track.mp3';
  const dotIdx = trimmed.lastIndexOf('.');
  const ext = dotIdx > 0 ? trimmed.slice(dotIdx).toLowerCase() : '.mp3';
  const rawStem = dotIdx > 0 ? trimmed.slice(0, dotIdx) : trimmed;
  const safeStem = rawStem.replace(/[\\/:*?"<>|]/g, '_').trim() || 'track';
  const safeExt = ext.replace(/[\\/:*?"<>|]/g, '') || '.mp3';
  return `${uniquePrefix}_${safeStem}${safeExt}`;
}

export function buildLocalPlayableTrack(params: {
  id: string;
  fileName: string;
  storedFileName: string;
  localUri: string;
}): PlayableTrack {
  const parsed = parseLocalAudioFileName(params.fileName);
  return {
    id: params.id,
    name: parsed.name,
    singer: parsed.singer,
    source: 'local',
    isLocalUnsupportedOnIos: false,
    localUri: params.localUri,
    meta: {
      localFileName: params.storedFileName,
      originalFileName: params.fileName,
      ext: parsed.ext,
    },
  };
}
