import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { W } from '@/constants/weare';

/**
 * A soft fire glow rising from one corner of a card (the warm light in the references).
 * Place as the first child of a card with `overflow: 'hidden'`; content renders on top.
 */
export function FireGlow({ corner = 'topRight', strength = 1 }: { corner?: 'topRight' | 'bottomLeft'; strength?: number }) {
  const [cx, cy] = corner === 'topRight' ? ['100%', '0%'] : ['0%', '100%'];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={`fire-${corner}`} cx={cx} cy={cy} r="90%">
            <Stop offset="0" stopColor={W.amber} stopOpacity={0.55 * strength} />
            <Stop offset="0.35" stopColor={W.glow} stopOpacity={0.7 * strength} />
            <Stop offset="0.75" stopColor={W.glow} stopOpacity={0.12 * strength} />
            <Stop offset="1" stopColor={W.surface} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#fire-${corner})`} />
      </Svg>
    </View>
  );
}
