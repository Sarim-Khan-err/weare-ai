import './crypto-polyfill'; // must run before Supabase creates its auth client

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

// Public values only. Server secrets (Groq, Gemini) live in Supabase edge functions.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

export const isSupabaseConfigured = Boolean(url && publishableKey);

export const supabase = createClient(url || 'http://localhost', publishableKey || 'missing', {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    flowType: 'pkce',
    // Web gets the code back in the page URL; native gets it via deep link (see auth.tsx).
    detectSessionInUrl: Platform.OS === 'web',
  },
});
