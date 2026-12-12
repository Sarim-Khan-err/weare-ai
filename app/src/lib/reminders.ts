/**
 * Task reminders as local notifications: when a task has a due time, the phone reminds you then.
 * Everything is on-device (no push server). Synced whenever tasks may have changed.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { BRIEF_ID, diffReminders, planBrief, planReminders, type BriefTask, type ReminderTask } from './reminder-plan';
import { supabase } from './supabase';

const CHANNEL = 'reminders';
let setup: Promise<boolean> | null = null;
let syncing: Promise<void> | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Channel first (Android shows the permission prompt only once one exists), then ask once. */
function ready(): Promise<boolean> {
  setup ??= (async () => {
    if (Platform.OS === 'web') return false;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Reminders',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
      });
    }
    const now = await Notifications.getPermissionsAsync();
    if (now.granted) return true;
    if (!now.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  })().catch(() => false);
  return setup;
}

async function run() {
  const { data, error } = await supabase
    .from('memories')
    .select('id, title, due_at, done')
    .eq('kind', 'task')
    .eq('done', false)
    .gt('due_at', new Date().toISOString())
    .order('due_at')
    .limit(100);
  if (error) throw error;
  const want = planReminders((data ?? []) as ReminderTask[], new Date());
  // Don't ask for permission until there is actually something to remind about.
  if (want.length === 0 && !(await Notifications.getPermissionsAsync()).granted) return;
  if (!(await ready())) return;

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const have = scheduled.map((n) => ({ id: n.identifier, at: Number(n.content.data?.at ?? 0) }));
  const { cancel, add } = diffReminders(want, have);
  for (const id of cancel) await Notifications.cancelScheduledNotificationAsync(id);
  await scheduleBrief(scheduled);
  await scheduleMeetingBriefs(scheduled);
  for (const r of add) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { at: r.at, taskId: r.taskId } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
    });
  }
}

/** Tomorrow-morning brief (8:00): today's tasks, overdue count, what others owe you. Replaced on every sync. */
async function scheduleBrief(scheduled: Notifications.NotificationRequest[]) {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data } = await supabase.from('memories').select('title, due_at, owed, who')
    .eq('kind', 'task').eq('done', false).gte('created_at', since).limit(200);
  const brief = planBrief((data ?? []) as BriefTask[], new Date());
  const old = scheduled.find((n) => n.identifier === BRIEF_ID);
  if (old && (!brief || old.content.body !== brief.body || Number(old.content.data?.at) !== brief.at)) {
    await Notifications.cancelScheduledNotificationAsync(BRIEF_ID);
  } else if (old) return;
  if (!brief) return;
  await Notifications.scheduleNotificationAsync({
    identifier: BRIEF_ID,
    content: { title: brief.title, body: brief.body, data: { at: brief.at, screen: 'today' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: brief.at, channelId: CHANNEL },
  });
}

const MEETING_PREFIX = 'meeting-';
const LEAD_MS = 10 * 60_000;

/** "Before Call with Ali": what you owe each other and the last talk, ten minutes before the meeting. */
async function scheduleMeetingBriefs(scheduled: Notifications.NotificationRequest[]) {
  const { data, error } = await supabase.functions.invoke('briefs', { method: 'GET' });
  if (error) return; // offline or not deployed: keep what is already scheduled
  const want = ((data?.briefs ?? []) as { id: string; title: string; at: string; body: string }[])
    .map((b) => ({ ...b, id: MEETING_PREFIX + b.id, when: Date.parse(b.at) - LEAD_MS }))
    .filter((b) => b.when > Date.now());
  const old = scheduled.filter((n) => n.identifier.startsWith(MEETING_PREFIX));
  for (const n of old) {
    const w = want.find((b) => b.id === n.identifier);
    if (!w || w.body !== n.content.body || Number(n.content.data?.at) !== w.when) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  }
  for (const b of want) {
    const same = old.find((n) => n.identifier === b.id && n.content.body === b.body && Number(n.content.data?.at) === b.when);
    if (same) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: b.id,
      content: { title: b.title, body: b.body, data: { at: b.when, screen: 'today' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: b.when, channelId: CHANNEL },
    });
  }
}

/** A request to Dot is waiting for approval: show it now, tapping opens Today where the Approve card is. */
export async function notifyActions(titles: string[]): Promise<void> {
  if (Platform.OS === 'web' || !titles.length) return;
  if (!(await ready())) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: titles.length === 1 ? 'Approve?' : `${titles.length} things to approve`,
      body: titles.join(' · '),
      data: { screen: 'today' },
    },
    trigger: null,
  });
}

/** Safe to call often: one sync at a time, never throws. */
export function syncReminders(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  syncing ??= run()
    .catch((e) => console.warn('reminders sync failed', e))
    .finally(() => { syncing = null; });
  return syncing;
}

/** Tapping a reminder opens Today. Returns the unsubscribe function. */
export function openTodayOnTap(): () => void {
  if (Platform.OS === 'web') return () => {};
  const sub = Notifications.addNotificationResponseReceivedListener(() => router.navigate('/today'));
  return () => sub.remove();
}
