/**
 * What Ezo should actually remember from a recording: the owner's own conversations, not the TV and
 * not strangers at the next table.
 *
 * - Lines the listener labelled "Media" (TV, radio, videos, songs, podcasts) are always dropped.
 * - When the owner's voice is known (they recorded a voice sample, so their lines are "Me"):
 *   a conversation (thread) counts only if the owner speaks in it or is spoken to. Exceptions where the
 *   owner is present but mostly listens: lectures, meetings and calls keep their main thread.
 *   If the owner says nothing at all in a plain "conversation" scene, it's other people talking nearby,
 *   so nothing is kept.
 * - Without a voice sample we can't tell the owner apart, so only the media rule applies.
 */
import type { Heard, Utterance } from './ai.ts';

const MEDIA = /^(media|tv|television|radio|video|song|music|podcast|broadcast)\b/i;
const ME = /^me$/i;
const LISTENING_SCENES = new Set(['lecture', 'meeting', 'call']);

export type Focus = { utterances: Utterance[]; droppedMedia: number; droppedStrangers: number };

export function focusHeard(heard: Heard, ownerVoiceKnown: boolean): Focus {
  const notMedia = heard.utterances.filter((u) => !MEDIA.test(u.speaker.trim()));
  const droppedMedia = heard.utterances.length - notMedia.length;
  if (!ownerVoiceKnown) return { utterances: notMedia, droppedMedia, droppedStrangers: 0 };

  const ownerIn = (thread: number) =>
    notMedia.some((u) => u.thread === thread && (ME.test(u.speaker.trim()) || ME.test(u.to.trim())));
  const main = heard.threads.find((t) => t.main)?.id ?? 0;
  const keep = notMedia.filter(
    (u) => ownerIn(u.thread) || (u.thread === main && LISTENING_SCENES.has(heard.scene.kind)),
  );
  return { utterances: keep, droppedMedia, droppedStrangers: notMedia.length - keep.length };
}
