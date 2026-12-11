import { assertEquals } from 'jsr:@std/assert';
import { sameTask } from './dedupe.ts';

const t = (title: string, due_at: string | null = '2026-12-10T09:00:00Z') => ({ title, due_at });

Deno.test('misheard names are the same task', () => {
  assertEquals(sameTask(t('Call Pilal'), t('Call Bilal')), true);
  assertEquals(sameTask(t('Send pitch tech to Ahmad'), t('Send pitch deck to Ahmed')), true);
  assertEquals(sameTask(t('Send Ahmed pitch deck'), t('Send pitch deck to Ahmed')), true);
});

Deno.test('different people or work are different tasks', () => {
  assertEquals(sameTask(t('Call Hamza'), t('Call Bilal')), false);
  assertEquals(sameTask(t('Send invoice to Ahmed'), t('Send pitch deck to Ahmed')), false);
  assertEquals(sameTask(t('Call Bilal'), t('Email Bilal')), false);
});

Deno.test('the same words weeks apart are a new task', () => {
  assertEquals(sameTask(t('Call Bilal', '2026-12-30T09:00:00Z'), t('Call Bilal')), false);
  assertEquals(sameTask(t('Call Bilal', null), t('Call Bilal')), true);
});

Deno.test('same meaning in other words, by embedding', () => {
  const v = [1, 0, 0.2];
  assertEquals(sameTask({ ...t('Send Ahmed the biztek'), embedding: v }, { ...t('Send Ahmed pitch deck'), embedding: [1, 0, 0.21] }), true);
});
