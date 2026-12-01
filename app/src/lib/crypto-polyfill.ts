import * as ExpoCrypto from 'expo-crypto';
import { Platform } from 'react-native';

/**
 * Supabase sign-in (PKCE) needs WebCrypto: secure random bytes for the secret and SHA-256 to
 * hash it. Hermes on Android doesn't ship WebCrypto, so without this Supabase falls back to
 * Math.random and an unhashed ("plain") challenge. Fill the gap with expo-crypto.
 */
type MinimalCrypto = {
  getRandomValues?: typeof ExpoCrypto.getRandomValues;
  subtle?: { digest: (algorithm: string, data: BufferSource) => Promise<ArrayBuffer> };
};

if (Platform.OS !== 'web') {
  const g = globalThis as unknown as { crypto?: MinimalCrypto };
  const current: MinimalCrypto = g.crypto ?? {};
  g.crypto = {
    ...current,
    getRandomValues: current.getRandomValues ?? ExpoCrypto.getRandomValues,
    subtle: current.subtle ?? {
      digest: (algorithm, data) => {
        if (algorithm !== 'SHA-256') throw new Error(`Unsupported digest: ${algorithm}`);
        return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data);
      },
    },
  };
}
