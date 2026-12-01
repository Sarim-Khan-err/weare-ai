import { useEffect, useId, useState } from 'react';
import { Animated, Easing, Platform, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import { W } from '@/constants/weare';

const native = Platform.OS !== 'web';

/** A soft colour blob: a radial gradient that fades to nothing. */
function Blob({ id: rawId, uid, cx, cy, r, color, opacity = 1 }: { id: string; uid: string; cx: number; cy: number; r: number; color: string; opacity?: number }) {
  const id = `${uid}-${rawId}`;
  return (
    <>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="0.55" stopColor={color} stopOpacity={opacity * 0.55} />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx={cx} cy={cy} r={r} fill={`url(#${id})`} />
    </>
  );
}

/**
 * The Weare aura: a frosted-glass sphere holding slow, fluid fire (ember, amber, char, glow).
 * The fire drifts all the time; `active` makes it move faster, breathe and glow brighter.
 */
export function AuraOrb({ size = 200, active = false, style }: { size?: number; active?: boolean; style?: ViewStyle }) {
  const uid = useId().replace(/:/g, '');
  const [pulse] = useState(() => new Animated.Value(0));
  const [spin] = useState(() => new Animated.Value(0));

  useEffect(() => {
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: active ? 7000 : 22000, easing: Easing.linear, useNativeDriver: native }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, spin]);

  useEffect(() => {
    if (!active) {
      Animated.timing(pulse, { toValue: 0, duration: 400, useNativeDriver: native }).start();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(pulse, { toValue: 0.35, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
  const haloOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const rotA = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const rotB = spin.interpolate({ inputRange: [0, 1], outputRange: ['360deg', '0deg'] });

  const r = size / 2;
  const d = size * 0.66; // sphere diameter
  const s = d / 2;

  return (
    <View style={[{ width: size, height: size }, style]} pointerEvents="none">
      {/* Ember glow spilling onto the page */}
      <Animated.View style={{ position: 'absolute', inset: 0, opacity: haloOpacity, transform: [{ scale }] }}>
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id={`${uid}-halo`} cx="50%" cy="54%" r="50%">
              <Stop offset="0.4" stopColor={W.accent} stopOpacity="0.32" />
              <Stop offset="0.65" stopColor={W.glow} stopOpacity="0.4" />
              <Stop offset="1" stopColor={W.glow} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={r} cy={r} r={r} fill={`url(#${uid}-halo)`} />
        </Svg>
      </Animated.View>

      {/* Ember drop shadow under the sphere so it lifts off the background (matches the site) */}
      <Animated.View
        style={{
          position: 'absolute', left: (size - d) / 2, top: (size - d) / 2, width: d, height: d,
          borderRadius: s, backgroundColor: W.glow, transform: [{ scale }],
          boxShadow: `0 ${d * 0.1}px ${d * 0.25}px rgba(242,106,27,0.45)`,
        }}
      />

      <Animated.View
        style={{
          position: 'absolute', left: (size - d) / 2, top: (size - d) / 2, width: d, height: d,
          borderRadius: s, overflow: 'hidden', backgroundColor: W.glow, transform: [{ scale }],
        }}>
        {/* Fluid fire: two layers drifting in opposite directions */}
        <Animated.View style={{ position: 'absolute', inset: 0, transform: [{ rotate: rotA }] }}>
          <Svg width={d} height={d}>
            <Blob uid={uid} id="amber" cx={s * 0.55} cy={s * 1.45} r={s * 0.95} color={W.amber} />
            <Blob uid={uid} id="ember" cx={s * 1.5} cy={s * 1.1} r={s * 0.9} color={W.accent} />
            <Blob uid={uid} id="char" cx={s * 0.7} cy={s * 0.45} r={s * 0.75} color="#D7261A" opacity={0.85} />
          </Svg>
        </Animated.View>
        <Animated.View style={{ position: 'absolute', inset: 0, transform: [{ rotate: rotB }] }}>
          <Svg width={d} height={d}>
            <Blob uid={uid} id="flame" cx={s * 1.35} cy={s * 0.5} r={s * 0.6} color={W.flame} opacity={0.8} />
            <Blob uid={uid} id="light" cx={s * 0.9} cy={s * 1.55} r={s * 0.7} color="#FFE7C2" opacity={0.9} />
          </Svg>
        </Animated.View>

        {/* Frosted glass over the fire: milky veil, soft edge, specular highlight */}
        <Svg width={d} height={d} style={{ position: 'absolute' }}>
          <Defs>
            <RadialGradient id={`${uid}-veil`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.08" />
              <Stop offset="0.78" stopColor="#FFFFFF" stopOpacity="0.14" />
              <Stop offset="0.94" stopColor="#FFFFFF" stopOpacity="0.22" />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.35" />
            </RadialGradient>
            <RadialGradient id={`${uid}-spec`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.75" />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={s} cy={s} r={s} fill={`url(#${uid}-veil)`} />
          <Ellipse cx={s * 0.68} cy={s * 0.42} rx={s * 0.42} ry={s * 0.2} fill={`url(#${uid}-spec)`} />
        </Svg>
      </Animated.View>
    </View>
  );
}
