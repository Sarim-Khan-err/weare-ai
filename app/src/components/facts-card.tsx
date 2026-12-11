import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/components/glass';
import { W } from '@/constants/weare';
import { keepFact, loadFacts, removeFact, type Fact } from '@/lib/facts';

/**
 * What Dot knows about you, learned only from your own words. On Today: the newly learned ones, to keep
 * or remove (like "Memory updated" in a chatbot). In Settings: everything, to remove.
 */
export function FactsCard({ review = false }: { review?: boolean }) {
  const [facts, setFacts] = useState<Fact[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadFacts(review).then(setFacts).catch(() => setFacts([]));
    }, [review]),
  );

  if (!facts || (review && !facts.length)) return null;

  const drop = (id: string) => setFacts((all) => (all ?? []).filter((f) => f.id !== id));
  const keep = (f: Fact) => {
    if (review) drop(f.id);
    else setFacts((all) => (all ?? []).map((x) => (x.id === f.id ? { ...x, status: 'kept' } : x)));
    keepFact(f.id).catch(() => {});
  };
  const remove = (f: Fact) => {
    drop(f.id);
    removeFact(f.id).catch(() => {});
  };

  return (
    <Glass strong radius={24} style={s.card}>
      <Text style={s.label}>{review ? 'DOT LEARNED' : 'WHAT DOT KNOWS'}</Text>
      {!facts.length && <Text style={s.empty}>Nothing yet. When you mention things about yourself, like your routine or who people are, Dot remembers them here.</Text>}
      {facts.map((f) => (
        <View key={f.id} style={s.row}>
          <Text style={s.text}>{f.text}</Text>
          {(review || f.status === 'new') && (
            <Pressable accessibilityRole="button" accessibilityLabel={`Keep: ${f.text}`} hitSlop={8} onPress={() => keep(f)}>
              <Text style={s.keep}>Keep</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove: ${f.text}`} hitSlop={8} onPress={() => remove(f)}>
            <Text style={s.remove}>Remove</Text>
          </Pressable>
        </View>
      ))}
      {review && <Text style={s.hint}>Only from your own words. Dot uses these when you ask it things.</Text>}
    </Glass>
  );
}

const s = StyleSheet.create({
  card: { padding: 20, gap: 12 },
  label: { color: W.muted, fontFamily: W.mono, fontSize: 10, letterSpacing: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  text: { flex: 1, color: W.text, fontSize: 15, lineHeight: 21 },
  keep: { color: W.accent, fontSize: 14, fontWeight: '600' },
  remove: { color: W.muted, fontSize: 14 },
  empty: { color: W.muted, fontSize: 14, lineHeight: 20 },
  hint: { color: W.muted, fontSize: 12 },
});
