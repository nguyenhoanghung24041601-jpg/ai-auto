export type ThemeMode = 'dark' | 'light';

export interface AppTheme {
  readonly mode: ThemeMode;
  readonly bg: string;
  readonly surface: string;
  readonly surfaceSubtle: string;
  readonly surfaceElevated: string;
  readonly border: string;
  readonly borderStrong: string;
  readonly text: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentText: string;
  readonly accentSoft: string;
  readonly accentBorder: string;
  readonly primaryBtnBg: string;
  readonly primaryBtnText: string;
  readonly danger: string;
  readonly dangerSoft: string;
  readonly warning: string;
  readonly warningSoft: string;
  readonly tabBarBg: string;
  readonly tabBarActivePill: string;
  readonly tabBarBorder: string;
  readonly miniPlayerBg: string;
  readonly blurTint: 'dark' | 'light';
  readonly shadowColor: string;
}

export const DARK_THEME: AppTheme = {
  mode: 'dark',
  bg: '#0E0E10',
  surface: '#161618',
  surfaceSubtle: '#1B1B1E',
  surfaceElevated: '#212125',
  border: 'rgba(237, 237, 239, 0.08)',
  borderStrong: 'rgba(237, 237, 239, 0.14)',
  text: '#EDEDEF',
  textSecondary: '#9E9EA6',
  textMuted: '#6E6E77',
  accent: '#34B38A',
  accentText: '#081712',
  accentSoft: 'rgba(52, 179, 138, 0.14)',
  accentBorder: 'rgba(52, 179, 138, 0.30)',
  primaryBtnBg: '#EDEDEF',
  primaryBtnText: '#111113',
  danger: '#E55353',
  dangerSoft: 'rgba(229, 83, 83, 0.14)',
  warning: '#D99B38',
  warningSoft: 'rgba(217, 155, 56, 0.14)',
  tabBarBg: 'rgba(24, 24, 27, 0.78)',
  tabBarActivePill: 'rgba(52, 179, 138, 0.16)',
  tabBarBorder: 'rgba(255, 255, 255, 0.12)',
  miniPlayerBg: 'rgba(26, 26, 30, 0.86)',
  blurTint: 'dark',
  shadowColor: '#000000',
};

export const LIGHT_THEME: AppTheme = {
  mode: 'light',
  bg: '#F5F4F0',
  surface: '#FFFFFF',
  surfaceSubtle: '#F0EFEA',
  surfaceElevated: '#EAE8E2',
  border: 'rgba(22, 22, 24, 0.08)',
  borderStrong: 'rgba(22, 22, 24, 0.14)',
  text: '#161618',
  textSecondary: '#57575F',
  textMuted: '#787882',
  accent: '#1E8E6A',
  accentText: '#FFFFFF',
  accentSoft: 'rgba(30, 142, 106, 0.12)',
  accentBorder: 'rgba(30, 142, 106, 0.28)',
  primaryBtnBg: '#161618',
  primaryBtnText: '#FFFFFF',
  danger: '#D13B3B',
  dangerSoft: 'rgba(209, 59, 59, 0.11)',
  warning: '#B97B1C',
  warningSoft: 'rgba(185, 123, 28, 0.12)',
  tabBarBg: 'rgba(255, 255, 255, 0.84)',
  tabBarActivePill: 'rgba(30, 142, 106, 0.13)',
  tabBarBorder: 'rgba(22, 22, 24, 0.09)',
  miniPlayerBg: 'rgba(255, 255, 255, 0.90)',
  blurTint: 'light',
  shadowColor: '#161618',
};

export const FLOATING_TAB_HEIGHT = 58;
export const FLOATING_TAB_HORIZONTAL_MARGIN = 20;
export const MINI_PLAYER_HEIGHT = 60;

export function getFloatingTabBottom(insetsBottom: number): number {
  return insetsBottom > 0 ? Math.max(insetsBottom - 6, 16) : 16;
}

export function getMiniPlayerBottom(insetsBottom: number): number {
  return getFloatingTabBottom(insetsBottom) + FLOATING_TAB_HEIGHT + 10;
}

export function getListBottomInset(
  insetsBottom: number,
  hasCurrentTrack: boolean
): number {
  const base = getFloatingTabBottom(insetsBottom) + FLOATING_TAB_HEIGHT + 20;
  return hasCurrentTrack ? base + MINI_PLAYER_HEIGHT + 12 : base;
}

export function getTheme(mode: ThemeMode): AppTheme {
  return mode === 'light' ? LIGHT_THEME : DARK_THEME;
}

export function formatDuration(seconds: number | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return '00:00';
  }
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
