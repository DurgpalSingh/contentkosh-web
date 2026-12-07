import type { PdfTextHighlightSnapshot } from '@/lib/contentFileViewer.config';

// ---------------------------------------------------------------------------------------------
// Constants and types
// ---------------------------------------------------------------------------------------------

const PDF_TEXT_LAYER_SELECTOR = '.pdf-text-layer';
const PDF_TEXT_HIGHLIGHT_SELECTOR = 'mark.pdf-text-highlight';
const TEXT_PIECE_SELECTOR = 'span:not(.markedContent)';
const PAGE_ATTRIBUTE_SELECTOR = '[data-page-number]';

const OVERLAY_CLASS = 'pdf-highlight-overlay';
const PREVIEW_OVERLAY_CLASS = 'pdf-drag-preview';
const HIGHLIGHT_BAND_CLASS = 'pdf-highlight-band';
const ERASE_PREVIEW_BAND_CLASS = 'pdf-highlight-band pdf-highlight-band--erase';

const SAME_LINE_TOLERANCE_PX = 6;
const MAX_TEXT_OFFSET = 10_000_000;

/** Minimum pointer travel (px) before a drag counts as an area selection rather than a click. */
export const PDF_DRAG_SELECTION_MIN_DISTANCE_PX = 6;

export type PdfDragPoint = { x: number; y: number };
export type PdfDragPreviewKind = 'highlight' | 'erase';

type TextRange = { start: number; end: number };
type PageHighlight = PdfTextHighlightSnapshot['pages'][string];
type ClientBox = { left: number; right: number; top: number; bottom: number };
type TextPiece = { box: ClientBox; isHighlighted: boolean };
type EdgeDirection = 'start' | 'end';

// ---------------------------------------------------------------------------------------------
// DOM lookups
// ---------------------------------------------------------------------------------------------

function toElement(node: Node): Element | null {
  return node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
}

function isWithinPdfTextLayer(node: Node): boolean {
  return toElement(node)?.closest(PDF_TEXT_LAYER_SELECTOR) != null;
}

function findHighlightMark(node: Node): HTMLElement | null {
  return toElement(node)?.closest<HTMLElement>(PDF_TEXT_HIGHLIGHT_SELECTOR) ?? null;
}

function isInsideHighlight(node: Node): boolean {
  return findHighlightMark(node) !== null;
}

function getPageNumber(node: Node): number {
  return Number(toElement(node)?.closest<HTMLElement>(PAGE_ATTRIBUTE_SELECTOR)?.dataset.pageNumber);
}

function isRangeInsideRoot(range: Range, root: HTMLElement): boolean {
  return root.contains(range.startContainer) && root.contains(range.endContainer);
}

/** The page element for a page number; `root` itself counts when it already is that page. */
function findPageElement(root: HTMLElement, pageNumber: number | string): HTMLElement | null {
  const pageSelector = `[data-page-number="${pageNumber}"]`;
  return root.matches(pageSelector) ? root : root.querySelector<HTMLElement>(pageSelector);
}

function getRenderedPageElements(root: HTMLElement, pageNumbers?: number[]): HTMLElement[] {
  if (!pageNumbers) return Array.from(root.querySelectorAll<HTMLElement>(PAGE_ATTRIBUTE_SELECTOR));
  return pageNumbers
    .map((pageNumber) => findPageElement(root, pageNumber))
    .filter((pageElement): pageElement is HTMLElement => pageElement !== null);
}

/** Every text node of the PDF text layer(s) under `root`, in document order. */
function getTextNodes(root: HTMLElement): Text[] {
  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (isWithinPdfTextLayer(node)) textNodes.push(node as Text);
  }
  return textNodes;
}

function getTextNodesInRange(range: Range): Text[] {
  const ancestor = toElement(range.commonAncestorContainer);
  return ancestor ? getTextNodes(ancestor as HTMLElement).filter((node) => range.intersectsNode(node)) : [];
}

function joinText(textNodes: Text[]): string {
  return textNodes.map((textNode) => textNode.data).join('');
}

// ---------------------------------------------------------------------------------------------
// Indic-script safe splitting
// ---------------------------------------------------------------------------------------------

// Indic scripts (Hindi/Devanagari etc.) build one visible glyph from several code points:
// consonant + virama + consonant, consonant + matra, nukta, anusvara... Cutting a text node in the
// middle of such a cluster makes the browser shape the halves separately, which broke the
// highlight (gaps, wrong widths, misplaced marks) on Hindi PDFs.
const COMBINING_MARK = /\p{M}/u;
const ZERO_WIDTH_JOINERS = new Set(['‌', '‍']);
const VIRAMA_CHARS = new Set(['्', '্', '੍', '્', '୍', '்', '్', '್', '്']);

const isHighSurrogate = (char: string) => char >= '\ud800' && char <= '\udbff';
const isLowSurrogate = (char: string) => char >= '\udc00' && char <= '\udfff';

function isInsideCharacterCluster(text: string, offset: number): boolean {
  if (offset <= 0 || offset >= text.length) return false;
  const previousChar = text[offset - 1];
  const nextChar = text[offset];

  const nextAttachesToPrevious = COMBINING_MARK.test(nextChar) || ZERO_WIDTH_JOINERS.has(nextChar);
  const previousJoinsToNext = VIRAMA_CHARS.has(previousChar) || previousChar === '‍';
  const splitsSurrogatePair = isHighSurrogate(previousChar) && isLowSurrogate(nextChar);
  return nextAttachesToPrevious || previousJoinsToNext || splitsSurrogatePair;
}

/** Moves a selection edge to the nearest cluster boundary: starts go back, ends go forward. */
function snapToClusterBoundary(text: string, offset: number, edge: EdgeDirection): number {
  const step = edge === 'start' ? -1 : 1;
  let snapped = Math.max(0, Math.min(offset, text.length));
  while (isInsideCharacterCluster(text, snapped)) snapped += step;
  return snapped;
}

/**
 * Splits `textNode` so the part of it covered by `range` becomes its own text node, and returns it
 * (null when nothing is covered). Edges never cut through a character cluster.
 */
function splitOutRangeCoverage(textNode: Text, range: Range): Text | null {
  const startOffset = snapToClusterBoundary(
    textNode.data,
    range.startContainer === textNode ? range.startOffset : 0,
    'start',
  );
  const endOffset = snapToClusterBoundary(
    textNode.data,
    range.endContainer === textNode ? range.endOffset : textNode.length,
    'end',
  );
  if (endOffset <= startOffset) return null;

  const covered = startOffset > 0 ? textNode.splitText(startOffset) : textNode;
  if (endOffset - startOffset < covered.length) covered.splitText(endOffset - startOffset);
  return covered;
}

// ---------------------------------------------------------------------------------------------
// Highlight marks
// ---------------------------------------------------------------------------------------------

function wrapInHighlightMark(textNode: Text): void {
  const mark = document.createElement('mark');
  mark.className = 'pdf-text-highlight';
  textNode.replaceWith(mark);
  mark.appendChild(textNode);
}

function wrapInMarkLike(template: HTMLElement, textNode: Text): HTMLElement {
  const mark = template.cloneNode(false) as HTMLElement;
  mark.append(textNode);
  return mark;
}

export function isPdfTextSelection(selection: Selection | null, root: HTMLElement): selection is Selection {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false;

  const range = selection.getRangeAt(0);
  return isRangeInsideRoot(range, root) &&
    isWithinPdfTextLayer(range.startContainer) &&
    isWithinPdfTextLayer(range.endContainer);
}

export function getPdfTextSelectionPageNumbers(range: Range, root: HTMLElement): number[] {
  const startPage = getPageNumber(range.startContainer);
  const endPage = getPageNumber(range.endContainer);
  if (!startPage || !endPage || !isRangeInsideRoot(range, root)) return [];

  const firstPage = Math.min(startPage, endPage);
  const pageCount = Math.max(startPage, endPage) - firstPage + 1;
  return Array.from({ length: pageCount }, (_value, index) => firstPage + index);
}

/** Highlights the text covered by `range`; returns how many text pieces were newly highlighted. */
export function applyPdfTextHighlight(range: Range, root: HTMLElement): number {
  if (!isRangeInsideRoot(range, root)) return 0;

  const coveredParts = getTextNodesInRange(range)
    .filter((textNode) => !isInsideHighlight(textNode))
    .map((textNode) => splitOutRangeCoverage(textNode, range))
    .filter((covered): covered is Text => covered !== null);

  coveredParts.forEach(wrapInHighlightMark);
  return coveredParts.length;
}

/** Removes highlighting from the text covered by `range`; returns how many characters were cleared. */
export function removePdfTextHighlight(range: Range, root: HTMLElement): number {
  if (!isRangeInsideRoot(range, root)) return 0;

  const highlightedNodes = getTextNodesInRange(range).filter(isInsideHighlight);
  return highlightedNodes.reduce((clearedCharacters, textNode) => {
    const mark = findHighlightMark(textNode);
    const covered = mark ? splitOutRangeCoverage(textNode, range) : null;
    if (!mark || !covered) return clearedCharacters;

    // The mark wraps one text node, so splitting leaves at most one remainder on each side.
    const remainders = [covered.previousSibling, covered.nextSibling];
    const [before, after] = remainders.map((part) => (part ? wrapInMarkLike(mark, part as Text) : null));
    const replacement = [before, covered, after].filter((part): part is HTMLElement | Text => part !== null);
    mark.replaceWith(...replacement);
    return clearedCharacters + covered.length;
  }, 0);
}

/** Removes every highlight mark and band from the rendered pages (before re-applying a snapshot). */
export function clearPdfTextHighlights(root: HTMLElement): void {
  const markParents = new Set<Node>();
  root.querySelectorAll<HTMLElement>(`${PDF_TEXT_LAYER_SELECTOR} ${PDF_TEXT_HIGHLIGHT_SELECTOR}`).forEach((mark) => {
    if (mark.parentNode) markParents.add(mark.parentNode);
    mark.replaceWith(...Array.from(mark.childNodes));
  });
  markParents.forEach((parent) => parent.normalize());
  root.querySelectorAll(`.${OVERLAY_CLASS}`).forEach((overlay) => overlay.remove());
}

// ---------------------------------------------------------------------------------------------
// Highlight snapshots (what gets saved and restored)
// ---------------------------------------------------------------------------------------------

function hashText(text: string): string {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

/** Merges the highlighted text nodes into character ranges over the page's joined text. */
function collectHighlightedRanges(textNodes: Text[]): TextRange[] {
  const ranges: TextRange[] = [];
  let offset = 0;
  for (const textNode of textNodes) {
    const start = offset;
    offset += textNode.length;
    if (!isInsideHighlight(textNode)) continue;

    const previousRange = ranges[ranges.length - 1];
    if (previousRange?.end === start) previousRange.end = offset;
    else ranges.push({ start, end: offset });
  }
  return ranges;
}

export function createPdfTextHighlightSnapshot(
  root: HTMLElement,
  version: number,
  pageNumbers?: number[],
): PdfTextHighlightSnapshot {
  const highlightedPages = getRenderedPageElements(root, pageNumbers).flatMap((pageElement) => {
    const textLayer = pageElement.querySelector<HTMLElement>(PDF_TEXT_LAYER_SELECTOR);
    const pageNumber = pageElement.dataset.pageNumber;
    if (!pageNumber || !textLayer) return [];

    const textNodes = getTextNodes(textLayer);
    const ranges = collectHighlightedRanges(textNodes);
    const pageHighlight: PageHighlight = { textHash: hashText(joinText(textNodes)), ranges };
    return ranges.length > 0 ? [[pageNumber, pageHighlight] as const] : [];
  });

  return { version, pages: Object.fromEntries(highlightedPages) };
}

const isValidTextRange = (range: TextRange | null | undefined): range is TextRange =>
  !!range &&
  Number.isInteger(range.start) &&
  Number.isInteger(range.end) &&
  range.start >= 0 &&
  range.end > range.start &&
  range.end <= MAX_TEXT_OFFSET;

function isValidPageHighlight(pageNumber: string, page: PageHighlight | null | undefined): boolean {
  if (!/^[1-9]\d*$/.test(pageNumber) || !page) return false;
  if (typeof page.textHash !== 'string' || !/^[a-f0-9]{1,8}$/i.test(page.textHash)) return false;
  if (!Array.isArray(page.ranges)) return false;

  // Ranges must be valid and sorted without overlapping.
  return page.ranges.every((range, index) =>
    isValidTextRange(range) && range.start >= (page.ranges[index - 1]?.end ?? 0));
}

export function parsePdfTextHighlightSnapshot(serialized: string, version: number): PdfTextHighlightSnapshot {
  const value: unknown = JSON.parse(serialized);
  if (!value || typeof value !== 'object') throw new Error('Invalid PDF highlight data.');

  const snapshot = value as Partial<PdfTextHighlightSnapshot>;
  const pages = snapshot.pages;
  const hasPagesObject = !!pages && typeof pages === 'object' && !Array.isArray(pages);
  if (snapshot.version !== version || !hasPagesObject) throw new Error('Unsupported PDF highlight data.');

  const allPagesValid = Object.entries(pages).every(([pageNumber, page]) => isValidPageHighlight(pageNumber, page));
  if (!allPagesValid) throw new Error('Invalid PDF highlight page data.');

  return snapshot as PdfTextHighlightSnapshot;
}

/** Index of the last text node that starts at or before `position` (binary search). */
function findNodeIndexAt(nodeStarts: number[], position: number): number {
  let low = 0;
  let high = nodeStarts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (nodeStarts[middle] <= position) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Builds a live DOM Range for saved character offsets; null when the text no longer matches. */
function createRangeFromOffsets(textNodes: Text[], nodeStarts: number[], { start, end }: TextRange): Range | null {
  if (textNodes.length === 0) return null;
  const startIndex = findNodeIndexAt(nodeStarts, start);
  const endIndex = findNodeIndexAt(nodeStarts, end - 1);
  const startOffset = start - nodeStarts[startIndex];
  const endOffset = end - nodeStarts[endIndex];
  const fitsInNodes = startOffset < textNodes[startIndex].length && endOffset <= textNodes[endIndex].length;
  if (!fitsInNodes) return null;

  const range = document.createRange();
  range.setStart(textNodes[startIndex], startOffset);
  range.setEnd(textNodes[endIndex], endOffset);
  return range;
}

function restorePageHighlights(pageElement: HTMLElement, page: PageHighlight): void {
  const textLayer = pageElement.querySelector<HTMLElement>(PDF_TEXT_LAYER_SELECTOR);
  if (!textLayer) return;

  const textNodes = getTextNodes(textLayer);
  if (hashText(joinText(textNodes)) !== page.textHash) return;

  let runningOffset = 0;
  const nodeStarts = textNodes.map((textNode) => {
    const nodeStart = runningOffset;
    runningOffset += textNode.length;
    return nodeStart;
  });
  // Build every range first: live Ranges follow the text splits made while highlighting.
  page.ranges
    .map((range) => createRangeFromOffsets(textNodes, nodeStarts, range))
    .filter((range): range is Range => range !== null)
    .forEach((range) => applyPdfTextHighlight(range, textLayer));
  paintPageHighlightOverlay(pageElement);
}

export function restorePdfTextHighlights(
  root: HTMLElement,
  snapshot: PdfTextHighlightSnapshot,
  pageNumbers?: number[],
): void {
  const pageNumbersToRestore = pageNumbers?.map(String) ?? Object.keys(snapshot.pages);
  pageNumbersToRestore.forEach((pageNumber) => {
    const page = snapshot.pages[pageNumber];
    const pageElement = page ? findPageElement(root, pageNumber) : null;
    if (page && pageElement) restorePageHighlights(pageElement, page);
  });
}

// ---------------------------------------------------------------------------------------------
// Drag area (position based, because Indic text pieces are stored out of reading order)
// ---------------------------------------------------------------------------------------------

/** Puts the two drag points in reading order (top-to-bottom, then left-to-right). */
function orderDragPoints(from: PdfDragPoint, to: PdfDragPoint): { start: PdfDragPoint; end: PdfDragPoint } {
  const isOnSameLine = Math.abs(from.y - to.y) < SAME_LINE_TOLERANCE_PX;
  const fromReadsFirst = isOnSameLine ? from.x <= to.x : from.y < to.y;
  return fromReadsFirst ? { start: from, end: to } : { start: to, end: from };
}

/** True when a text piece lies between the drag start and end in reading order. */
function isPieceInsideDragArea(pieceBox: DOMRect, start: PdfDragPoint, end: PdfDragPoint): boolean {
  const halfLineHeight = pieceBox.height / 2;
  const centerX = pieceBox.left + pieceBox.width / 2;
  const centerY = pieceBox.top + halfLineHeight;
  const isOnStartLine = Math.abs(centerY - start.y) <= halfLineHeight;
  const isOnEndLine = Math.abs(centerY - end.y) <= halfLineHeight;

  const isBeforeStart = centerY < start.y - halfLineHeight || (isOnStartLine && centerX < start.x);
  const isAfterEnd = centerY > end.y + halfLineHeight || (isOnEndLine && centerX > end.x);
  return !isBeforeStart && !isAfterEnd;
}

const hasLayout = (box: DOMRect) => box.width > 0 && box.height > 0;

function getTextNodesOfPiece(piece: HTMLElement): Text[] {
  const ownAndMarkedChildren = [piece, ...Array.from(piece.querySelectorAll(PDF_TEXT_HIGHLIGHT_SELECTOR))];
  return ownAndMarkedChildren
    .flatMap((parent) => Array.from(parent.childNodes))
    .filter((child): child is Text => child.nodeType === Node.TEXT_NODE && (child as Text).length > 0);
}

/** Text nodes of every piece inside the drag area. */
export function getTextNodesInDragArea(root: HTMLElement, from: PdfDragPoint, to: PdfDragPoint): Text[] {
  const { start, end } = orderDragPoints(from, to);
  return Array.from(root.querySelectorAll<HTMLElement>(`${PDF_TEXT_LAYER_SELECTOR} ${TEXT_PIECE_SELECTOR}`))
    .filter((piece) => {
      const pieceBox = piece.getBoundingClientRect();
      return hasLayout(pieceBox) && isPieceInsideDragArea(pieceBox, start, end);
    })
    .flatMap(getTextNodesOfPiece);
}

/** Highlights whole text nodes; returns how many were newly highlighted. */
export function highlightTextNodes(textNodes: Text[]): number {
  const unhighlighted = textNodes.filter((textNode) => textNode.parentNode && !isInsideHighlight(textNode));
  unhighlighted.forEach(wrapInHighlightMark);
  return unhighlighted.length;
}

/** Removes highlighting from whole text nodes; returns how many marks were removed. */
export function unhighlightTextNodes(textNodes: Text[]): number {
  // A mark wraps exactly one text node, so unwrapping it clears just that piece.
  const marks = new Set(textNodes.map(findHighlightMark).filter((mark): mark is HTMLElement => mark !== null));
  marks.forEach((mark) => mark.replaceWith(...Array.from(mark.childNodes)));
  return marks.size;
}

// ---------------------------------------------------------------------------------------------
// Painting: one continuous band per highlighted line
// ---------------------------------------------------------------------------------------------

const getCenterY = (box: ClientBox) => (box.top + box.bottom) / 2;
const getHeight = (box: ClientBox) => box.bottom - box.top;

/** Splits pieces into visual lines (top to bottom), each line sorted left to right. */
function groupPiecesIntoLines(pieces: TextPiece[]): TextPiece[][] {
  const lines: TextPiece[][] = [];
  const topToBottom = [...pieces].sort((a, b) => getCenterY(a.box) - getCenterY(b.box));
  topToBottom.forEach((piece) => {
    const currentLine = lines[lines.length - 1];
    const lineBox = currentLine?.[0].box;
    const isOnCurrentLine = !!lineBox && Math.abs(getCenterY(piece.box) - getCenterY(lineBox)) <= getHeight(lineBox) / 2;
    if (isOnCurrentLine) currentLine.push(piece);
    else lines.push([piece]);
  });
  return lines.map((line) => line.sort((a, b) => a.box.left - b.box.left));
}

const extendBand = (band: ClientBox, box: ClientBox): ClientBox => ({
  left: band.left,
  right: Math.max(band.right, box.right),
  top: Math.min(band.top, box.top),
  bottom: Math.max(band.bottom, box.bottom),
});

/**
 * Joins runs of consecutive highlighted pieces on one line into bands. A band only breaks at a piece
 * that is not highlighted, so stretches the text layer has no piece for (Hindi PDFs mis-measure some
 * pieces) stay covered when both sides are highlighted.
 */
function mergeLineIntoBands(line: TextPiece[]): ClientBox[] {
  const bands: ClientBox[] = [];
  let openBand: ClientBox | null = null;
  const closeBand = () => {
    if (openBand) bands.push(openBand);
    openBand = null;
  };

  for (const { box, isHighlighted } of line) {
    if (!isHighlighted) closeBand();
    else openBand = openBand ? extendBand(openBand, box) : { ...box };
  }
  closeBand();
  return bands;
}

const buildLineBands = (pieces: TextPiece[]): ClientBox[] =>
  groupPiecesIntoLines(pieces).flatMap(mergeLineIntoBands);

/**
 * Boxes of a page's text pieces. `isHighlighted` decides which pieces the bands should cover and
 * receives the piece's full box so callers do not measure it again.
 */
function getTextPieces(textLayer: HTMLElement, isHighlighted: (piece: HTMLElement, pieceBox: DOMRect) => boolean): TextPiece[] {
  return Array.from(textLayer.querySelectorAll<HTMLElement>(TEXT_PIECE_SELECTOR)).flatMap((piece) => {
    const pieceBox = piece.getBoundingClientRect();
    // A partly highlighted piece (selection edge, partial erase) is drawn from just its marked run.
    const mark = piece.querySelector<HTMLElement>(PDF_TEXT_HIGHLIGHT_SELECTOR);
    const isFullyMarked = !mark || (mark.textContent?.length ?? 0) >= (piece.textContent?.length ?? 0);
    const drawnBox = isFullyMarked ? pieceBox : mark.getBoundingClientRect();
    if (!hasLayout(drawnBox)) return [];

    const box: ClientBox = { left: drawnBox.left, right: drawnBox.right, top: drawnBox.top, bottom: drawnBox.bottom };
    return [{ box, isHighlighted: isHighlighted(piece, pieceBox) }];
  });
}

/** Draws the bands as an overlay at the start of the text layer (replacing any previous one). */
function renderBandOverlay(textLayer: HTMLElement, bands: ClientBox[], overlayClassName: string, bandClassName: string): void {
  textLayer.querySelector(`.${overlayClassName}`)?.remove();
  if (bands.length === 0) return;

  // The text layer is CSS-scaled for zoom; convert screen pixels back to its own coordinate space.
  const layerBox = textLayer.getBoundingClientRect();
  const zoomScale = layerBox.width / (textLayer.offsetWidth || layerBox.width) || 1;
  const bandElements = bands.map((band) => {
    const bandElement = document.createElement('div');
    bandElement.className = bandClassName;
    bandElement.style.left = `${(band.left - layerBox.left) / zoomScale}px`;
    bandElement.style.top = `${(band.top - layerBox.top) / zoomScale}px`;
    bandElement.style.width = `${(band.right - band.left) / zoomScale}px`;
    bandElement.style.height = `${getHeight(band) / zoomScale}px`;
    return bandElement;
  });

  const overlay = document.createElement('div');
  overlay.className = overlayClassName;
  overlay.append(...bandElements);
  textLayer.prepend(overlay);
}

/**
 * Paints each highlighted line as one continuous band behind the text.
 * Hindi PDFs split a line into many small text pieces that do not tile it, so a per-piece
 * background leaves gaps. The <mark> elements stay as the source of truth; this only draws them.
 */
export function paintPageHighlightOverlay(pageElement: HTMLElement): void {
  const textLayer = pageElement.querySelector<HTMLElement>(PDF_TEXT_LAYER_SELECTOR);
  if (!textLayer) return;

  const hasHighlights = textLayer.querySelector(PDF_TEXT_HIGHLIGHT_SELECTOR) !== null;
  const bands = hasHighlights
    ? buildLineBands(getTextPieces(textLayer, (piece) => piece.querySelector(PDF_TEXT_HIGHLIGHT_SELECTOR) !== null))
    : [];
  renderBandOverlay(textLayer, bands, OVERLAY_CLASS, HIGHLIGHT_BAND_CLASS);
}

export function repaintPdfHighlightOverlays(root: HTMLElement, pageNumbers?: number[]): void {
  getRenderedPageElements(root, pageNumbers).forEach(paintPageHighlightOverlay);
}

/**
 * Live feedback while dragging: paints exactly the pieces the drag will highlight (or erase), so
 * what you see during the drag matches the result, including pieces the browser selection skips.
 */
export function paintPdfDragPreview(
  root: HTMLElement,
  from: PdfDragPoint,
  to: PdfDragPoint,
  kind: PdfDragPreviewKind,
): void {
  const { start, end } = orderDragPoints(from, to);
  const isErasing = kind === 'erase';
  const bandClassName = isErasing ? ERASE_PREVIEW_BAND_CLASS : HIGHLIGHT_BAND_CLASS;
  const isPieceToPreview = (piece: HTMLElement, pieceBox: DOMRect) =>
    isPieceInsideDragArea(pieceBox, start, end) &&
    (!isErasing || piece.querySelector(PDF_TEXT_HIGHLIGHT_SELECTOR) !== null);

  root.querySelectorAll<HTMLElement>(PDF_TEXT_LAYER_SELECTOR).forEach((textLayer) => {
    const layerBox = textLayer.getBoundingClientRect();
    const isLayerOutsideDrag = layerBox.bottom < start.y || layerBox.top > end.y;
    const bands = isLayerOutsideDrag ? [] : buildLineBands(getTextPieces(textLayer, isPieceToPreview));
    renderBandOverlay(textLayer, bands, PREVIEW_OVERLAY_CLASS, bandClassName);
  });
}

export function clearPdfDragPreview(root: HTMLElement): void {
  root.querySelectorAll(`.${PREVIEW_OVERLAY_CLASS}`).forEach((overlay) => overlay.remove());
}
