import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { W } from '@/constants/weare';

/**
 * The Weare aura: a soft fire sphere with a peach halo and a magenta/violet rim
 * (brand/README.md). `active` makes it breathe and glow brighter, e.g. while recording.
 */
export function AuraOrb({ size = 200, active = false, style }: { size?: number; active?: boolean; style?: ViewStyle }) {
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active) {
      Animated.timing(pulse, { toValue: 0, duration: 400, useNativeDriver: Platform.OS !== 'web' }).start();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 0.35, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  const haloOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
  const r = size / 2;

  return (
    <View style={[{ width: size, height: size }, style]} pointerEvents="none">
      {/* Halo: wide, soft peach glow behind the sphere */}
      <Animated.View style={{ position: 'absolute', inset: 0, opacity: haloOpacity, transform: [{ scale }] }}>
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
              <Stop offset="0.45" stopColor={W.glow} stopOpacity="0.9" />
              <Stop offset="0.75" stopColor={W.glow} stopOpacity="0.35" />
              <Stop offset="1" stopColor={W.glow} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={r} cy={r} r={r} fill="url(#halo)" />
        </Svg>
      </Animated.View>

      {/* Sphere: amber-lit core, ember body, violet/magenta rim on one side */}
      <Animated.View style={{ position: 'absolute', inset: size * 0.18, transform: [{ scale }] }}>
        <Svg width={size * 0.64} height={size * 0.64}>
          <Defs>
            <RadialGradient id="core" cx="38%" cy="40%" r="70%" fx="34%" fy="36%">
              <Stop offset="0" stopColor="#FFC27A" />
              <Stop offset="0.35" stopColor={W.amber} />
              <Stop offset="0.62" stopColor={W.accent} />
              <Stop offset="0.82" stopColor={W.flame} />
              <Stop offset="1" stopColor={W.auraPink} />
            </RadialGradient>
            <RadialGradient id="rim" cx="78%" cy="70%" r="45%">
              <Stop offset="0" stopColor={W.auraViolet} stopOpacity="0.75" />
              <Stop offset="1" stopColor={W.auraViolet} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="edge" cx="50%" cy="50%" r="50%">
              <Stop offset="0.82" stopColor="#FFFFFF" stopOpacity="0" />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.45" />
            </RadialGradient>
          </Defs>
          <Circle cx={size * 0.32} cy={size * 0.32} r={size * 0.32} fill="url(#core)" />
          <Circle cx={size * 0.32} cy={size * 0.32} r={size * 0.32} fill="url(#rim)" />
          <Circle cx={size * 0.32} cy={size * 0.32} r={size * 0.32} fill="url(#edge)" />
        </Svg>
      </Animated.View>
    </View>
  );
}
