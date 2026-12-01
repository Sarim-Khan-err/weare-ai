import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { W, webTopSpace } from '@/constants/weare';

/**
 * Slide-in panel from the left, like the chat-history sidebar in Claude/ChatGPT.
 * The rest of the screen dims; tapping it closes the panel. Used by Ask (chats) and Today (days).
 */
export function SideDrawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(320, width * 0.85);
  // useState (not useRef) so the animated value can be read while rendering.
  const [progress] = useState(() => new Animated.Value(0));
  // Stay mounted while the close animation plays. Opening mounts immediately
  // (state adjusted during render, React's recommended alternative to setState-in-effect).
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => {
      if (finished && !open) setMounted(false);
    });
  }, [open, progress]);

  if (!mounted) return null;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-panelWidth, 0] });

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View style={[s.panel, { width: panelWidth, transform: [{ translateX }] }]}>
        <SafeAreaView style={[s.flex, { paddingTop: webTopSpace }]} edges={['top', 'bottom', 'left']}>
          <Text style={s.brand}>weare</Text>
          {children}
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

/** A row in the drawer: label, optional trailing text, highlighted when active. */
export function DrawerRow(props: {
  label: string;
  trailing?: ReactNode;
  active?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      style={({ pressed }) => [s.row, props.active && s.rowActive, pressed && s.pressed]}>
      <Text style={s.rowLabel} numberOfLines={1}>{props.label}</Text>
      {props.trailing}
    </Pressable>
  );
}

export function DrawerLabel({ children }: { children: string }) {
  return <Text style={s.label}>{children}</Text>;
}

/** Two-bar menu glyph that opens a SideDrawer. */
export function MenuGlyph() {
  return (
    <View style={{ gap: 4 }}>
      <View style={[s.bar, { width: 18 }]} />
      <View style={[s.bar, { width: 12 }]} />
    </View>
  );
}

export const drawerStyles = StyleSheet.create({
  muted: { color: W.muted, fontSize: 12 },
  empty: { color: W.muted, fontSize: 13, paddingHorizontal: 10 },
  error: { color: W.danger, fontSize: 13, paddingHorizontal: 10 },
  list: { paddingBottom: 24 },
});

const s = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  backdrop: { backgroundColor: 'rgba(28,21,16,0.28)' },
  panel: {
    position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: W.surface,
    borderRightWidth: 1, borderRightColor: W.line, paddingHorizontal: 12,
  },
  brand: { color: W.text, fontSize: 22, fontWeight: '300', letterSpacing: 4, paddingHorizontal: 8, paddingTop: 16, paddingBottom: 18 },
  label: { color: W.muted, fontSize: 12, paddingHorizontal: 10, marginTop: 20, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 10 },
  rowActive: { backgroundColor: W.glow },
  rowLabel: { flex: 1, color: W.text, fontSize: 14 },
  bar: { height: 1.8, borderRadius: 1, backgroundColor: W.text },
});
