import AsyncStorage from '@react-native-async-storage/async-storage';
import { AudioModule, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import { File } from 'expo-file-system';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { useCaptureMode } from '@/lib/capture-mode';
import { onListenToggle } from '@/lib/listen-intent';
import { drainOutbox, saveRecording } from '@/lib/outbox';
import { SPEECH_RECORDING } from '@/lib/segments';
import { FRAME_MS, newVad, noiseFloor, vadStep } from '@/lib/vad';

import { everyMs, setTickMs } from '../../modules/weare-clock';

/**
 * Always-on capture.
 *
 * The mic records continuously (an Android foreground service keeps it alive with the screen off,
 * shown as a notification). A voice-activity check (lib/vad.ts) reads the mic level 5 times a second
 * and only counts sound that rises and falls like speech, so fans, traffic and hum are ignored:
 * - a stretch of audio is cut into a "moment" once people stop talking for SILENCE_CUT_MS,
 *   or after MAX_CHUNK_MS, whichever comes first;
 * - moments with less than MIN_SPEECH_MS of speech are thrown away on the phone,
 *   so silence and background noise never leave the device.
 */
const TICK_MS = FRAME_MS;
const SILENCE_CUT_MS = 25_000;
const MAX_CHUNK_MS = 5 * 60_000;
const IDLE_RESET_MS = 90_000; // restart an all-silent recording so files stay small
const MIN_SPEECH_MS = 1_200; // short enough to keep "Remind me to call Ammi"
// Battery: after a quiet minute, check the mic once a second instead of 5 times. The mic keeps
// recording the whole time, so nothing is missed; a sound above the room wakes the fast check.
const QUIET_SLOW_MS = 60_000;
const SLOW_TICK_MS = 1_000;
const WAKE_MARGIN_DB = 9;

const OPTIONS: RecordingOptions = { ...SPEECH_RECORDING, isMeteringEnabled: true };

const ON_KEY = 'weare.alwaysOn';
const PAUSE_KEY = 'ezo.pausedUntil';

type Ctx = {
  /** The user has switched always-on listening on. */
  on: boolean;
  /** The mic is actually recording (on, and started successfully). */
  running: boolean;
  /** Someone is talking right now (drives the orb). */
  hearing: boolean;
  /** Moments saved since it was switched on. */
  saved: number;
  error: string | null;
  setOn: (on: boolean) => void;
  /** Muted until this time (ms): the mic stays ready but nothing is kept. Null when not paused. */
  pausedUntil: number | null;
  /** Pause for a while; listening comes back by itself. */
  pauseFor: (minutes: number) => void;
  resume: () => void;
};

const AlwaysOnContext = createContext<Ctx | null>(null);

export function AlwaysOnProvider({ children }: { children: ReactNode }) {
  const { mode, setMode } = useCaptureMode();
  const recorder = useAudioRecorder(OPTIONS);
  const [on, setOnState] = useState(false);
  const [running, setRunning] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pausedUntil, setPausedUntil] = useState<number | null>(null);

  // Mutable engine state lives in a ref so the timer loop never reads stale values.
  const eng = useRef({
    running: false,
    busy: false, // rotating a chunk (stop -> save -> start)
    chunkStart: 0,
    speechMs: 0,
    lastSpeech: 0,
    vad: newVad(),
    pausedUntil: 0, // mirrored here so the native tick sees it
    slow: false,
    lastActive: 0, // last speech, or when the fast check started
  });

  // A pause survives an app restart, until its time is up.
  useEffect(() => {
    AsyncStorage.getItem(PAUSE_KEY).then((v) => {
      const until = Number(v);
      if (until > Date.now()) {
        eng.current.pausedUntil = until;
        setPausedUntil(until);
      }
    }).catch(() => {});
  }, []);

  const pauseFor = (minutes: number) => {
    const until = Date.now() + minutes * 60_000;
    eng.current.pausedUntil = until;
    setPausedUntil(until);
    AsyncStorage.setItem(PAUSE_KEY, String(until)).catch(() => {});
  };
  const resume = () => {
    eng.current.pausedUntil = 0;
    setPausedUntil(null);
    AsyncStorage.removeItem(PAUSE_KEY).catch(() => {});
  };

  // Restore "on" from last time, so a restart of the app keeps listening. Also re-check whenever the
  // app comes to the foreground: Android only allows starting the mic while the app is visible.
  useEffect(() => {
    const restore = () =>
      AsyncStorage.getItem(ON_KEY).then((v) => v === '1' && setOnState(true)).catch(() => {});
    restore();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && restore());
    return () => sub.remove();
  }, []);

  const setOn = (v: boolean) => {
    if (v) setError(null);
    setOnState(v);
    AsyncStorage.setItem(ON_KEY, v ? '1' : '0').catch(() => {});
  };

  // Quick Settings tile: switch to always-on and flip listening. Refs keep the latest values
  // because the subscription is made once.
  const latest = useRef({ on, mode, setMode, setOn });
  useEffect(() => {
    latest.current = { on, mode, setMode, setOn };
  });
  useEffect(
    () =>
      onListenToggle(() => {
        const l = latest.current;
        const turningOn = !(l.on && l.mode === 'always_on');
        if (l.mode !== 'always_on') l.setMode('always_on');
        l.setOn(turningOn);
      }),
    [],
  );

  const active = on && mode === 'always_on' && Platform.OS !== 'web';

  useEffect(() => {
    if (!active) return;
    const e = eng.current;
    let cancelled = false;

    async function begin() {
      await recorder.prepareToRecordAsync();
      recorder.record();
      const now = Date.now();
      e.chunkStart = now;
      e.speechMs = 0;
      e.lastSpeech = 0;
      if (!e.lastActive) e.lastActive = now;
    }

    /** Close the current chunk; keep it only if enough speech was heard. Optionally start the next. */
    async function rotate(restart: boolean) {
      if (e.busy) return;
      e.busy = true;
      const startedAt = new Date(e.chunkStart);
      const endedAt = new Date();
      const keep = e.speechMs >= MIN_SPEECH_MS;
      if (__DEV__) console.log(`[always-on] cut ${Math.round((endedAt.getTime() - e.chunkStart) / 1000)}s, speech ${e.speechMs / 1000}s, ${keep ? 'keep' : 'drop'}`);
      try {
        await recorder.stop();
        const uri = recorder.uri;
        if (restart && !cancelled) await begin();
        if (uri) {
          if (keep) {
            // Kept on the phone first, then uploaded; offline chunks wait in the outbox.
            saveRecording(uri, startedAt, endedAt, 'always_on')
              .then(() => setSaved((n) => n + 1))
              .catch(() => {});
          } else {
            deleteQuietly(uri);
            if (restart) drainOutbox().catch(() => {}); // a quiet chunk: good moment to send anything queued
          }
        }
      } catch {
        setError('Listening stopped. Turn it on again.');
        setOnState(false);
      } finally {
        e.busy = false;
      }
    }

    async function start() {
      try {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!perm.granted) throw new Error('Microphone permission is needed to listen.');
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
          allowsBackgroundRecording: true,
          interruptionMode: 'mixWithOthers',
        });
        if (cancelled) return;
        await begin();
        if (__DEV__) console.log('[always-on] listening');
        e.running = true;
        setRunning(true);
        setError(null);
      } catch (err) {
        if (__DEV__) console.log('[always-on] start failed', err);
        const denied = err instanceof Error && err.message.includes('permission');
        setError(denied ? 'Dot needs the microphone to listen.' : 'Couldn’t start listening. Try again.');
        // A permission "no" is the user's choice: remember it. Anything else (e.g. Android refusing
        // to start the mic while the app isn't visible) is retried next time the app opens.
        if (denied) setOn(false);
        else setOnState(false);
      }
    }

    e.slow = false;
    e.lastActive = 0;
    // Native ticks keep this running with the screen off (JS timers pause in the background).
    const stopTicks = everyMs(TICK_MS, () => {
      if (!e.running || e.busy) return;
      const now = Date.now();
      const level = recorder.getStatus().metering ?? -160;
      if (e.pausedUntil) {
        if (now < e.pausedUntil) {
          // Paused: nothing heard now is kept. Cut what came before the pause (kept as usual), then
          // keep discarding so files stay small.
          if (e.speechMs > 0 && e.lastSpeech < e.pausedUntil) rotate(true);
          else if (now - e.chunkStart >= IDLE_RESET_MS) rotate(true);
          e.speechMs = 0;
          setHearing(false);
          return;
        }
        e.pausedUntil = 0; // time's up: listening again
        setPausedUntil(null);
        AsyncStorage.removeItem(PAUSE_KEY).catch(() => {});
      }
      if (e.slow) {
        // Quiet mode: only watch for a sound above the room's floor, then switch to the fast check.
        e.vad.floorLevels.push(level);
        if (e.vad.floorLevels.length > 150) e.vad.floorLevels.shift();
        if (level > Math.max(-55, noiseFloor(e.vad.floorLevels) + WAKE_MARGIN_DB)) {
          e.slow = false;
          e.lastActive = now;
          // The second before waking was recorded but not checked: count it, so a quick command
          // ("Remind me to call Ammi") isn't dropped. A lone bang still falls under MIN_SPEECH_MS.
          e.speechMs += SLOW_TICK_MS;
          e.lastSpeech = now;
          setTickMs(TICK_MS);
        }
      } else {
        const speaking = vadStep(e.vad, level);
        if (speaking) {
          e.speechMs += TICK_MS;
          e.lastSpeech = now;
          e.lastActive = now;
        }
        setHearing(speaking);
        if (!speaking && now - e.lastActive >= QUIET_SLOW_MS) {
          e.slow = true;
          e.vad.levels = [];
          setTickMs(SLOW_TICK_MS);
        }
      }

      const age = now - e.chunkStart;
      const heardSome = e.speechMs > 0;
      if (age >= MAX_CHUNK_MS) rotate(true);
      else if (heardSome && now - e.lastSpeech >= SILENCE_CUT_MS) rotate(true);
      else if (!heardSome && age >= IDLE_RESET_MS) rotate(true);
    });

    start();

    return () => {
      cancelled = true;
      stopTicks();
      setHearing(false);
      setRunning(false);
      if (e.running) {
        e.running = false;
        rotate(false); // save what was heard before switching off
      }
      setAudioModeAsync({ allowsRecording: false, allowsBackgroundRecording: false }).catch(() => {});
    };
    // recorder is stable for the provider's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return (
    <AlwaysOnContext.Provider value={{ on, running, hearing, saved, error, setOn, pausedUntil, pauseFor, resume }}>{children}</AlwaysOnContext.Provider>
  );
}

function deleteQuietly(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // the OS clears the cache eventually
  }
}

export function useAlwaysOn() {
  const ctx = useContext(AlwaysOnContext);
  if (!ctx) throw new Error('useAlwaysOn must be used inside AlwaysOnProvider');
  return ctx;
}
