import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet } from 'react-native';

import { AuraOrb } from '@/components/aura-orb';
import { W } from '@/constants/weare';

/**
 * Brand splash: warm paper with the aura, fading out once the first screen is ready.
 * Takes over from the native splash (same paper colour, set in app.json) without a flash.
 */
export function AnimatedSplashOverlay() {
  const [opacity] = useState(() => new Animated.Value(1));
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    SplashScreen.hideAsync()
      .catch(() => {})
      .finally(() => {
        Animated.timing(opacity, {
          toValue: 0,
          duration: 600,
          delay: 250,
          useNativeDriver: Platform.OS !== 'web',
        }).start(({ finished }) => finished && setVisible(false));
      });
  }, [opacity]);

  if (!visible) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.overlay, { opacity }]}>
      <AuraOrb size={220} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    backgroundColor: W.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
