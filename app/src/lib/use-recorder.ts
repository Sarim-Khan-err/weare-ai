import { AudioModule, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { SPEECH_RECORDING } from '@/lib/segments';

import { everyMs } from '../../modules/weare-clock';

type Finished = (uri: string, startedAt: Date, endedAt: Date) => void;

/**
 * Long recordings are saved in pieces of this length. Each piece becomes its own moment, uploads
 * while the session continues, and stays well under the transcription service's 25 MB limit.
 */
const CHUNK_MS = 10 * 60_000;

/**
 * Foreground recording for Session and Hold-to-talk modes.
 * Always-on has its own engine (lib/always-on.tsx).
 *
 * start() is async (permission + prepare). A ref tracks intent so that a
 * stop() arriving mid-start (quick release in hold-to-talk) is honoured
 * instead of leaving the mic running.
 */
export function useRecorder(onFinished?: Finished) {
  const recorder = useAudioRecorder(SPEECH_RECORDING);
  const [isRecording, setIsRecording] = useState(false);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wantRecording = useRef(false);
  const chunkStart = useRef<Date | null>(null); // start of the piece being recorded now
  const rotating = useRef<Promise<void> | null>(null);
  // Keep the latest callback without re-creating start/stop ("latest ref" pattern).
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  });

  // While recording, cut a new piece every CHUNK_MS. Native ticks keep this going with the screen off.
  useEffect(() => {
    if (!isRecording) return;
    return everyMs(1000, () => {
      const began = chunkStart.current;
      if (!began || rotating.current || Date.now() - began.getTime() < CHUNK_MS) return;
      rotating.current = (async () => {
        try {
          await recorder.stop();
          const uri = recorder.uri;
          const ended = new Date();
          if (wantRecording.current) {
            await recorder.prepareToRecordAsync();
            recorder.record();
            chunkStart.current = new Date();
          } else {
            chunkStart.current = null;
          }
          if (uri) onFinishedRef.current?.(uri, began, ended);
        } catch {
          setError('Recording stopped. Start again.');
          wantRecording.current = false;
          chunkStart.current = null;
          setIsRecording(false);
          setStartedAt(null);
        } finally {
          rotating.current = null;
        }
      })();
    });
    // recorder is stable for the hook's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording]);

  async function start() {
    if (wantRecording.current) return;
    wantRecording.current = true;
    setError(null);
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) throw new Error('Microphone permission is needed to remember your day.');
      // Keep recording with the screen off (a lecture or meeting outlasts the screen timeout).
      // On Android this runs a foreground service with a notification while recording.
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        allowsBackgroundRecording: Platform.OS !== 'web',
      });
      await recorder.prepareToRecordAsync();
      if (!wantRecording.current) return; // released before we were ready
      recorder.record();
      const now = new Date();
      chunkStart.current = now;
      setStartedAt(now);
      setIsRecording(true);
    } catch (e) {
      wantRecording.current = false;
      setError(e instanceof Error ? e.message : 'Could not start recording.');
    }
  }

  async function stop() {
    wantRecording.current = false;
    if (rotating.current) await rotating.current; // let a piece in progress finish first
    const began = chunkStart.current;
    if (!began) return; // never actually started (or already stopped)
    chunkStart.current = null;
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
