import { useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { W } from '@/constants/weare';
import { askMemory, transcribeQuestion, type ChatTurn } from '@/lib/ask';
import { useElapsed } from '@/lib/use-elapsed';
import { useRecorder } from '@/lib/use-recorder';

const SUGGESTIONS = ['What happened today?', 'What do I need to do?', 'Who did I talk to, and what did they say?'];

export default function Ask() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  // Voice ask: tap mic, speak, tap stop -> Whisper -> text lands in the box to review/edit -> user sends.
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const rec = useRecorder(async (uri) => {
    setTranscribing(true);
    try {
      const text = await transcribeQuestion(uri);
      if (text) {
        setInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
        setTimeout(() => inputRef.current?.focus(), 0);
      } else setVoiceError('I didn’t catch that. Try again a little closer.');
    } catch (e) {
      setVoiceError(e instanceof Error ? e.message : 'Could not hear the question.');
    } finally {
      setTranscribing(false);
    }
  });
  const toggleMic = () => {
    setVoiceError(null);
    if (rec.isRecording) rec.stop();
    else rec.start();
  };
  const elapsed = useElapsed(rec.startedAt);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const history = turns;
    setTurns([...history, { role: 'user', content: question }]);
    setInput('');
    setBusy(true);
    try {
      const { answer, sources } = await askMemory(question, history);
      setTurns((t) => [...t, { role: 'assistant', content: answer, sources }]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong.';
      setTurns((t) => [...t, { role: 'assistant', content: `I couldn’t answer that right now. ${msg}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.root}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={s.scroll}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          <View style={s.column}>
            <Text style={s.kicker}>ASK YOUR MEMORY</Text>
            <Text style={s.title}>Ask</Text>

            {turns.length === 0 && (
              <View style={s.suggestions}>
                {SUGGESTIONS.map((q) => (
                  <Pressable key={q} onPress={() => send(q)} style={({ pressed }) => [s.suggestion, pressed && s.pressed]}>
                    <Text style={s.suggestionText}>{q}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {turns.map((t, i) =>
              t.role === 'user' ? (
                <View key={i} style={s.userBubble}>
                  <Text style={s.userText}>{t.content}</Text>
                </View>
              ) : (
                <View key={i} style={s.answer}>
                  <Text style={s.answerText}>{renderCitations(t.content)}</Text>
                  {t.sources && t.sources.length > 0 && (
                    <View style={s.sources}>
                      {t.sources.map((src) => (
                        <View key={src.ref} style={s.source}>
                          <Text style={s.sourceRef}>{src.ref}</Text>
                          <Text style={s.sourceText} numberOfLines={2}>
                            <Text style={s.sourceTime}>
                              {new Date(src.happened_at).toLocaleString(undefined, {
                                weekday: 'short', hour: 'numeric', minute: '2-digit',
                              })}
                              {'  '}
                            </Text>
                            {src.summary ?? ''}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ),
            )}

            {busy && (
              <View style={s.thinking}>
                <ActivityIndicator size="small" color={W.accent} />
                <Text style={s.thinkingText}>Remembering…</Text>
              </View>
            )}
          </View>
        </ScrollView>

        <View style={s.inputBar}>
          {(voiceError || rec.error) && <Text style={s.voiceError}>{voiceError ?? rec.error}</Text>}
          <View style={[s.inputRow, rec.isRecording && s.inputRowLive]}>
            {rec.isRecording || transcribing ? (
              <View style={s.live}>
                <View style={[s.liveDot, transcribing && s.liveDotIdle]} />
                <Text style={s.liveText}>{transcribing ? 'Hearing your question…' : `Listening  ${elapsed}`}</Text>
              </View>
            ) : (
              <TextInput
                ref={inputRef}
                multiline
                submitBehavior="submit"
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => send(input)}
                placeholder="Ask about your day…"
                placeholderTextColor={W.muted}
                style={s.input}
                returnKeyType="send"
                editable={!busy}
              />
            )}

            <Pressable
              onPress={toggleMic}
              disabled={busy || transcribing}
              accessibilityLabel={rec.isRecording ? 'Stop recording' : 'Speak your question'}
              style={[s.mic, rec.isRecording && s.micLive, (busy || transcribing) && s.sendOff]}>
              {rec.isRecording ? <View style={s.stopSquare} /> : <MicGlyph />}
            </Pressable>
            {input.trim() && !rec.isRecording && !transcribing ? (
              <Pressable
                onPress={() => send(input)}
                disabled={busy}
                accessibilityLabel="Send"
                style={[s.send, busy && s.sendOff]}>
                <Text style={s.sendText}>↑</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** A simple drawn microphone, so we need no icon library. */
function MicGlyph() {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 8, height: 13, borderRadius: 4, backgroundColor: W.text }} />
      <View style={{ width: 14, height: 7, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, borderWidth: 1.5, borderTopWidth: 0, borderColor: W.text, marginTop: -4 }} />
      <View style={{ width: 1.5, height: 3, backgroundColor: W.text }} />
    </View>
  );
}

/** Show [M1]-style citations as small accent markers inside the answer. */
function renderCitations(text: string) {
  return text.split(/(\[M\d+\])/g).map((part, i) =>
    /^\[M\d+\]$/.test(part) ? (
      <Text key={i} style={s.cite}>{` ${part.slice(1, -1)}`}</Text>
    ) : (
      part
    ),
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: W.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24, alignItems: 'center' },
  column: { width: '100%', maxWidth: 620 },

  kicker: { color: W.accent, fontFamily: W.mono, fontSize: 11, letterSpacing: 2 },
  title: { color: W.text, fontSize: 32, fontWeight: '200', marginTop: 4, marginBottom: 24 },

  suggestions: { gap: 10 },
  suggestion: { borderWidth: 1, borderColor: W.line, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16 },
  suggestionText: { color: W.text, fontSize: 15, fontWeight: '300' },
  pressed: { opacity: 0.6 },

  userBubble: {
    alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: W.surface,
    borderRadius: 18, borderBottomRightRadius: 6, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 18,
  },
  userText: { color: W.text, fontSize: 15, lineHeight: 21 },

  answer: { marginBottom: 26, gap: 12 },
  answerText: { color: W.text, fontSize: 16, lineHeight: 25, fontWeight: '300' },
  cite: { color: W.accent, fontFamily: W.mono, fontSize: 11 },

  sources: { gap: 8, borderLeftWidth: 1, borderLeftColor: W.line, paddingLeft: 12 },
  source: { flexDirection: 'row', gap: 10 },
  sourceRef: { color: W.accent, fontFamily: W.mono, fontSize: 11, width: 22, paddingTop: 2 },
  sourceText: { flex: 1, color: W.muted, fontSize: 13, lineHeight: 19 },
  sourceTime: { color: W.muted, fontFamily: W.mono, fontSize: 11 },

  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  thinkingText: { color: W.muted, fontSize: 14, fontStyle: 'italic' },

  inputBar: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 100, alignItems: 'center' },
  inputRow: {
    width: '100%', maxWidth: 620, flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: W.surface, borderRadius: 22, paddingLeft: 18, paddingRight: 6, paddingVertical: 6,
  },
  input: { flex: 1, color: W.text, fontSize: 15, paddingVertical: 8, maxHeight: 120 },
  send: { width: 36, height: 36, borderRadius: 18, backgroundColor: W.accent, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.3 },
  sendText: { color: W.bg, fontSize: 18, fontWeight: '600' },

  inputRowLive: { borderWidth: 1, borderColor: W.accent },
  mic: { width: 36, height: 36, borderRadius: 18, backgroundColor: W.line, alignItems: 'center', justifyContent: 'center' },
  micLive: { backgroundColor: W.accent },
  stopSquare: { width: 12, height: 12, borderRadius: 3, backgroundColor: W.bg },
  live: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: W.accent },
  liveDotIdle: { backgroundColor: W.muted },
  liveText: { color: W.text, fontSize: 15, fontFamily: W.mono },
  voiceError: { color: '#E5484D', fontSize: 13, marginBottom: 8, width: '100%', maxWidth: 620 },
});
