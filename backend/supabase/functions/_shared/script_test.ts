import { assert, assertEquals } from 'jsr:@std/assert';
import { hasNonLatinScript } from './ai.ts';

Deno.test('Hindi (Devanagari) and Urdu script both count as non-Latin; Roman Urdu does not', () => {
  assert(hasNonLatinScript('इजो ये भूल जाओ'));
  assert(hasNonLatinScript('یہ بھول جاؤ'));
  assertEquals(hasNonLatinScript('Dot, yeh bhool jao'), false);
});
