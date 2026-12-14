/**
 * Relocates a highlight saved against pdf.js page text onto another engine's page text.
 * The two engines disagree on spaces and line breaks, so matching ignores them.
 */

export type TextSpan = { start: number; count: number };

/** Whitespace, soft hyphens and control/zero-width marks differ between engines. */
const IGNORED_CHARACTER = /[\s\u0000-\u001f­​﻿￾]/;

/**
 * pdf.js can keep Devanagari marks in screen order while PDFium returns typing order. The short-i
 * matra and the reph move between the two, so they are left out of the comparison.
 */
const SHORT_I_MATRA = 'ि';
const REPH = 'र्';

function squash(text: string): { value: string; offsets: number[] } {
  let value = '';
  const offsets: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text.startsWith(REPH, index)) {
      index += REPH.length - 1;
      continue;
    }
    if (text[index] === SHORT_I_MATRA || IGNORED_CHARACTER.test(text[index])) continue;
    value += text[index];
    offsets.push(index);
  }
  return { value, offsets };
}

function findAll(haystack: string, needle: string): number[] {
  const positions: number[] = [];
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
    positions.push(at);
  }
  return positions;
}

/**
 * Returns the span in `newText` holding the same words as `oldText.slice(start, end)`,
 * or null when it cannot be identified with certainty.
 */
export function findLegacyHighlight(
  oldText: string,
  range: { start: number; end: number },
  newText: string
): TextSpan | null {
  const before = squash(oldText);
  const after = squash(newText);
  const quote = squash(oldText.slice(range.start, range.end)).value;
  if (!quote) return null;

  const oldMatches = findAll(before.value, quote);
  const newMatches = findAll(after.value, quote);
  const occurrence = oldMatches.indexOf(before.offsets.filter((offset) => offset < range.start).length);

  // Repeated words are told apart by their order, which only holds when both texts repeat them equally.
  let match: number | undefined;
  if (newMatches.length === 1) match = newMatches[0];
  else if (occurrence !== -1 && oldMatches.length === newMatches.length) match = newMatches[occurrence];
  if (match === undefined) return null;

  let start = after.offsets[match];
  let end = after.offsets[match + quote.length - 1] + 1;
  // Take back the left-out marks that belong to the first and last letters.
  if (newText.slice(start - REPH.length, start) === REPH) start -= REPH.length;
  if (newText[end] === SHORT_I_MATRA) end += 1;
  return { start, count: end - start };
}
