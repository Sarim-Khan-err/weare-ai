import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export type CaptureMode = 'always_on' | 'push_to_talk' | 'manual';

const isCaptureMode = (v: unknown): v is CaptureMode =>
  v === 'always_on' || v === 'push_to_talk' || v === 'manual';

export const CAPTURE_MODES: { id: CaptureMode; title: string; hint: string; battery: string }[] = [
  {
    id: 'always_on',
    title: 'Always on',
    hint: 'Listens through your day. Only speech is kept.',
    battery: 'High battery',
  },
  {
    id: 'manual',
    title: 'Session',
    hint: 'Turn on for a meeting or lecture, off when done.',
    battery: 'Medium battery',
  },
  {
    id: 'push_to_talk',
    title: 'Hold to talk',
    hint: 'Hold the button, or long-press power with Weare as your assistant.',
    battery: 'Low battery',
  },
];

const KEY = 'weare.captureMode';

type Ctx = { mode: CaptureMode; setMode: (m: CaptureMode) => void };
const CaptureModeContext = createContext<Ctx | null>(null);

export function CaptureModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<CaptureMode>('manual');

  const userChose = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        // Don't overwrite a choice the user made while storage was loading.
        if (!userChose.current && isCaptureMode(v)) setModeState(v);
      })
      .catch(() => {});
  }, []);

  const setMode = (m: CaptureMode) => {
    userChose.current = true;
    setModeState(m);
    AsyncStorage.setItem(KEY, m).catch(() => {});
    // TODO(week 1): sync to profiles.capture_mode once signed in.
  };

  return <CaptureModeContext.Provider value={{ mode, setMode }}>{children}</CaptureModeContext.Provider>;
}

export function useCaptureMode() {
  const ctx = useContext(CaptureModeContext);
  if (!ctx) throw new Error('useCaptureMode must be used inside CaptureModeProvider');
  return ctx;
}
