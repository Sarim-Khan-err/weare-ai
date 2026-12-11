import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

type Ctx = {
  session: Session | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  connectGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
};

type GoogleExtra = { scopes?: string; queryParams?: Record<string, string> };

/** Sending approved emails from the owner's Gmail, asked for with "Connect Gmail". */
// Gmail send + Calendar events, asked together so the owner connects Google once.
const GOOGLE_SCOPES = 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/calendar.events';
// "offline" + "consent" make Google return a refresh token every time, not just the first.
const OFFLINE = { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' };

async function saveGoogleToken(refreshToken: string) {
  // Saved through a server function: the app can write its Gmail permission but never read it back.
  const { error } = await supabase.rpc('save_google_token', { token: refreshToken });
  if (error) console.warn('Could not save Gmail permission', error.message);
}

const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // Google only hands out the refresh token at sign-in; keep it so Dot can send approved emails.
      if (s?.provider_refresh_token) saveGoogleToken(s.provider_refresh_token);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function signInWithGoogle(extra: GoogleExtra = {}) {
    if (Platform.OS === 'web') {
      // Full-page redirect; supabase-js picks the code up from the URL on return.
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin, ...extra },
      });
      return;
    }

    const redirectTo = Linking.createURL('auth-callback');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true, ...extra },
    });
    if (error || !data.url) throw error ?? new Error('Could not start Google sign-in.');

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') return; // user cancelled

    const code = new URL(result.url).searchParams.get('code');
    if (!code) throw new Error('Google sign-in did not return a code.');
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) throw exchangeError;
  }

  /** Ask Google for permission to send email and add events (separate from sign-in, so sign-in never depends on it). */
  async function connectGoogle() {
    await signInWithGoogle({ scopes: GOOGLE_SCOPES, queryParams: OFFLINE });
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider value={{ session, loading, signInWithGoogle: () => signInWithGoogle(), connectGoogle, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
