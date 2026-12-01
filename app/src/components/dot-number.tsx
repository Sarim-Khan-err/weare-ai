import { View } from 'react-native';

import { W } from '@/constants/weare';

// 3x5 dot-matrix glyphs (rows top to bottom; 1 = lit). Enough for stats and timers.
const GLYPHS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  ':': ['0', '1', '0', '1', '0'],
  '.': ['0', '0', '0', '0', '1'],
};

/**
 * Numbers drawn as dot-matrix digits (brand signature, like "16.2" in the references).
 * `dot` is the dot diameter; everything scales from it.
 */
export function DotNumber({ value, dot = 4, color = W.text, dim = false }: { value: string | number; dot?: number; color?: string; dim?: boolean }) {
  const gap = Math.max(1, Math.round(dot * 0.45));
  return (
    <View style={{ flexDirection: 'row', gap: dot * 1.4 }} accessible accessibilityLabel={String(value)}>
      {String(value)
        .split('')
        .map((ch, i) => {
          const rows = GLYPHS[ch];
          if (!rows) return <View key={i} style={{ width: dot * 2 }} />;
          return (
            <View key={i} style={{ gap }}>
              {rows.map((row, r) => (
                <View key={r} style={{ flexDirection: 'row', gap }}>
                  {row.split('').map((bit, c) => (
                    <View
                      key={c}
                      style={{
                        width: dot,
                        height: dot,
                        borderRadius: dot / 2,
                        backgroundColor: color,
                        opacity: bit === '1' ? (dim ? 0.45 : 1) : 0.08,
                      }}
                    />
                  ))}
                </View>
              ))}
            </View>
          );
        })}
    </View>
  );
}
