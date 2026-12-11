import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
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
  type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { confirmDestructive } from '@/lib/confirm';
import { DrawerLabel, DrawerRow, drawerStyles, MenuGlyph, SideDrawer } from '@/components/side-drawer';
import { AuraOrb } from '@/components/aura-orb';
import { ActionsCard } from '@/components/actions-card';
import { Glass, GlassScreen } from '@/components/glass';
import { emberGlow, softShadow, tabBarSpace, W, webTopSpace } from '@/constants/weare';
import {
  askMemory,
  deleteChat,
  listChats,
  loadChat,
  transcribeQuestion,
  type ChatSummary,
  type ChatTurn,
} from '@/lib/ask';
import { splitCitations, stripCitations } from '@/lib/citations';
import { syncReminders } from '@/lib/reminders';
import { useElapsed } from '@/lib/use-elapsed';
import { useRecorder } from '@/lib/use-recorder';

const SUGGESTIONS = ['What did I promise?', 'What do I need to do?', 'Who did I talk to?', 'Email someone…'];
/** Chips that start a request instead of asking: they fill the box so the owner finishes the sentence. */
const STARTERS: Record<string, string> = { 'Email someone…': 'Email ' };

/**
 * Ask: a chat with your own memory, laid out the way chat apps like Claude work —
 * menu (☰) opens a sidebar of recent chats, compose starts a new chat, a centred
 * greeting on a fresh chat, and a composer card with mic + send at the bottom.
 */
/** Web draws its own square focus ring; the composer already glows when focused. */
const noOutline = { outlineStyle: 'none' } as unknown as TextStyle;

export default function Ask() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [chatTitle, setChatTitle] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);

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
    setDrafts([]);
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

  const [drafts, setDrafts] = useState<string[]>([]); // ids Ask drafted in this chat

  // ---- Send.
  async function send(text: string, fresh = false) {
    const cid = fresh ? null : chatId;
    const question = text.trim();
    if (!question || busy) return;
    // The last turn is the streaming answer; replace it as text arrives.
    const setAnswer = (turn: ChatTurn) => setTurns((t) => [...t.slice(0, -1), turn]);
    setTurns((t) => [...t, { role: 'user', content: question }, { role: 'assistant', content: '', streaming: true }]);
    setInput('');
    setBusy(true);
    try {
      const { answer, sources, chatId: savedId, drafted, tasksAdded } = await askMemory(question, cid, (soFar) =>
        setAnswer({ role: 'assistant', content: soFar, streaming: true }),
      );
      if (!cid) setChatTitle(question.length > 60 ? `${question.slice(0, 57).trimEnd()}…` : question);
      setChatId(savedId);
      setAnswer({ role: 'assistant', content: answer, sources });
      if (drafted.length) setDrafts((all) => [...all, ...drafted]); // show the approve card under the reply
      if (tasksAdded) syncReminders(); // a typed "remind me" rings on time
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong.';
      setAnswer({ role: 'assistant', content: `I couldn’t answer that right now. ${msg}` });
    } finally {
      setBusy(false);
    }
  }

  // Opened from a tile on Today with a question: start a fresh chat and ask it.
  const { q } = useLocalSearchParams<{ q?: string }>();
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!q || asked.current === q || busy) return;
    asked.current = q;
    newChat();
    send(q, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const empty = turns.length === 0;
  const canSend = input.trim().length > 0 && !busy && !rec.isRecording && !transcribing;

  return (
    <GlassScreen light="bottom">
    <SafeAreaView style={[s.root, { paddingTop: webTopSpace }]} edges={['top']}>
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
            <AuraOrb size={150} />
            <Text style={s.greeting}>What would you like to remember?</Text>
            <View style={s.chips}>
              {SUGGESTIONS.map((q) => (
                <Pressable
                  key={q}
                  onPress={() => (STARTERS[q] ? (setInput(STARTERS[q]), inputRef.current?.focus()) : send(q))}
                  style={({ pressed }) => [s.chipWrap, pressed && s.pressed]}>
                  <Glass radius={999} style={s.chip}><Text style={s.chipText}>{q}</Text></Glass>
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
              {drafts.length > 0 && <ActionsCard key={drafts.join()} only={drafts} />}
            </View>
          </ScrollView>
        )}

        {/* Composer card: text on top, actions below — mic, then send */}
        <View style={s.composerWrap}>
          {(voiceError || rec.error) && <Text style={s.error}>{voiceError ?? rec.error}</Text>}
          <Glass strong style={[s.composer, (focused || rec.isRecording) && [s.composerLive, emberGlow]]}>
            {rec.isRecording || transcribing ? (
              <View style={s.live}>
                <View style={[s.liveDot, transcribing && s.liveDotIdle]} />
                <Text style={s.liveText}>{transcribing ? 'Transcribing…' : `Listening  ${elapsed}`}</Text>
              </View>
            ) : (
              <TextInput
                ref={inputRef}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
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
                underlineColorAndroid="transparent"
                style={[s.input, noOutline]}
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
          </Glass>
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
    </GlassScreen>
  );
}

/** One assistant answer: text with citations, its sources, and a Copy action underneath. */
function Answer({ turn }: { turn: ChatTurn }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(stripCitations(turn.content));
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
              <Text style={s.sourceRef} numberOfLines={1}>{src.ref}</Text>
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

/** Recent chats in the shared sidebar, with New chat at the top. */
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
  return (
    <SideDrawer open={props.open} onClose={props.onClose}>
      <Pressable onPress={props.onNew} style={({ pressed }) => [s.panelNew, pressed && s.pressed]}>
        <ComposeGlyph />
        <Text style={s.panelNewText}>New chat</Text>
      </Pressable>
      <DrawerLabel>Recents</DrawerLabel>
      <ScrollView contentContainerStyle={drawerStyles.list}>
        {props.error && <Text style={drawerStyles.error}>{props.error}</Text>}
        {!props.error && props.chats.length === 0 && <Text style={drawerStyles.empty}>Your chats will show up here.</Text>}
        {props.chats.map((c) => (
          <DrawerRow
            key={c.id}
            label={c.title}
            active={c.id === props.activeId}
            onPress={() => props.onOpen(c)}
            onLongPress={() => props.onDelete(c)}
            trailing={
              <Pressable onPress={() => props.onDelete(c)} hitSlop={10} accessibilityLabel={`Delete ${c.title}`}>
                <Text style={s.chatDelete}>✕</Text>
              </Pressable>
            }
          />
        ))}
      </ScrollView>
    </SideDrawer>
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

function confirmDelete(title: string, onDelete: () => void) {
  confirmDestructive('Delete chat?', `“${title}” will be deleted. This can’t be undone.`, 'Delete', onDelete);
}

// ---- Drawn glyphs, so we need no icon library.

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

/** Show citations as small accent markers inside the answer. */
function renderCitations(text: string) {
  return splitCitations(text).map((part, i) =>
    part.kind === 'cite' ? <Text key={i} style={s.cite}>{` ${part.ref}`}</Text>
    : part.kind === 'bold' ? <Text key={i} style={s.bold}>{part.text}</Text>
    : part.text,
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.3 },

  // Header
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  headerTitle: { flex: 1, color: W.text, fontSize: 15, textAlign: 'center' },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },

  // Fresh chat
  welcome: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 18 },
  greeting: { color: W.text, fontSize: 28, fontWeight: '200', textAlign: 'center', maxWidth: 420, letterSpacing: -0.3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, maxWidth: 520 },
  chipWrap: { borderRadius: 999 },
  chip: { paddingVertical: 10, paddingHorizontal: 16 },
  chipText: { color: W.text, fontSize: 13 },

  // Conversation
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, alignItems: 'center' },
  column: { width: '100%', maxWidth: 680 },
  userBubble: {
    alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: 'rgba(28,21,16,0.06)',
    borderRadius: 22, paddingVertical: 11, paddingHorizontal: 16, marginBottom: 20,
  },
  userText: { color: W.text, fontSize: 15, lineHeight: 22 },
  answer: { marginBottom: 24, gap: 12 },
  answerText: { color: W.text, fontSize: 17, lineHeight: 26, fontWeight: '300' },
  bold: { fontWeight: '500' },
  cite: { color: W.accent, fontFamily: W.mono, fontSize: 11 },
  caret: { color: W.accent },
  sources: { gap: 8, borderLeftWidth: 2, borderLeftColor: W.glow, paddingLeft: 12 },
  source: { flexDirection: 'row', gap: 10 },
  sourceRef: { color: W.accent, fontFamily: W.mono, fontSize: 11, width: 34, paddingTop: 2 },
  sourceText: { flex: 1, color: W.muted, fontSize: 13, lineHeight: 19 },
  sourceTime: { color: W.muted, fontFamily: W.mono, fontSize: 11 },
  actions: { flexDirection: 'row', gap: 4 },
  action: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, marginLeft: -8 },
  actionText: { color: W.muted, fontSize: 12 },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  thinkingText: { color: W.muted, fontSize: 14, fontStyle: 'italic' },

  // Composer
  composerWrap: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: tabBarSpace, alignItems: 'center' },
  composer: {
    width: '100%', maxWidth: 680, borderRadius: 28,
    borderColor: W.line, ...softShadow,
    paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10, gap: 6,
  },
  composerLive: { borderColor: W.glow },
  input: { color: W.text, fontSize: 16, minHeight: 24, maxHeight: 160, paddingVertical: 2, backgroundColor: 'transparent' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mic: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  micLive: { backgroundColor: W.flame },
  stopSquare: { width: 11, height: 11, borderRadius: 2, backgroundColor: W.onAccent },
  send: { width: 36, height: 36, borderRadius: 18, backgroundColor: W.text, alignItems: 'center', justifyContent: 'center' },
  sendIdle: { backgroundColor: W.line },
  sendText: { color: W.onAccent, fontSize: 17, fontWeight: '700' },
  sendTextIdle: { color: W.muted },
  live: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 24 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: W.flame },
  liveDotIdle: { backgroundColor: W.muted },
  liveText: { color: W.text, fontSize: 15, fontFamily: W.mono },
  error: { color: W.danger, fontSize: 13, marginBottom: 8, width: '100%', maxWidth: 680 },

  // Sidebar
  panelNew: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 999, backgroundColor: W.glow },
  panelNewText: { color: W.text, fontSize: 15 },
  chatDelete: { color: W.muted, fontSize: 12, paddingHorizontal: 4 },
});
