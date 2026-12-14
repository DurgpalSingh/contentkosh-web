/** Finds where words are printed on a page, so they can be shown exactly as the page prints them. */
import type { Box } from './headings';

export type GlyphRun = {
  start: number;
  rect: Box;
  glyphs: ReadonlyArray<{ loose?: object; space?: true; empty?: true }>;
  fontSize?: number;
};

/** Where a word is printed, and the size of its lettering. */
export type WordBox = Box & { fontSize: number };

/** Either a run of characters, or everything printed inside an area. */
export type WordTarget = { start: number; count: number } | Box;

/** A gap wider than this share of the line height separates two words. */
const WORD_GAP_RATIO = 0.2;
/** PDFium reports 1 when the size is carried by the text's matrix instead. */
const MIN_REAL_FONT_SIZE = 2;
/** A character's box is about this much taller than its font size. */
const BOX_HEIGHT_PER_FONT_SIZE = 1.4;

type Glyph = { index: number; box: Box; space: boolean; fontSize: number };
type Word = { box: Box; glyphs: Glyph[] };

const rightOf = (box: Box) => box.x + box.width;
const bottomOf = (box: Box) => box.y + box.height;

function union(first: Box, second: Box): Box {
  const x = Math.min(first.x, second.x);
  const y = Math.min(first.y, second.y);
  return {
    x,
    y,
    width: Math.max(rightOf(first), rightOf(second)) - x,
    height: Math.max(bottomOf(first), bottomOf(second)) - y,
  };
}

/** The smallest area holding all the boxes, with a little room around it. */
export function areaAround(boxes: Box[], padding: number): Box {
  const area = boxes.reduce(union);
  const x = Math.max(0, area.x - padding);
  const y = Math.max(0, area.y - padding);
  return { x, y, width: rightOf(area) + padding - x, height: bottomOf(area) + padding - y };
}

function isTargeted(glyph: Glyph, target: WordTarget): boolean {
  if ('count' in target) return glyph.index >= target.start && glyph.index < target.start + target.count;
  const x = glyph.box.x + glyph.box.width / 2;
  const y = glyph.box.y + glyph.box.height / 2;
  return x > target.x && x < rightOf(target) && y > target.y && y < bottomOf(target);
}

function glyphsOf(run: GlyphRun): Glyph[] {
  return run.glyphs
    .map((glyph, offset) => ({
      index: run.start + offset,
      // Turned text describes its characters differently; its run's box stands in.
      box: glyph.loose && 'width' in glyph.loose ? (glyph.loose as Box) : run.rect,
      space: Boolean(glyph.space),
      empty: Boolean(glyph.empty),
      fontSize: (run.fontSize ?? 0) >= MIN_REAL_FONT_SIZE ? run.fontSize! : run.rect.height / BOX_HEIGHT_PER_FONT_SIZE,
    }))
    .filter((glyph) => !glyph.empty);
}

type Line = { box: Box; glyphs: Glyph[] };

function groupIntoLines(glyphs: Glyph[]): Line[] {
  const lines: Line[] = [];
  for (const glyph of glyphs) {
    const middle = glyph.box.y + glyph.box.height / 2;
    const line = lines.findLast((candidate) => middle > candidate.box.y && middle < bottomOf(candidate.box));
    if (line) {
      line.box = union(line.box, glyph.box);
      line.glyphs.push(glyph);
    } else {
      lines.push({ box: glyph.box, glyphs: [glyph] });
    }
  }
  return lines.sort((first, second) => first.box.y - second.box.y);
}

function splitIntoWords(line: Line): Word[] {
  const words: Word[] = [];
  let startsWord = true;
  for (const glyph of [...line.glyphs].sort((first, second) => first.box.x - second.box.x)) {
    const word = words.at(-1);
    if (glyph.space) {
      startsWord = true;
    } else if (!word || startsWord || glyph.box.x - rightOf(word.box) > glyph.box.height * WORD_GAP_RATIO) {
      words.push({ box: glyph.box, glyphs: [glyph] });
      startsWord = false;
    } else {
      word.box = union(word.box, glyph.box);
      word.glyphs.push(glyph);
    }
  }
  // Words of one line share its top and height, so they stay level when shown side by side.
  return words.map((word) => ({ ...word, box: { ...word.box, y: line.box.y, height: line.box.height } }));
}

/**
 * The words touched by the target, in reading order. A word is always returned
 * whole, so a letter or matra just outside the target is not cut off.
 */
export function wordBoxes(runs: ReadonlyArray<GlyphRun>, target: WordTarget): WordBox[] {
  return groupIntoLines(runs.flatMap(glyphsOf))
    .flatMap(splitIntoWords)
    .filter((word) => word.glyphs.some((glyph) => isTargeted(glyph, target)))
    .map((word) => ({ ...word.box, fontSize: word.glyphs[0].fontSize }));
}
