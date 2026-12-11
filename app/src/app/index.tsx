import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuraOrb } from '@/components/aura-orb';
import { DotNumber } from '@/components/dot-number';
import { Glass, GlassScreen } from '@/components/glass';
import { emberGlow, tabBarSpace, W, webTopSpace } from '@/constants/weare';
import { useAlwaysOn } from '@/lib/always-on';
import { CAPTURE_MODES, useCaptureMode } from '@/lib/capture-mode';
import { saveRecording } from '@/lib/outbox';
import { useElapsed } from '@/lib/use-elapsed';
import { useRecorder } from '@/lib/use-recorder';

export default function Capture() {
  const { mode } = useCaptureMode();
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const rec = useRecorder((uri, start, end) => {
    const secs = Math.round((end.getTime() - start.getTime()) / 1000);
    setLastSaved(`${secs}s captured · saving…`);
    saveRecording(uri, start, end, mode)
      .then((r) =>
        setLastSaved(
          r.status === 'saved'
            ? `${secs}s saved · see it in Today`
            : `${secs}s kept on your phone · uploads when you're back online`,
        ),
      )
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

  const always = useAlwaysOn();
  const isAlways = mode === 'always_on';
  const unavailable = isAlways && Platform.OS === 'web'; // background listening needs the phone app
  const paused = isAlways && always.on && always.pausedUntil !== null;
  const live = isAlways ? always.on && !paused : rec.isRecording;
  // Always-on: pause for a while (comes back by itself) or turn off. Paused: resume now.
  const askPause = () =>
    Alert.alert('Pause listening?', 'Nothing is kept while paused. People nearby can also say “don’t record me”.', [
      { text: '15 minutes', onPress: () => always.pauseFor(15) },
      { text: '1 hour', onPress: () => always.pauseFor(60) },
      { text: 'Until I turn it on', onPress: () => always.setOn(false) },
    ], { cancelable: true });
  const toggle = isAlways
    ? () => (paused ? always.resume() : always.on ? (Platform.OS === 'web' ? always.setOn(false) : askPause()) : always.setOn(true))
    : () => (live ? rec.stop() : rec.start());
  // Session: tap to start/stop. Hold to talk: press and hold.
  const press =
    mode === 'push_to_talk' && !isAlways
      ? { onPressIn: rec.start, onPressOut: rec.stop }
      : { onPress: toggle };

  const buttonLabel = unavailable
    ? 'Always on works in the phone app'
    : isAlways
      ? paused ? 'Resume listening' : live ? 'Pause listening' : 'Turn on listening'
      : mode === 'push_to_talk'
      ? live ? 'Listening… release to save' : 'Hold to talk'
      : live ? 'Stop & save' : 'Start listening';

  return (
    <GlassScreen light="center">
    <SafeAreaView style={[s.root, { paddingTop: webTopSpace }]} edges={['top']}>
      <View style={s.header}>
        <Text style={s.brand}>dot</Text>
        <Pressable onPress={() => router.navigate('/settings')} accessibilityLabel={`Listening mode: ${info.title}. Change`}>
          <Glass radius={999} style={s.modePill}>
            <View style={[s.modeDot, live && s.modeDotLive]} />
            <Text style={s.modeText}>{info.title}</Text>
          </Glass>
        </Pressable>
      </View>

      <View style={s.center}>
        <Pressable disabled={unavailable} {...press} accessibilityLabel={buttonLabel} style={unavailable && s.dim}>
          <AuraOrb size={280} active={isAlways ? always.hearing : live} />
        </Pressable>

        <View style={s.readout}>
          {paused && always.pausedUntil !== null && (
            <Text style={s.status}>
              {`Paused · back at ${new Date(always.pausedUntil).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`}
            </Text>
          )}
          {isAlways && always.running && !paused && (
            <Text style={s.status}>
              {always.hearing ? 'Hearing you' : 'Listening'}
              {always.saved > 0 ? `  ·  ${always.saved} saved` : ''}
            </Text>
          )}
          {!isAlways && live && (
            <>
              <DotNumber value={elapsed || '00:00'} dot={4.5} />
              <Ruler />
            </>
          )}
        </View>
      </View>

      <View style={s.bottom}>
        {(isAlways ? always.error : rec.error) && <Text style={s.error}>{isAlways ? always.error : rec.error}</Text>}
        {lastSaved && !live && (
          <Glass radius={999} style={s.toast}>
            <Text style={s.toastText}>{lastSaved}</Text>
          </Glass>
        )}
        <Pressable
          disabled={unavailable}
          {...press}
          style={({ pressed }) => [s.action, live && [s.actionLive, emberGlow], unavailable && s.dim, pressed && s.pressed]}>
          {live && <View style={s.liveDot} />}
          <Text style={s.actionText}>{buttonLabel}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
    </GlassScreen>
  );
}

/** Fine tick ruler under the timer (brand signature from the references). */
function Ruler() {
  return (
    <View style={s.ruler}>
      {Array.from({ length: 33 }, (_, i) => (
        <View key={i} style={[s.tick, i % 4 === 0 && s.tickTall, i === 16 && s.tickNow]} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 24 },
  dim: { opacity: 0.45 },
  pressed: { opacity: 0.85 },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12 },
  brand: { color: W.text, fontSize: 22, fontWeight: '300', letterSpacing: 4 },
  modePill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 14 },
  modeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: W.muted },
  modeDotLive: { backgroundColor: W.flame },
  modeText: { color: W.text, fontSize: 13 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  readout: { minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 14 },

  ruler: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 16 },
  tick: { width: 1.5, height: 7, borderRadius: 1, backgroundColor: W.line },
  tickTall: { height: 11, backgroundColor: W.muted, opacity: 0.5 },
  tickNow: { height: 16, width: 2, backgroundColor: W.accent, opacity: 1 },

  bottom: { gap: 14, paddingBottom: tabBarSpace, alignItems: 'center' },
  action: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    alignSelf: 'stretch', backgroundColor: W.text, borderRadius: 999, paddingVertical: 18,
  },
  actionLive: { backgroundColor: W.accent },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: W.onAccent },
  actionText: { color: W.onAccent, fontSize: 16, fontWeight: '500' },
  status: { color: W.muted, fontSize: 14, letterSpacing: 0.3 },
  toast: { paddingVertical: 9, paddingHorizontal: 16 },
  toastText: { color: W.text, fontSize: 13 },
  error: { color: W.danger, fontSize: 13, textAlign: 'center' },
});
