import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo';

type ClockModule = {
  start(ms: number): void;
  stop(): void;
  addListener(event: 'onTick', listener: () => void): EventSubscription;
};

const Native = Platform.OS === 'android' ? requireOptionalNativeModule<ClockModule>('WeareClock') : null;

/**
 * Call `fn` every `ms` milliseconds, including while the app is in the background on Android
 * (where JS timers pause). Falls back to setInterval elsewhere. Returns a stop function.
 */
export function everyMs(ms: number, fn: () => void): () => void {
  if (Native) {
    const sub = Native.addListener('onTick', fn);
    Native.start(ms);
    return () => {
      sub.remove();
      Native.stop();
    };
  }
  const t = setInterval(fn, ms);
  return () => clearInterval(t);
}
