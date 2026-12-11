import { createEventInCalendarAsync } from 'expo-calendar/legacy';
import { Platform } from 'react-native';

/**
 * Open the phone's own "new event" screen, filled in with a task's title and time. The user saves it
 * there, so Dot needs no calendar permission and never writes to the calendar by itself.
 */
export async function addToCalendar(title: string, dueAtIso: string, notes?: string | null, minutes = 30): Promise<void> {
  if (Platform.OS === 'web') return;
  const start = new Date(dueAtIso);
  const end = new Date(start.getTime() + minutes * 60_000);
  await createEventInCalendarAsync({ title, startDate: start, endDate: end, notes: notes ?? 'Added from Dot' });
}
