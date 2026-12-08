import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Switch, Text, View } from 'react-native';

import { Glass } from '@/components/glass';
import { W } from '@/constants/weare';
import { getWifiOnly, pendingCount, setWifiOnly } from '@/lib/outbox';

/** Settings card: "Upload on Wi-Fi only", to save mobile data. Shows how many recordings are waiting. */
export function DataCard() {
  const [on, setOn] = useState(false);
  const [waiting] = useState(pendingCount);

  useEffect(() => {
    getWifiOnly().then(setOn, () => {});
  }, []);

  if (Platform.OS === 'web') return null;

  const toggle = (v: boolean) => {
    setOn(v);
    setWifiOnly(v).catch(() => {});
  };

  return (
    <Glass strong radius={24} style={s.card}>
      <View style={s.row}>
        <View style={s.flex}>
          <Text style={s.title}>Upload on Wi-Fi only</Text>
          <Text style={s.body}>
            Recordings wait on your phone until you’re on Wi-Fi. A full day of talk is about 30–40 MB on mobile data.
          </Text>
        </View>
        <Switch
          value={on}
          onValueChange={toggle}
          accessibilityLabel="Upload on Wi-Fi only"
          trackColor={{ false: W.line, true: W.accent }}
          thumbColor="#FFFFFF"
        />
      </View>
      {waiting > 0 && (
        <Text style={s.note}>
          {waiting} recording{waiting === 1 ? '' : 's'} waiting to upload.
        </Text>
      )}
    </Glass>
  );
}

const s = StyleSheet.create({
  card: { padding: 20, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1, gap: 4 },
  title: { color: W.text, fontSize: 17 },
  body: { color: W.muted, fontSize: 13, lineHeight: 19 },
  note: { color: W.muted, fontSize: 13 },
});
