import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

/**
 * Delete the account and everything in it, on the server (moments, memories, chats, day summaries,
 * audio, voice sample) and on this phone (recordings waiting to upload, reminders, settings).
 * Signs out at the end. Can't be undone.
 */
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) throw error;

  if (Platform.OS !== 'web') {
    try {
      const box = new Directory(Paths.document, 'outbox');
      if (box.exists) box.delete();
    } catch {
      // nothing left to send anyway: the account is gone
    }
    try {
      const Notifications = await import('expo-notifications');
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {
      // no reminders scheduled
    }
  }
  await AsyncStorage.clear().catch(() => {});
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
}
