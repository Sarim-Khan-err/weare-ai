import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { W } from '@/constants/weare';
import {
  askMemory,
  deleteChat,
  listChats,
  loadChat,
  transcribeQuestion,
  type ChatSummary,
  type ChatTurn,
} from '@/lib/ask';
import { useElapsed } from '@/lib/use-elapsed';
import { useRecorder } from '@/lib/use-recorder';

const SUGGESTIONS = ['What happened today?', 'What do I need to do?', 'Who did I talk to?'];

/**
 * Ask: a chat with your own memory, laid out the way chat apps like Claude work —
 * menu (☰) opens a sidebar of recent chats, compose starts a new chat, a centred
 * greeting on a fresh chat, and a composer card with mic + send at the bottom.
 */
export default function Ask() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [chatTitle, setChatTitle] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  // ---- Voice: tap mic, speak, tap stop -> text lands in the composer to review -> user sends.
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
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

  // ---- Sidebar with recent chats.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatsError, setChatsError] = useState<string | null>(null);

  const openDrawer = async () => {
    setDrawerOpen(true);
    setChatsError(null);
    try {
      setChats(await listChats());
    } catch (e) {
      setChatsError(e instanceof Error ? e.message : 'Could not load your chats.');
    }
  };
  const newChat = () => {
    setChatId(null);
    setChatTitle(null);
    setTurns([]);
    setInput('');
    setDrawerOpen(false);
  };
  const openChat = async (chat: ChatSummary) => {
    setDrawerOpen(false);
    setChatId(chat.id);
    setChatTitle(chat.title);
    setTurns([]);
    try {
      setTurns(await loadChat(chat.id));
    } catch (e) {
      setTurns([{ role: 'assistant', content: `Couldn’t open this chat. ${e instanceof Error ? e.message : ''}` }]);
    }
  };
  const removeChat = (chat: ChatSummary) =>
    confirmDelete(chat.title, async () => {
      await deleteChat(chat.id);
      setChats((all) => all.filter((c) => c.id !== chat.id));
      if (chat.id === chatId) newChat();
    });

  // ---- Send.
  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    // The last turn is the streaming answer; replace it as text arrives.
    const setAnswer = (turn: ChatTurn) => setTurns((t) => [...t.slice(0, -1), turn]);
    setTurns((t) => [...t, { role: 'user', content: question }, { role: 'assistant', content: '', streaming: true }]);
    setInput('');
    setBusy(true);
    try {
      const { answer, sources, chatId: savedId } = await askMemory(question, chatId, (soFar) =>
        setAnswer({ role: 'assistant', content: soFar, streaming: true }),
      );
      if (!chatId) setChatTitle(question.length > 60 ? `${question.slice(0, 57).trimEnd()}…` : question);
      setChatId(savedId);
      setAnswer({ role: 'assistant', content: answer, sources });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong.';
      setAnswer({ role: 'assistant', content: `I couldn’t answer that right now. ${msg}` });
    } finally {
      setBusy(false);
    }
  }

  const empty = turns.length === 0;
  const canSend = input.trim().length > 0 && !busy && !rec.isRecording && !transcribing;

  return (
    <SafeAreaView style={s.root}>
      {/* Header: menu · title · new chat */}
      <View style={s.header}>
        <IconButton label="Open chats" onPress={openDrawer}>
          <MenuGlyph />
        </IconButton>
        <Text style={s.headerTitle} numberOfLines={1}>{chatTitle ?? ''}</Text>
        <IconButton label="New chat" onPress={newChat} disabled={empty && !chatId}>
          <ComposeGlyph />
        </IconButton>
      </View>

      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {empty ? (
          <View style={s.welcome}>
            <View style={s.orb}>
              <View style={s.orbCore} />
            </View>
            <Text style={s.greeting}>What would you like to remember?</Text>
            <View style={s.chips}>
              {SUGGESTIONS.map((q) => (
                <Pressable key={q} onPress={() => send(q)} style={({ pressed }) => [s.chip, pressed && s.pressed]}>
                  <Text style={s.chipText}>{q}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <ScrollView
            ref={scroll}
            contentContainerStyle={s.scroll}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
            <View style={s.column}>
              {turns.map((t, i) =>
                t.role === 'user' ? (
                  <View key={i} style={s.userBubble}>
                    <Text style={s.userText}>{t.content}</Text>
                  </View>
                ) : t.streaming && !t.content ? (
                  <View key={i} style={s.thinking}>
                    <ActivityIndicator size="small" color={W.accent} />
                    <Text style={s.thinkingText}>Remembering…</Text>
                  </View>
                ) : (
                  <Answer key={i} turn={t} />
                ),
              )}
            </View>
          </ScrollView>
        )}

        {/* Composer card: text on top, actions below — mic, then send */}
        <View style={s.composerWrap}>
          {(voiceError || rec.error) && <Text style={s.error}>{voiceError ?? rec.error}</Text>}
          <View style={[s.composer, rec.isRecording && s.composerLive]}>
            {rec.isRecording || transcribing ? (
              <View style={s.live}>
                <View style={[s.liveDot, transcribing && s.liveDotIdle]} />
                <Text style={s.liveText}>{transcribing ? 'Transcribing…' : `Listening  ${elapsed}`}</Text>
              </View>
            ) : (
              <TextInput
                ref={inputRef}
                multiline
                value={input}
                onChangeText={setInput}
                onKeyPress={(e) => {
                  // Desktop web: Enter sends, Shift+Enter adds a line. Phones: Enter adds a line.
                  const ev = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                  if (Platform.OS === 'web' && ev.key === 'Enter' && !ev.shiftKey) {
                    (e as unknown as { preventDefault: () => void }).preventDefault();
                    send(input);
                  }
                }}
                placeholder={empty ? 'Ask about your day…' : 'Reply…'}
                placeholderTextColor={W.muted}
                style={s.input}
                editable={!busy}
              />
            )}
            <View style={s.toolbar}>
              <View style={s.flex} />
              <Pressable
                onPress={toggleMic}
                disabled={busy || transcribing}
                hitSlop={6}
                accessibilityLabel={rec.isRecording ? 'Stop recording' : 'Dictate'}
                style={[s.mic, rec.isRecording && s.micLive, (busy || transcribing) && s.off]}>
                {rec.isRecording ? <View style={s.stopSquare} /> : <MicGlyph />}
              </Pressable>
              <Pressable
                onPress={() => send(input)}
                disabled={!canSend}
                hitSlop={6}
                accessibilityLabel="Send"
                style={[s.send, !canSend && s.sendIdle]}>
                <Text style={[s.sendText, !canSend && s.sendTextIdle]}>↑</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      <Sidebar
        open={drawerOpen}
        chats={chats}
        error={chatsError}
        activeId={chatId}
        onClose={() => setDrawerOpen(false)}
        onNew={newChat}
        onOpen={openChat}
        onDelete={removeChat}
      />
    </SafeAreaView>
  );
}

/** One assistant answer: text with citations, its sources, and a Copy action underneath. */
function Answer({ turn }: { turn: ChatTurn }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(turn.content.replace(/\s*[[【]\s*M\d+\s*[\]】]/g, ''));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <View style={s.answer}>
      <Text style={s.answerText}>
        {renderCitations(turn.content)}
        {turn.streaming ? <Text style={s.caret}> ▍</Text> : null}
      </Text>
      {turn.sources && turn.sources.length > 0 && (
        <View style={s.sources}>
          {turn.sources.map((src) => (
            <View key={src.ref} style={s.source}>
              <Text style={s.sourceRef}>{src.ref}</Text>
              <Text style={s.sourceText} numberOfLines={2}>
                <Text style={s.sourceTime}>
                  {new Date(src.happened_at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}
                  {'  '}
                </Text>
                {src.summary ?? ''}
              </Text>
            </View>
          ))}
        </View>
      )}
      {!turn.streaming && <View style={s.actions}>
        <Pressable onPress={copy} hitSlop={8} accessibilityLabel="Copy answer" style={({ pressed }) => [s.action, pressed && s.pressed]}>
          <Text style={s.actionText}>{copied ? '✓ Copied' : 'Copy'}</Text>
        </Pressable>
      </View>}
    </View>
  );
}

/** Slide-in sidebar of recent chats with New chat at the top; tap outside to close. */
function Sidebar(props: {
  open: boolean;
  chats: ChatSummary[];
  error: string | null;
  activeId: string | null;
  onClose: () => void;
  onNew: () => void;
  onOpen: (chat: ChatSummary) => void;
  onDelete: (chat: ChatSummary) => void;
}) {
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(320, width * 0.85);
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(props.open);

  useEffect(() => {
    if (props.open) setMounted(true);
    Animated.timing(progress, {
      toValue: props.open ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => {
      if (finished && !props.open) setMounted(false);
    });
  }, [props.open, progress]);

  if (!mounted) return null;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-panelWidth, 0] });

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={props.onClose} accessibilityLabel="Close chats" />
      </Animated.View>
      <Animated.View style={[s.panel, { width: panelWidth, transform: [{ translateX }] }]}>
        <SafeAreaView style={s.flex} edges={['top', 'bottom', 'left']}>
          <Text style={s.panelBrand}>weare</Text>
          <Pressable onPress={props.onNew} style={({ pressed }) => [s.panelNew, pressed && s.pressed]}>
            <ComposeGlyph />
            <Text style={s.panelNewText}>New chat</Text>
          </Pressable>

          <Text style={s.panelLabel}>Recents</Text>
          <ScrollView contentContainerStyle={s.panelList}>
            {props.error && <Text style={s.error}>{props.error}</Text>}
            {!props.error && props.chats.length === 0 && <Text style={s.panelEmpty}>Your chats will show up here.</Text>}
            {props.chats.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => props.onOpen(c)}
                onLongPress={() => props.onDelete(c)}
                style={({ pressed }) => [s.chatRow, c.id === props.activeId && s.chatRowActive, pressed && s.pressed]}>
                <Text style={s.chatTitle} numberOfLines={1}>{c.title}</Text>
                <Pressable onPress={() => props.onDelete(c)} hitSlop={10} accessibilityLabel={`Delete ${c.title}`}>
                  <Text style={s.chatDelete}>✕</Text>
                </Pressable>
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

function IconButton(props: { label: string; onPress: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      hitSlop={10}
      accessibilityLabel={props.label}
      style={({ pressed }) => [s.iconBtn, props.disabled && s.off, pressed && s.pressed]}>
      {props.children}
    </Pressable>
  );
}

/** Confirm before deleting. Alert is a no-op on web, so use the browser's confirm there. */
function confirmDelete(title: string, onDelete: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`Delete “${title}”? This can’t be undone.`)) onDelete();
    return;
  }
  Alert.alert('Delete chat?', `“${title}” will be deleted. This can’t be undone.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onDelete },
  ]);
}

// ---- Drawn glyphs, so we need no icon library.

function MenuGlyph() {
  return (
    <View style={{ gap: 4 }}>
      <View style={[s.bar, { width: 18 }]} />
      <View style={[s.bar, { width: 12 }]} />
    </View>
  );
}

function ComposeGlyph() {
  return (
    <View style={{ width: 18, height: 18 }}>
      <View style={{ position: 'absolute', left: 0, top: 3, width: 14, height: 14, borderRadius: 4, borderWidth: 1.5, borderColor: W.text }} />
      <View style={{ position: 'absolute', left: 8, top: 0, width: 1.8, height: 11, backgroundColor: W.text, borderRadius: 1, transform: [{ rotate: '45deg' }] }} />
    </View>
  );
}

function MicGlyph() {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 8, height: 12, borderRadius: 4, backgroundColor: W.text }} />
      <View style={{ width: 13, height: 7, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, borderWidth: 1.5, borderTopWidth: 0, borderColor: W.text, marginTop: -4 }} />
      <View style={{ width: 1.5, height: 3, backgroundColor: W.text }} />
    </View>
  );
}

/** Show [M1]-style citations as small accent markers inside the answer. */
function renderCitations(text: string) {
  // Accept [M2] and 【M2】: the streamed text arrives before the server normalises it.
  return text.split(/([[【]\s*M\d+\s*[\]】])/g).map((part, i) => {
    const ref = part.match(/^[[【]\s*(M\d+)\s*[\]】]$/);
    return ref ? (
      <Text key={i} style={s.cite}>{` ${ref[1]}`}</Text>
    ) : (
      part
    );
  });
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: W.bg },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.3 },

  // Header
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  headerTitle: { flex: 1, color: W.text, fontSize: 15, textAlign: 'center' },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 1.8, borderRadius: 1, backgroundColor: W.text },

  // Fresh chat
  welcome: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 18 },
  orb: {
    width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: W.line,
    alignItems: 'center', justifyContent: 'center',
  },
  orbCore: { width: 8, height: 8, borderRadius: 4, backgroundColor: W.accent },
  greeting: { color: W.text, fontSize: 24, fontWeight: '300', textAlign: 'center', maxWidth: 420 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, maxWidth: 520 },
  chip: { borderWidth: 1, borderColor: W.line, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  chipText: { color: W.text, fontSize: 13 },

  // Conversation
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, alignItems: 'center' },
  column: { width: '100%', maxWidth: 680 },
  userBubble: {
    alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: W.surface,
    borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 20,
  },
  userText: { color: W.text, fontSize: 15, lineHeight: 22 },
  answer: { marginBottom: 24, gap: 12 },
  answerText: { color: W.text, fontSize: 16, lineHeight: 25, fontWeight: '300' },
  cite: { color: W.accent, fontFamily: W.mono, fontSize: 11 },
  caret: { color: W.accent },
  sources: { gap: 8, borderLeftWidth: 1, borderLeftColor: W.line, paddingLeft: 12 },
  source: { flexDirection: 'row', gap: 10 },
  sourceRef: { color: W.accent, fontFamily: W.mono, fontSize: 11, width: 22, paddingTop: 2 },
  sourceText: { flex: 1, color: W.muted, fontSize: 13, lineHeight: 19 },
  sourceTime: { color: W.muted, fontFamily: W.mono, fontSize: 11 },
  actions: { flexDirection: 'row', gap: 4 },
  action: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, marginLeft: -8 },
  actionText: { color: W.muted, fontSize: 12 },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  thinkingText: { color: W.muted, fontSize: 14, fontStyle: 'italic' },

  // Composer
  composerWrap: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 96, alignItems: 'center' },
  composer: {
    width: '100%', maxWidth: 680, backgroundColor: W.surface, borderRadius: 24,
    borderWidth: 1, borderColor: W.line, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, gap: 6,
  },
  composerLive: { borderColor: W.accent },
  input: { color: W.text, fontSize: 16, minHeight: 24, maxHeight: 160, paddingVertical: 2 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mic: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  micLive: { backgroundColor: W.accent },
  stopSquare: { width: 11, height: 11, borderRadius: 2, backgroundColor: W.bg },
  send: { width: 34, height: 34, borderRadius: 17, backgroundColor: W.accent, alignItems: 'center', justifyContent: 'center' },
  sendIdle: { backgroundColor: W.line },
  sendText: { color: W.bg, fontSize: 17, fontWeight: '700' },
  sendTextIdle: { color: W.muted },
  live: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 24 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: W.accent },
  liveDotIdle: { backgroundColor: W.muted },
  liveText: { color: W.text, fontSize: 15, fontFamily: W.mono },
  error: { color: '#E5484D', fontSize: 13, marginBottom: 8, width: '100%', maxWidth: 680 },

  // Sidebar
  backdrop: { backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: {
    position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: W.surface,
    borderRightWidth: 1, borderRightColor: W.line, paddingHorizontal: 12,
  },
  panelBrand: { color: W.text, fontSize: 20, fontWeight: '300', letterSpacing: 2, paddingHorizontal: 8, paddingTop: 16, paddingBottom: 18 },
  panelNew: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 12 },
  panelNewText: { color: W.text, fontSize: 15 },
  panelLabel: { color: W.muted, fontSize: 12, paddingHorizontal: 10, marginTop: 20, marginBottom: 6 },
  panelList: { paddingBottom: 24 },
  panelEmpty: { color: W.muted, fontSize: 13, paddingHorizontal: 10 },
  chatRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 10 },
  chatRowActive: { backgroundColor: W.line },
  chatTitle: { flex: 1, color: W.text, fontSize: 14 },
  chatDelete: { color: W.muted, fontSize: 12, paddingHorizontal: 4 },
});
