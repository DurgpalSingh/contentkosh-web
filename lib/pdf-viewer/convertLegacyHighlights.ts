import { charRangeForTextOffsets, sliceText, type DocumentHandle, type PageRef, type PageTextSnapshot } from '@embedpdf/engine-core/runtime';
import { CONTENT_FILE_VIEWER_PDF, type PdfTextHighlightSnapshot } from '@/lib/contentFileViewer.config';
import { addHighlight, createHighlightId, type HighlightPages, type HighlightSnapshot } from './highlights';
import { hashText } from './legacyHash';
import { findLegacyHighlight } from './legacyHighlightMatch';

type LegacyPage = PdfTextHighlightSnapshot['pages'][string];

type PageConversion = {
  pages: HighlightPages;
  /** The old ranges of this page that could not be located. */
  missed: LegacyPage['ranges'];
};

function convertRanges(
  pages: HighlightPages,
  pageNumber: number,
  ranges: LegacyPage['ranges'],
  oldText: string,
  snapshot: PageTextSnapshot
): PageConversion {
  const readText = (start: number, count: number) => sliceText(snapshot, { start, count });
  const located = ranges.map((range) => ({ range, span: findLegacyHighlight(oldText, range, snapshot.text) }));

  return {
    pages: located.reduce((result, { span }) => {
      if (!span) return result;
      const characters = charRangeForTextOffsets(snapshot, span);
      const text = readText(characters.start, characters.count);
      return addHighlight(result, pageNumber, { id: createHighlightId(), color: 'yellow', ...characters, text }, readText);
    }, pages),
    missed: located.filter(({ span }) => !span).map(({ range }) => range),
  };
}

/**
 * Relocates version 1 highlights (offsets into pdf.js page text) onto the new
 * engine's page text. Highlights that cannot be located are kept unchanged, not guessed.
 */
export async function convertLegacyHighlights(
  legacy: PdfTextHighlightSnapshot,
  bytes: Uint8Array,
  documentHandle: DocumentHandle,
  pageRefs: PageRef[]
): Promise<HighlightSnapshot> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = CONTENT_FILE_VIEWER_PDF.workerSrc;
  const task = pdfjs.getDocument({ data: bytes.slice(), wasmUrl: CONTENT_FILE_VIEWER_PDF.wasmUrl });

  const convertPage = async (pages: HighlightPages, pageNumber: number, saved: LegacyPage): Promise<PageConversion> => {
    const pageRef = pageRefs[pageNumber - 1];
    if (!pageRef) return { pages, missed: saved.ranges };
    const content = await (await (await task.promise).getPage(pageNumber)).getTextContent();
    const oldText = content.items.map((item) => ('str' in item ? item.str : '')).join('');
    // Offsets mean nothing if the page text has changed since they were saved.
    if (hashText(oldText) !== saved.textHash) return { pages, missed: saved.ranges };
    const snapshot = await documentHandle.page(pageRef).text.get();
    return convertRanges(pages, pageNumber, saved.ranges, oldText, snapshot);
  };

  let pages: HighlightPages = {};
  const unmatched: PdfTextHighlightSnapshot['pages'] = {};
  try {
    for (const [pageKey, saved] of Object.entries(legacy.pages)) {
      const converted = await convertPage(pages, Number(pageKey), saved);
      pages = converted.pages;
      if (converted.missed.length > 0) unmatched[pageKey] = { textHash: saved.textHash, ranges: converted.missed };
    }
  } finally {
    await task.destroy();
  }

  return { version: 2, pages, ...(Object.keys(unmatched).length > 0 ? { unmatched } : {}) };
}
