import { PlayableTrack } from '../player';

export type DiscoveryPlatform = 'kw' | 'kg' | 'tx' | 'wy' | 'mg';

export interface PlatformInfo {
  readonly id: DiscoveryPlatform;
  readonly name: string;
  readonly shortLabel: string;
  readonly accentColor: string;
}

export interface LeaderboardInfo {
  readonly id: string;
  readonly bangId: string;
  readonly name: string;
  readonly platform: DiscoveryPlatform;
  readonly description: string;
}

export interface SonglistSummary {
  readonly id: string;
  readonly name: string;
  readonly author: string;
  readonly playCount: string;
  readonly total: number;
  readonly picUrl: string;
  readonly platform: DiscoveryPlatform;
  readonly description: string;
}

export interface SearchResultPage {
  readonly tracks: readonly PlayableTrack[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly hasMore: boolean;
}
