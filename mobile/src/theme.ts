/** The "paper planner" look, the same as the extension. */
import { Platform } from 'react-native';
import type { Mood, Site } from './api';

export const colors = {
  paper: '#FBF8F3',
  card: '#FFFFFF',
  ink: '#1C1B19',
  muted: '#605E5B',
  border: '#E6E2DE',
  borderStrong: '#CAC6C2',
  error: '#B3261E',
};

export const MOOD_COLOR: Record<Mood, string> = {
  green: '#2CBB5D',
  amber: '#FFA116',
  red: '#B3261E',
  grey: '#8A8680',
  ink: '#1C1B19',
};

export const SITE_COLOR: Record<Site, string> = {
  lc: '#FFA116',
  cf: '#1F6FB5',
  gh: '#1C1B19',
};

export const SITE_NAME: Record<Site, string> = {
  lc: 'LeetCode',
  cf: 'Codeforces',
  gh: 'GitHub',
};

export const fonts = {
  serif: Platform.select({ ios: 'Georgia', default: 'serif' }),
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
};
