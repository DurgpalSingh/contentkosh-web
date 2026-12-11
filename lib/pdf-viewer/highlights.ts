import type { PdfTextHighlightSnapshot } from '../contentFileViewer.config';

export const HIGHLIGHT_COLORS = {
  yellow: { label: 'Yellow', hex: '#facc15' },
  green: { label: 'Green', hex: '#4ade80' },
  blue: { label: 'Blue', hex: '#60a5fa' },
  pink: { label: 'Pink', hex: '#f472b6' },
} as const;

export type HighlightColor = keyof typeof HIGHLIGHT_COLORS;

export const MAX_NOTE_LENGTH = 500;
/** Matches the backend limit on the stored copy of the highlighted words. */
export const MAX_HIGHLIGHT_TEXT_LENGTH = 20000;

/** A highlighted run of characters on one page. */
export type Highlight = {
  id: string;
  start: number;
  count: number;
  color: HighlightColor;
  note?: string;
  text: string;
};

/** Highlights by page number, starting from "1". Pages without any are absent. */
export type HighlightPages = Record<string, Highlight[]>;

export type HighlightSnapshot = {
  version: 2;
  pages: HighlightPages;
  /** Old highlights that could not be located; carried along so a save never drops them. */
  unmatched?: PdfTextHighlightSnapshot['pages'];
};

export function createHighlightId(): string {
  // crypto.randomUUID is unavailable on plain HTTP, such as a phone testing over the local network.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Drops blank characters from both ends of a selected run, so a highlight does not
 * leave a coloured sliver beside the words.
 */
export function trimBlankEnds(
  start: number,
  count: number,
  readText: (start: number, count: number) => string
): { start: number; count: number } {
  // A glyph can have no text of its own, so only real whitespace counts as blank.
  const isBlank = (index: number) => /^\s+$/.test(readText(index, 1));
  let first = start;
  let end = start + count;
  while (first < end && isBlank(first)) first += 1;
  while (end > first && isBlank(end - 1)) end -= 1;
  return { start: first, count: end - first };
}

function withPage(pages: HighlightPages, pageNumber: number, highlights: Highlight[]): HighlightPages {
  const next = { ...pages };
  if (highlights.length === 0) delete next[String(pageNumber)];
  else next[String(pageNumber)] = [...highlights].sort((left, right) => left.start - right.start);
  return next;
}

/** What is left of an older highlight on either side of a newer one. */
function remainingParts(
  existing: Highlight,
  added: Highlight,
  readText: (start: number, count: number) => string
): Highlight[] {
  const end = existing.start + existing.count;
  return [
    { start: existing.start, end: Math.min(end, added.start) },
    { start: Math.max(existing.start, added.start + added.count), end },
  ]
    .filter((part) => part.end > part.start)
    .map((part, index) => {
      const count = part.end - part.start;
      if (count === existing.count) return existing;
      return {
        id: index === 0 ? existing.id : createHighlightId(),
        color: existing.color,
        start: part.start,
        count,
        text: readText(part.start, count).slice(0, MAX_HIGHLIGHT_TEXT_LENGTH),
        ...(index === 0 && existing.note ? { note: existing.note } : {}),
      };
    });
}

/**
 * Adds a highlight; the newest colour wins where it overlaps older ones. An older
 * highlight keeps whatever lies outside the new one, and its note stays with the
 * first remaining part. A note whose highlight is fully covered moves to the new one.
 */
export function addHighlight(
  pages: HighlightPages,
  pageNumber: number,
  added: Highlight,
  readText: (start: number, count: number) => string
): HighlightPages {
  const addedEnd = added.start + added.count;
  const older = pages[String(pageNumber)] ?? [];
  const kept = older.flatMap((existing) => remainingParts(existing, added, readText));
  const coveredNotes = older
    .filter((existing) => existing.start >= added.start && existing.start + existing.count <= addedEnd)
    .map((existing) => existing.note);

  const note = [added.note, ...coveredNotes].filter(Boolean).join('\n').slice(0, MAX_NOTE_LENGTH);
  const newest = { ...added, text: added.text.slice(0, MAX_HIGHLIGHT_TEXT_LENGTH), ...(note ? { note } : {}) };
  return withPage(pages, pageNumber, [...kept, newest]);
}

export function removeHighlight(pages: HighlightPages, pageNumber: number, id: string): HighlightPages {
  const highlights = pages[String(pageNumber)] ?? [];
  return withPage(pages, pageNumber, highlights.filter((highlight) => highlight.id !== id));
}

export function setHighlightNote(pages: HighlightPages, pageNumber: number, id: string, note: string): HighlightPages {
  const trimmed = note.trim().slice(0, MAX_NOTE_LENGTH);
  const highlights = (pages[String(pageNumber)] ?? []).map((highlight) => {
    if (highlight.id !== id) return highlight;
    const updated: Highlight = { ...highlight, note: trimmed };
    if (!trimmed) delete updated.note;
    return updated;
  });
  return withPage(pages, pageNumber, highlights);
}
