import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';

type Finished = (uri: string, startedAt: Date, endedAt: Date) => void;

/**
 * Foreground recording for Session and Hold-to-talk modes.
 * Always-on uses a native foreground service + VAD (next step), not this hook.
 *
 * start() is async (permission + prepare). A ref tracks intent so that a
 * stop() arriving mid-start (quick release in hold-to-talk) is honoured
 * instead of leaving the mic running.
 */
export function useRecorder(onFinished?: Finished) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wantRecording = useRef(false);
  const startedAtRef = useRef<Date | null>(null);
  // Keep the latest callback without re-creating start/stop ("latest ref" pattern).
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  });

  async function start() {
    if (wantRecording.current) return;
    wantRecording.current = true;
    setError(null);
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) throw new Error('Microphone permission is needed to remember your day.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!wantRecording.current) return; // released before we were ready
      recorder.record();
      const now = new Date();
      startedAtRef.current = now;
      setStartedAt(now);
      setIsRecording(true);
    } catch (e) {
      wantRecording.current = false;
      setError(e instanceof Error ? e.message : 'Could not start recording.');
    }
  }

  async function stop() {
    wantRecording.current = false;
    const began = startedAtRef.current;
    if (!began) return; // never actually started
    startedAtRef.current = null;
    setIsRecording(false);
    setStartedAt(null);
    try {
      await recorder.stop();
      if (recorder.uri) onFinishedRef.current?.(recorder.uri, began, new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save recording.');
    }
  }

  return { start, stop, isRecording, startedAt, error };
}
