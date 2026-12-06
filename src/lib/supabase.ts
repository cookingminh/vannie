import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import Constants from 'expo-constants';

/**
 * A local Supabase URL (127.0.0.1 / localhost) only works on the dev machine itself. When the app is
 * opened from a phone on the same Wi-Fi, point it at the dev machine's LAN address instead: the page's
 * host on web, the Metro host in Expo Go.
 */
function reachable(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return raw;
  }
  if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return raw;
  const devHost =
    Platform.OS === 'web'
      ? typeof window !== 'undefined'
        ? window.location.hostname
        : undefined
      : Constants.expoConfig?.hostUri?.split(':')[0];
  if (!devHost || devHost === '127.0.0.1' || devHost === 'localhost') return raw;
  u.hostname = devHost;
  return u.toString().replace(/\/$/, '');
}

const url = reachable(process.env.EXPO_PUBLIC_SUPABASE_URL);
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

// Without a .env, create the client with placeholders so the app shows a setup screen instead of crashing.
export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'missing-anon-key', {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Native only: refresh the token only while the app is in the foreground.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
