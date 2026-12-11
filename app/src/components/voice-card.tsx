import { AudioModule, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/components/glass';
import { W } from '@/constants/weare';
import { useAlwaysOn } from '@/lib/always-on';
import { confirmDestructive } from '@/lib/confirm';
import { SPEECH_RECORDING } from '@/lib/segments';
import { hasVoiceSample, READ_ALOUD, removeVoiceSample, SAMPLE_SECONDS, saveVoiceSample } from '@/lib/voice-sample';

type State = 'loading' | 'none' | 'saved' | 'recording' | 'saving';

/** Settings card: record a short sample of your voice so Dot can tell your lines ("Me") from others'. */
export function VoiceCard() {
  const recorder = useAudioRecorder(SPEECH_RECORDING);
  const [state, setState] = useState<State>('loading');
  const [left, setLeft] = useState(SAMPLE_SECONDS);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // Always-on holds the mic, so pause it while recording the sample and turn it back on after.
  const alwaysOn = useAlwaysOn();
  const resumeAlwaysOn = useRef(false);
  const resume = () => {
    if (resumeAlwaysOn.current) alwaysOn.setOn(true);
    resumeAlwaysOn.current = false;
  };

  useEffect(() => {
    hasVoiceSample().then((has) => setState(has ? 'saved' : 'none'), () => setState('none'));
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const finish = async () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setState('saving');
    try {
      await recorder.stop();
      if (!recorder.uri) throw new Error('nothing was recorded');
      await saveVoiceSample(recorder.uri);
      setState('saved');
      setNote('Saved. New recordings will mark your lines as “Me”.');
    } catch (e) {
      setState('none');
      setNote(`Couldn’t save: ${e instanceof Error ? e.message : 'try again'}.`);
    } finally {
      resume();
    }
  };

  const start = async () => {
    setNote(null);
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) throw new Error('microphone permission is needed');
      if (alwaysOn.on) {
        resumeAlwaysOn.current = true;
        alwaysOn.setOn(false);
        await new Promise((r) => setTimeout(r, 800)); // let it save what it heard and release the mic
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      setNote(`Couldn’t record: ${e instanceof Error ? e.message : 'try again'}.`);
      resume();
      return;
    }
    setState('recording');
    setLeft(SAMPLE_SECONDS);
    let n = SAMPLE_SECONDS;
    timer.current = setInterval(() => {
      n -= 1;
      setLeft(n);
      if (n <= 0) void finish();
    }, 1000);
  };

  const remove = () =>
    confirmDestructive('Remove your voice sample?', 'Dot will stop marking your lines as “Me”.', 'Remove', async () => {
      try {
        await removeVoiceSample();
        setState('none');
        setNote(null);
      } catch (e) {
        setNote(`Couldn’t remove: ${e instanceof Error ? e.message : 'try again'}.`);
      }
    });

  return (
    <Glass strong radius={24} style={s.card}>
      <Text style={s.title}>Your voice</Text>
      <Text style={s.body}>
        {state === 'saved'
          ? 'Dot knows your voice and marks your lines as “Me”.'
          : `Record ${SAMPLE_SECONDS} seconds so Dot can tell you apart from the people around you.`}
      </Text>

      {state === 'recording' && (
        <View style={s.readBox}>
          <Text style={s.readLabel}>Read this aloud · {left}s</Text>
          <Text style={s.read}>{READ_ALOUD}</Text>
        </View>
      )}

      <View style={s.row}>
        {state === 'recording' ? (
          <Pressable onPress={() => void finish()} style={({ pressed }) => [s.primary, pressed && s.pressed]}>
            <Text style={s.primaryText}>Done</Text>
          </Pressable>
        ) : (
          <Pressable
            disabled={state === 'loading' || state === 'saving'}
            onPress={() => void start()}
            style={({ pressed }) => [s.primary, (pressed || state === 'saving') && s.pressed]}>
            <Text style={s.primaryText}>{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Record again' : 'Record my voice'}</Text>
          </Pressable>
        )}
        {state === 'saved' && (
          <Pressable onPress={remove} style={({ pressed }) => [s.chip, pressed && s.pressed]}>
            <Text style={s.chipText}>Remove</Text>
          </Pressable>
        )}
      </View>
      {note && <Text style={s.note}>{note}</Text>}
    </Glass>
  );
}

const s = StyleSheet.create({
  card: { padding: 20, gap: 8 },
  title: { color: W.text, fontSize: 17 },
  body: { color: W.muted, fontSize: 14, lineHeight: 20 },
  readBox: { borderRadius: 16, borderWidth: 1, borderColor: W.line, padding: 14, gap: 6, marginTop: 4 },
  readLabel: { color: W.accent, fontFamily: W.mono, fontSize: 11, letterSpacing: 1 },
  read: { color: W.text, fontSize: 16, lineHeight: 23 },
  row: { flexDirection: 'row', gap: 8, marginTop: 4, alignItems: 'center' },
  primary: { borderRadius: 999, backgroundColor: W.accent, paddingVertical: 10, paddingHorizontal: 18 },
  primaryText: { color: W.onAccent, fontSize: 14, fontWeight: '600' },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: W.line, paddingVertical: 9, paddingHorizontal: 14 },
  chipText: { color: W.text, fontSize: 14 },
  pressed: { opacity: 0.6 },
  note: { color: W.muted, fontSize: 13 },
});
