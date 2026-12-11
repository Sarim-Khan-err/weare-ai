/**
 * Citations in Ask answers look like [M2]. Some models write 【M2】, and while an answer
 * streams in, the raw model text is shown before the server normalises it, so accept both.
 */

const CITATION_SPLIT = /([[【]\s*M\d+\s*[\]】])/g;
const CITATION_ONE = /^[[【]\s*(M\d+)\s*[\]】]$/;
const CITATION_ANY = /\s*[[【]\s*M\d+\s*[\]】]/g;

export type AnswerPart = { kind: 'text'; text: string } | { kind: 'bold'; text: string } | { kind: 'cite'; ref: string };

/** Models answer in light Markdown: "* " bullets become "• ", "# " headings plain text. */
export function tidyMarkdown(text: string): string {
  return text.replace(/^[ \t]*[*-][ \t]+/gm, '• ').replace(/^#{1,6}[ \t]+/gm, '');
}

/** Split an answer into plain text, **bold** text and citation refs ("M2"), in order. */
export function splitCitations(text: string): AnswerPart[] {
  return tidyMarkdown(text)
    .split(CITATION_SPLIT)
    .filter((part) => part !== '')
    .flatMap((part): AnswerPart[] => {
      const m = part.match(CITATION_ONE);
      if (m) return [{ kind: 'cite', ref: m[1] }];
      // "**bold**" pairs; an unclosed "**" mid-stream stays as text until its pair arrives.
      return part
        .split(/(\*\*[^*\n]+\*\*)/g)
        .filter((t) => t !== '')
        .map((t): AnswerPart => (/^\*\*[^*\n]+\*\*$/.test(t) ? { kind: 'bold', text: t.slice(2, -2) } : { kind: 'text', text: t }));
    });
}

/** The answer without citation markers, e.g. for copying. */
export const stripCitations = (text: string) => tidyMarkdown(text).replace(CITATION_ANY, '').replace(/\*\*([^*\n]+)\*\*/g, '$1');
