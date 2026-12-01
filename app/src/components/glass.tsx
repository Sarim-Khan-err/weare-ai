import { BlurTargetView, BlurView } from 'expo-blur';
import { createContext, useContext, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { W } from '@/constants/weare';

/*
 * Glassmorphism, the way the references do it: frosted panels floating over warm light.
 * <GlassScreen light="…"> paints soft fire light behind the screen; <Glass> panels blur it.
 * Android needs to know what to blur, so the light lives in a BlurTargetView shared via context.
 */

type Target = RefObject<ComponentRef<typeof View> | null>;
const TargetContext = createContext<Target | null>(null);

/** Where the warm light sits — each screen gets its own, so each has its own mood. */
export type Light = 'center' | 'top' | 'bottom' | 'corner';

// Positions are relative to the screen. Kept subtle: the page stays mostly white.
const BLOBS: Record<Light, { cx: string; cy: string; r: string; color: string; opacity: number }[]> = {
  center: [
    { cx: '50%', cy: '40%', r: '45%', color: W.glow, opacity: 0.7 },
    { cx: '35%', cy: '55%', r: '28%', color: W.amber, opacity: 0.16 },
    { cx: '68%', cy: '30%', r: '22%', color: W.flame, opacity: 0.06 },
  ],
  top: [
    { cx: '95%', cy: '0%', r: '50%', color: W.amber, opacity: 0.28 },
    { cx: '70%', cy: '5%', r: '45%', color: W.glow, opacity: 0.6 },
    { cx: '100%', cy: '30%', r: '25%', color: W.flame, opacity: 0.05 },
  ],
  bottom: [
    { cx: '50%', cy: '100%', r: '45%', color: W.accent, opacity: 0.16 },
    { cx: '25%', cy: '90%', r: '40%', color: W.glow, opacity: 0.6 },
    { cx: '85%', cy: '95%', r: '28%', color: W.flame, opacity: 0.05 },
  ],
  corner: [
    { cx: '0%', cy: '0%', r: '45%', color: W.glow, opacity: 0.55 },
    { cx: '100%', cy: '100%', r: '35%', color: W.amber, opacity: 0.12 },
  ],
};

function Ambient({ light }: { light: Light }) {
  const blobs = BLOBS[light];
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs>
        {blobs.map((b, i) => (
          <RadialGradient key={i} id={`amb-${light}-${i}`} cx={b.cx} cy={b.cy} r={b.r}>
            <Stop offset="0" stopColor={b.color} stopOpacity={b.opacity} />
            <Stop offset="1" stopColor={b.color} stopOpacity="0" />
          </RadialGradient>
        ))}
      </Defs>
      {blobs.map((_, i) => (
        <Rect key={i} x="0" y="0" width="100%" height="100%" fill={`url(#amb-${light}-${i})`} />
      ))}
    </Svg>
  );
}

/** Screen background: paper lit by warm light, which Glass panels blur. */
export function GlassScreen({ light, children }: { light: Light; children: ReactNode }) {
  const target = useRef<ComponentRef<typeof View>>(null);
  return (
    <TargetContext.Provider value={target}>
      <View style={styles.screen}>
        <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
          <Ambient light={light} />
        </BlurTargetView>
        {children}
      </View>
    </TargetContext.Provider>
  );
}

/** A frosted-glass panel: blurred light, a white veil, and a bright hairline edge. */
export function Glass({
  children,
  style,
  radius = 28,
  strong = false,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  /** More opaque, for text-heavy panels. */
  strong?: boolean;
}) {
  const target = useContext(TargetContext);
  return (
    <View style={[styles.glass, { borderRadius: radius }, style]}>
      {/* Decoration only: must never catch taps meant for inputs or buttons inside. */}
      {BLUR && (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.behind]}>
        <BlurView
          intensity={40}
          tint="light"
          blurTarget={target ?? undefined}
          blurMethod="dimezisBlurViewSdk31Plus"
          style={StyleSheet.absoluteFill}
        />
      </View>
      )}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.behind, { backgroundColor: strong ? VEIL.strong : VEIL.normal }]}
      />
      {children}
    </View>
  );
}

// Android's blur comes out grey (it darkens what it blurs). The light behind the glass is soft and
// smooth, so on Android a translucent white veil over it reads as frosted glass without the grey cast.
const BLUR = Platform.OS !== 'android';
const VEIL = BLUR
  ? { normal: 'rgba(255,255,255,0.5)', strong: 'rgba(255,255,255,0.72)' }
  : { normal: 'rgba(255,255,255,0.55)', strong: 'rgba(255,255,255,0.78)' };

const styles = StyleSheet.create({
  behind: { zIndex: -1 },
  screen: { flex: 1, backgroundColor: W.bg },
  glass: {
    overflow: 'hidden',
    zIndex: 0, // own stacking layer so the layers below stay inside the panel
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.85)',
  },
});
