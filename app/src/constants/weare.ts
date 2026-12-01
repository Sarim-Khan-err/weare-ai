import { Platform } from 'react-native';

/** Weare AI palette: dark, minimal, one cool accent. */
export const W = {
  bg: '#0A0B0D',
  surface: '#131519',
  line: '#24272D',
  text: '#ECEDEE',
  muted: '#7C828A',
  accent: '#5EEAD4',
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
} as const;
