import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { addNetworkStateListener, getNetworkStateAsync, NetworkStateType } from 'expo-network';
import { Platform } from 'react-native';

import type { CaptureMode } from '@/lib/capture-mode';
import { oldestFirst, parseOutboxEntry, type OutboxEntry } from '@/lib/outbox-entry';
import { AUDIO_FORMAT, processSegment, uploadSegment } from '@/lib/segments';

/**
 * Offline-safe saving. On the phone every finished recording is first moved into a folder in
 * the app's own storage (the "outbox"), then uploaded. If there's no connection it simply waits
 * there and is uploaded the next time drainOutbox() runs: app start, the next recording, or the
 * next always-on chunk. Nothing is lost when offline. On web, recordings are uploaded directly.
 */
const dir = () => new Directory(Paths.document, 'outbox');

/*
 * "Upload on Wi-Fi only": recordings wait on the phone until Wi-Fi, to save mobile data.
 * Off by default (moments show up sooner).
 */
const WIFI_ONLY_KEY = 'ezo.wifiOnly';
let wifiOnly: boolean | null = null;

export async function getWifiOnly(): Promise<boolean> {
  wifiOnly ??= (await AsyncStorage.getItem(WIFI_ONLY_KEY).catch(() => null)) === '1';
  return wifiOnly;
}

export async function setWifiOnly(v: boolean) {
  wifiOnly = v;
  await AsyncStorage.setItem(WIFI_ONLY_KEY, v ? '1' : '0').catch(() => {});
  if (!v) drainOutbox().catch(() => {});
}

/** May we upload right now? Always yes, unless Wi-Fi only is on and we're on mobile data. */
async function canUpload(): Promise<boolean> {
  if (!(await getWifiOnly())) return true;
  try {
    const net = await getNetworkStateAsync();
    return net.type === NetworkStateType.WIFI || net.type === NetworkStateType.ETHERNET;
  } catch {
    return true;
  }
}

/**
 * Upload whatever is waiting as soon as the phone gets a connection back (signal returns after the
 * metro or a basement, or Wi-Fi joins), not only at the next recording. Returns an unsubscribe.
 */
export function uploadWhenOnline(): () => void {
  if (Platform.OS === 'web') return () => {};
  const sub = addNetworkStateListener((net) => {
    if (net.isConnected) drainOutbox().catch(() => {});
  });
  return () => sub.remove();
}

export type SaveResult = { status: 'saved'; id: string } | { status: 'queued' };

export async function saveRecording(uri: string, startedAt: Date, endedAt: Date, mode: CaptureMode): Promise<SaveResult> {
  if (Platform.OS === 'web') {
    const id = await uploadSegment(uri, startedAt, endedAt, mode);
    processSegment(id).catch(() => {});
    return { status: 'saved', id };
  }

  const entry: OutboxEntry = {
    id: randomUUID(),
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    mode,
    ext: AUDIO_FORMAT.ext,
  };
  const box = dir();
  box.create({ idempotent: true, intermediates: true });
  new File(uri).moveSync(new File(box, `${entry.id}.${entry.ext}`));
  new File(box, `${entry.id}.json`).writeSync(JSON.stringify(entry));

  const sent = (await canUpload()) && (await sendOne(entry));
  return sent ? { status: 'saved', id: entry.id } : { status: 'queued' };
}

/** Upload one queued recording; true if it's now on the server (and removed from the phone). */
async function sendOne(e: OutboxEntry): Promise<boolean> {
  const box = dir();
  const audio = new File(box, `${e.id}.${e.ext}`);
  const meta = new File(box, `${e.id}.json`);
  if (!audio.exists) {
    meta.delete(); // audio already gone: nothing left to send
    return false;
  }
  try {
    await uploadSegment(audio.uri, new Date(e.startedAt), new Date(e.endedAt), e.mode as CaptureMode, e.id);
  } catch {
    return false; // offline or server busy: stays queued
  }
  audio.delete();
  meta.delete();
  processSegment(e.id).catch(() => {}); // Today retries failed processing
  return true;
}

let draining: Promise<number> | null = null;

/** Upload everything waiting in the outbox. Safe to call often; runs one pass at a time. */
export function drainOutbox(): Promise<number> {
  if (Platform.OS === 'web') return Promise.resolve(0);
  draining ??= (async () => {
    try {
      const box = dir();
      if (!box.exists || !(await canUpload())) return 0;
      const entries: OutboxEntry[] = [];
      for (const f of box.list()) {
        if (!(f instanceof File) || !f.name.endsWith('.json')) continue;
        const e = parseOutboxEntry(f.textSync());
        if (e) entries.push(e);
      }
      let sent = 0;
      for (const e of oldestFirst(entries)) {
        if (!(await sendOne(e))) break; // first failure usually means offline: try again later
        sent++;
      }
      return sent;
    } finally {
      draining = null;
    }
  })();
  return draining;
}

/** How many recordings are waiting on the phone to be uploaded. */
export function pendingCount(): number {
  if (Platform.OS === 'web') return 0;
  const box = dir();
  if (!box.exists) return 0;
  return box.list().filter((f) => f instanceof File && f.name.endsWith('.json')).length;
}
