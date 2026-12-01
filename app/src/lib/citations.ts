/**
 * Citations in Ask answers look like [M2]. Some models write 【M2】, and while an answer
 * streams in, the raw model text is shown before the server normalises it, so accept both.
 */

const CITATION_SPLIT = /([[【]\s*M\d+\s*[\]】])/g;
const CITATION_ONE = /^[[【]\s*(M\d+)\s*[\]】]$/;
const CITATION_ANY = /\s*[[【]\s*M\d+\s*[\]】]/g;

export type AnswerPart = { kind: 'text'; text: string } | { kind: 'cite'; ref: string };

/** Split an answer into plain text and citation refs ("M2"), in order. */
export function splitCitations(text: string): AnswerPart[] {
  return text
    .split(CITATION_SPLIT)
    .filter((part) => part !== '')
    .map((part) => {
      const m = part.match(CITATION_ONE);
      return m ? { kind: 'cite', ref: m[1] } : { kind: 'text', text: part };
    });
}

/** The answer without citation markers, e.g. for copying. */
export const stripCitations = (text: string) => text.replace(CITATION_ANY, '');
