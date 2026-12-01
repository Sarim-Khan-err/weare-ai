import { Platform, type ViewStyle } from 'react-native';

/**
 * Weare AI palette — warm whites lit by fire. Source of truth: brand/README.md.
 * Names are roles, not colours, so screens stay readable: bg, surface, line, text, muted, accent.
 */
export const W = {
  bg: '#F4F2EF', // paper
  surface: '#FFFFFF', // cards, inputs
  line: '#E7E3DF', // mist: hairlines, idle controls
  text: '#1C1510', // ink
  muted: '#8C817A',
  accent: '#F26A1B', // ember
  amber: '#E88E32',
  flame: '#FF4A1C', // recording / live
  glow: '#FDDDAD', // soft halos, selected backgrounds
  char: '#421D0E',
  onAccent: '#FFFFFF', // text/icons on ember or ink
  danger: '#D93A2B',
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
} as const;

/** Very soft warm shadow for floating cards (Android uses elevation). */
export const softShadow: ViewStyle = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(66,29,14,0.04), 0 8px 24px rgba(66,29,14,0.06)' } as ViewStyle,
  default: {
    shadowColor: '#421D0E',
    shadowOpacity: 0.07,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
})!;

/** Warm orange halo for focused / live elements (the "tactile search" glow). */
export const emberGlow: ViewStyle = Platform.select({
  web: { boxShadow: '0 0 0 1px rgba(242,106,27,0.35), 0 0 28px rgba(242,106,27,0.28)' } as ViewStyle,
  default: {
    shadowColor: '#F26A1B',
    shadowOpacity: 0.35,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
})!;

/** Space to leave above the tab bar (the native tab bar reserves its own space). */
export const tabBarSpace = 20;

/** On web the tabs sit across the top of the page, so screens start below them. */
export const webTopSpace = Platform.OS === 'web' ? 64 : 0;
