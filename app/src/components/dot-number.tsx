import { View } from 'react-native';

import { W } from '@/constants/weare';

// 5x7 dot-matrix glyphs (rows top to bottom; 1 = lit), the classic LED-matrix size: legible
// even when small. Narrow glyphs (":" ".") are a single column.
const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
  '.': ['0', '0', '0', '0', '0', '0', '1'],
};

/**
 * Numbers drawn as dot-matrix digits (brand signature, like "16.2" in the references).
 * `dot` is the dot diameter; everything scales from it.
 */
export function DotNumber({ value, dot = 4, color = W.text, dim = false }: { value: string | number; dot?: number; color?: string; dim?: boolean }) {
  const gap = Math.max(1, Math.round(dot * 0.35));
  return (
    <View style={{ flexDirection: 'row', gap: dot * 1.2 }} accessible accessibilityLabel={String(value)}>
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
                        opacity: bit === '1' ? (dim ? 0.45 : 1) : 0.06,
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
