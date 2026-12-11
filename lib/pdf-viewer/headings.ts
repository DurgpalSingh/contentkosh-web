/**
 * Finds a PDF's headings from the size of its printed text, for files whose own
 * bookmarks are missing or only name the files they were joined from.
 */

export type Box = { x: number; y: number; width: number; height: number };

/** One run of characters sharing a font, as the engine describes it. */
export type TextRunGeometry = {
  start: number;
  rect: Box;
  glyphs: ReadonlyArray<{ space?: true; empty?: true }>;
  fontSize?: number;
};

export type TextLine = {
  pageIndex: number;
  box: Box;
  size: number;
  text: string;
};

export type DetectedHeading = {
  pageIndex: number;
  /** Where the heading is printed, in page space. */
  box: Box;
  /** 0 for a top heading, 1 for its subheading, and so on. */
  depth: number;
  /** The stored text, which some PDFs misspell; used only to label the picture. */
  text: string;
};

/** How much larger than body text a line must be to count as a heading. */
const HEADING_SIZE_RATIO = 1.08;
/** Sizes closer than this are the same heading level. */
const SAME_SIZE_TOLERANCE = 0.4;
/** More joined lines than this is a paragraph in large type, not a heading. */
const MAX_HEADING_LINES = 2;
const MAX_HEADING_LENGTH = 150;
/** Text repeated on this share of pages is a running header or footer. */
const REPEATED_PAGE_SHARE = 0.2;
const MIN_REPEATED_PAGES = 4;
/** PDFium reports 1 when the size is carried by the text's matrix instead. */
const MIN_REAL_FONT_SIZE = 2;
/** A page with at least this much text has a body size of its own worth comparing with. */
const MIN_PAGE_BODY_CHARACTERS = 600;
/** This many long lines on one page are a list, such as quiz questions. */
const LIST_LINES = 3;
const LONG_LINE_LENGTH = 40;
/** A line ending in a page range is an entry of the printed contents page. */
const PAGE_RANGE_AT_END = /\d+\s*[-–]\s*\d+$/;
/** A chapter number such as 1.1. A book with several of these starts its content at the first. */
const CHAPTER_NUMBER = /^\d+\.\d+/;
const MIN_NUMBERED_CHAPTERS = 2;

const bottomOf = (box: Box) => box.y + box.height;

function groupBy<Item, Key>(items: readonly Item[], keyOf: (item: Item) => Key): Map<Key, Item[]> {
  const groups = new Map<Key, Item[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

const sum = <Item>(items: readonly Item[], valueOf: (item: Item) => number) =>
  items.reduce((total, item) => total + valueOf(item), 0);

/** The size that covers the most characters. */
function dominantSize<Item extends { size: number }>(items: readonly Item[], charactersIn: (item: Item) => number): number {
  const totals = [...groupBy(items, (item) => item.size)].map(([size, group]) => ({ size, total: sum(group, charactersIn) }));
  return totals.sort((left, right) => right.total - left.total)[0]?.size ?? 0;
}

const visibleCount = (run: TextRunGeometry) => run.glyphs.filter((glyph) => !glyph.space && !glyph.empty).length;

function union(first: Box, second: Box): Box {
  const x = Math.min(first.x, second.x);
  const y = Math.min(first.y, second.y);
  return {
    x,
    y,
    width: Math.max(first.x + first.width, second.x + second.width) - x,
    height: Math.max(bottomOf(first), bottomOf(second)) - y,
  };
}

/** Joins a page's runs into printed lines, sized by the font most of their characters use. */
export function linesFromRuns(
  pageIndex: number,
  runs: ReadonlyArray<TextRunGeometry>,
  readText: (start: number, count: number) => string
): TextLine[] {
  // Line breaks have nothing to see and report a size of 1, so they are left out.
  const visibleRuns = runs.filter((run) => visibleCount(run) > 0);
  const useFontSize = visibleRuns.every((run) => (run.fontSize ?? 0) >= MIN_REAL_FONT_SIZE);
  const rows: { box: Box; parts: { run: TextRunGeometry; size: number }[] }[] = [];

  for (const run of visibleRuns) {
    const part = { run, size: Math.round((useFontSize ? run.fontSize! : run.rect.height) * 2) / 2 };
    const middle = run.rect.y + run.rect.height / 2;
    // Runs of one line are usually stored together, so the newest rows are tried first.
    const row = rows.findLast((candidate) => middle > candidate.box.y && middle < bottomOf(candidate.box));
    if (row) {
      row.box = union(row.box, run.rect);
      row.parts.push(part);
    } else {
      rows.push({ box: run.rect, parts: [part] });
    }
  }

  return rows
    .map(({ box, parts }) => ({
      pageIndex,
      box,
      size: dominantSize(parts, ({ run }) => visibleCount(run)),
      text: parts
        .sort((left, right) => left.run.rect.x - right.run.rect.x)
        .map(({ run }) => readText(run.start, run.glyphs.length))
        .join('')
        .replace(/\s+/g, ' ')
        .trim(),
    }))
    .sort((left, right) => left.box.y - right.box.y);
}

const bodySize = (lines: TextLine[]) => dominantSize(lines, (line) => line.text.length);

/** The body size of each page that is set in larger type than the book, such as a preface or a quiz. */
function largePageSizes(lines: TextLine[], body: number): Map<number, number> {
  return new Map(
    [...groupBy(lines, (line) => line.pageIndex)]
      .filter(([, page]) => sum(page, (line) => line.text.length) >= MIN_PAGE_BODY_CHARACTERS)
      .map(([pageIndex, page]) => [pageIndex, bodySize(page)] as const)
      .filter(([, size]) => size > body)
  );
}

/** Page numbers change from page to page, so digits are ignored when comparing lines. */
const repeatKey = (text: string) => text.replace(/[\d\s]+/g, '');

function repeatedTexts(lines: TextLine[], pageCount: number): Set<string> {
  const limit = Math.max(MIN_REPEATED_PAGES, pageCount * REPEATED_PAGE_SHARE);
  return new Set(
    [...groupBy(lines, (line) => repeatKey(line.text))]
      .filter(([, matches]) => new Set(matches.map((line) => line.pageIndex)).size >= limit)
      .map(([key]) => key)
  );
}

function headingLines(lines: TextLine[], pageCount: number): TextLine[] {
  const body = bodySize(lines);
  const repeated = repeatedTexts(lines, pageCount);
  const pageSizes = largePageSizes(lines, body);
  return lines.filter((line) =>
    line.size >= (pageSizes.get(line.pageIndex) ?? body) * HEADING_SIZE_RATIO
    // A heading needs letters: large page numbers and bullets are not headings.
    && /\p{L}.*\p{L}/u.test(line.text)
    && !repeated.has(repeatKey(line.text)));
}

type Block = TextLine & { lines: number };

const continues = (block: Block, line: TextLine) =>
  block.pageIndex === line.pageIndex
  && Math.abs(block.size - line.size) <= SAME_SIZE_TOLERANCE
  && line.box.y - bottomOf(block.box) < line.box.height * 0.8;

/** Puts a heading that wraps onto further lines back together. */
function joinWrappedLines(lines: TextLine[]): Block[] {
  const blocks: Block[] = [];
  for (const line of lines) {
    const previous = blocks.at(-1);
    if (previous && continues(previous, line)) {
      blocks[blocks.length - 1] = {
        ...previous,
        box: union(previous.box, line.box),
        text: `${previous.text} ${line.text}`,
        lines: previous.lines + 1,
      };
    } else {
      blocks.push({ ...line, lines: 1 });
    }
  }
  return blocks;
}

/** Drops blocks that only look like headings: large paragraphs, contents entries and lists. */
function withoutFalseHeadings(blocks: Block[]): Block[] {
  const isLong = (block: Block) => block.text.length > LONG_LINE_LENGTH;
  const longPerPage = new Map(
    [...groupBy(blocks.filter(isLong), (block) => block.pageIndex)].map(([page, long]) => [page, long.length])
  );
  return blocks.filter((block) =>
    block.lines <= MAX_HEADING_LINES
    && block.text.length <= MAX_HEADING_LENGTH
    && !PAGE_RANGE_AT_END.test(block.text)
    && (!isLong(block) || longPerPage.get(block.pageIndex)! < LIST_LINES));
}

/** Drops the cover, preface and other pages that come before the first numbered chapter. */
function withoutFrontMatter(blocks: Block[]): Block[] {
  const chapters = blocks.filter((block) => CHAPTER_NUMBER.test(block.text));
  if (chapters.length < MIN_NUMBERED_CHAPTERS) return blocks;
  return blocks.filter((block) => block.pageIndex >= chapters[0].pageIndex);
}

/** Drops a word printed beside a taller heading, which is already part of that heading's picture. */
function withoutSideBySide(blocks: Block[]): Block[] {
  return blocks.filter((block, index) => {
    const previous = blocks[index - 1];
    const middle = block.box.y + block.box.height / 2;
    return !previous || previous.pageIndex !== block.pageIndex || middle >= bottomOf(previous.box);
  });
}

/** Picks the heading lines, in reading order, and nests them by size. */
export function detectHeadings(lines: TextLine[], pageCount: number): DetectedHeading[] {
  let parentSizes: number[] = [];
  const blocks = withoutFalseHeadings(joinWrappedLines(headingLines(lines, pageCount)));
  return withoutSideBySide(withoutFrontMatter(blocks)).map(({ pageIndex, box, size, text }) => {
    parentSizes = parentSizes.filter((parent) => parent > size + SAME_SIZE_TOLERANCE);
    const depth = parentSizes.length;
    parentSizes.push(size);
    return { pageIndex, box, depth, text };
  });
}

/** Bookmarks that only repeat file names, as left behind by PDF joining tools. */
export function areFileNameBookmarks(titles: string[]): boolean {
  return titles.length > 0 && titles.every((title) => /\.pdf\b/i.test(title));
}
