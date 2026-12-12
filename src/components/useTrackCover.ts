import { useEffect, useState } from 'react';
import { CoverTrackLike, getCoverResolver } from '../core/cover';

export function useTrackCover(track: CoverTrackLike | null | undefined): string | null {
  const trackId = track?.id ?? null;
  const [uri, setUri] = useState<string | null>(() => {
    if (!track) return null;
    return getCoverResolver().peek(track) ?? null;
  });

  useEffect(() => {
    if (!track) {
      setUri(null);
      return;
    }
    const cached = getCoverResolver().peek(track);
    if (cached) {
      setUri(cached);
      return;
    }
    setUri(null);
    if (cached === null) return;
    let cancelled = false;
    void getCoverResolver()
      .resolve(track)
      .then((url) => {
        if (!cancelled) setUri(url);
      });
    return () => {
      cancelled = true;
    };
  }, [trackId, track?.picUrl]);

  return uri;
}
