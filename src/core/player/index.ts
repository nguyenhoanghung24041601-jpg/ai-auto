export { createPlaybackController, PlaybackController } from './playbackController';
export {
  createAlternativeTrackFinder,
  pickAlternativeCandidates,
  scoreAlternativeCandidate,
} from './alternativeMatcher';
export type { AlternativeSearchPort } from './alternativeMatcher';
export type {
  PlayableTrack,
  PlaybackControllerOptions,
  PlaybackControllerSnapshot,
  PlaybackStateListener,
} from './playbackController';
