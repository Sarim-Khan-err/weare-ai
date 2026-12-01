import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CAPTURE_MODES, useCaptureMode } from '@/lib/capture-mode';
import { processSegment, uploadSegment } from '@/lib/segments';
import { useRecorder } from '@/lib/use-recorder';
import { W } from '@/constants/weare';

export default function Home() {
  const { mode } = useCaptureMode();
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const rec = useRecorder((uri, start, end) => {
    const secs = Math.round((end.getTime() - start.getTime()) / 1000);
    setLastSaved(`${secs}s captured · saving…`);
    uploadSegment(uri, start, end, mode)
      .then((id) => {
        setLastSaved(`${secs}s saved · see it in Today`);
        processSegment(id).catch(() => {}); // status is tracked on the row; Today shows failures
      })
      .catch((e) => setLastSaved(`Not saved: ${e instanceof Error ? e.message : 'upload failed'}`));
  });
  const { stop } = rec;
  // Changing capture mode ends any recording from the previous mode.
  useEffect(() => {
    stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  const elapsed = useElapsed(rec.startedAt);
  const info = CAPTURE_MODES.find((m) => m.id === mode)!;

  const label =
    mode === 'push_to_talk'
      ? rec.isRecording ? 'Listening' : 'Hold to talk'
      : mode === 'always_on'
        ? 'Background service · coming next'
        : rec.isRecording ? 'Tap to stop' : 'Tap to start';

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <Text style={s.brand}>weare</Text>
        <Text style={s.mode}>{info.title.toUpperCase()}</Text>
      </View>

      <View style={s.center}>
        <Pressable
          disabled={mode === 'always_on'}
          onPress={mode === 'manual' ? () => (rec.isRecording ? rec.stop() : rec.start()) : undefined}
          onPressIn={mode === 'push_to_talk' ? rec.start : undefined}
          onPressOut={mode === 'push_to_talk' ? rec.stop : undefined}
          style={[s.orb, rec.isRecording && s.orbOn, mode === 'always_on' && s.orbDim]}>
          <View style={[s.core, rec.isRecording && s.coreOn]} />
        </Pressable>
        <Text style={s.label}>{label}</Text>
        <Text style={s.timer}>{rec.isRecording ? elapsed : ' '}</Text>
        {rec.error && <Text style={s.error}>{rec.error}</Text>}
        {lastSaved && !rec.isRecording && <Text style={s.sub}>{lastSaved}</Text>}
      </View>

      <Text style={s.footer}>{info.hint}</Text>
    </SafeAreaView>
  );
}

function useElapsed(since: Date | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [since]);
  if (!since) return '';
  const s = Math.floor((Date.now() - since.getTime()) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: W.bg, paddingHorizontal: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12 },
  brand: { color: W.text, fontSize: 20, fontWeight: '300', letterSpacing: 2 },
  mode: { color: W.accent, fontFamily: W.mono, fontSize: 11, letterSpacing: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  orb: {
    width: 180, height: 180, borderRadius: 90, borderWidth: 1, borderColor: W.line,
    alignItems: 'center', justifyContent: 'center',
  },
  orbOn: { borderColor: W.accent },
  orbDim: { opacity: 0.4 },
  core: { width: 14, height: 14, borderRadius: 7, backgroundColor: W.muted },
  coreOn: { width: 22, height: 22, borderRadius: 11, backgroundColor: W.accent },
  label: { color: W.text, fontSize: 15, fontWeight: '300', marginTop: 8 },
  timer: { color: W.muted, fontFamily: W.mono, fontSize: 13 },
  sub: { color: W.muted, fontSize: 12 },
  error: { color: '#E5484D', fontSize: 13, textAlign: 'center' },
  footer: { color: W.muted, fontSize: 12, textAlign: 'center', paddingBottom: 110 },
});
