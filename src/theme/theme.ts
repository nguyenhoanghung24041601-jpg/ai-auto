export type ThemeMode = 'dark' | 'light';

export interface AppTheme {
  readonly mode: ThemeMode;
  readonly bg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly border: string;
  readonly text: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly danger: string;
  readonly warning: string;
  readonly tabBarBg: string;
}

export const DARK_THEME: AppTheme = {
  mode: 'dark',
  bg: '#0b0f14',
  surface: '#131a22',
  surfaceElevated: '#1b2430',
  border: '#253140',
  text: '#f1f5f9',
  textSecondary: '#94a3b8',
  textMuted: '#64748b',
  accent: '#10b981',
  accentSoft: 'rgba(16, 185, 129, 0.16)',
  danger: '#ef4444',
  warning: '#f59e0b',
  tabBarBg: '#10161e',
};

export const LIGHT_THEME: AppTheme = {
  mode: 'light',
  bg: '#f5f7f9',
  surface: '#ffffff',
  surfaceElevated: '#eef2f6',
  border: '#dce3ec',
  text: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#94a3b8',
  accent: '#059669',
  accentSoft: 'rgba(5, 150, 105, 0.12)',
  danger: '#dc2626',
  warning: '#d97706',
  tabBarBg: '#ffffff',
};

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
