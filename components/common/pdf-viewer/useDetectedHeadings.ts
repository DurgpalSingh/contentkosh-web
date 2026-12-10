import { useEffect, useState } from 'react';
import { sliceText } from '@embedpdf/engine-core/runtime';
import { useCapability, usePageList } from '@embedpdf/react/runtime';
import { useOutlineState } from '@embedpdf/react/outline';
import {
  areFileNameBookmarks,
  detectHeadings,
  linesFromRuns,
  type DetectedHeading,
  type TextLine,
} from '@/lib/pdf-viewer/headings';
import { readStored, writeStored } from '@/lib/pdf-viewer/deviceStorage';
import { DocumentHandleToken } from './engine';

/** Found headings are refreshed after this many pages, so a long book fills in as it is read. */
const PROGRESS_PAGES = 20;

/** Bump when the detection rules change, so stored results are read again. */
const CACHE_VERSION = 6;

type StoredHeadings = { version: number; pageCount: number; headings: DetectedHeading[] };

export type DetectedHeadings = {
  /** False while the PDF's own bookmarks are good enough to show. */
  active: boolean;
  headings: DetectedHeading[];
  scannedPages: number;
  pageCount: number;
  done: boolean;
};

/** Reads the whole book for headings when its bookmarks are missing or are only file names. */
export function useDetectedHeadings(storageKey: string | null): DetectedHeadings {
  const documentHandle = useCapability(DocumentHandleToken);
  const pageList = usePageList();
  const { rows, status } = useOutlineState();
  const [result, setResult] = useState({ headings: [] as DetectedHeading[], scannedPages: 0, done: false });

  const outlineSettled = status !== 'idle' && status !== 'loading';
  const topTitles = rows.filter((row) => row.depth === 0).map((row) => row.item.title);
  const active = (rows.length > 0 || outlineSettled) && (rows.length === 0 || areFileNameBookmarks(topTitles));
  const pageCount = pageList.length;

  useEffect(() => {
    if (!active || pageCount === 0) return;
    let cancelled = false;

    const stored = readStored<StoredHeadings>(storageKey);
    if (stored?.version === CACHE_VERSION && stored.pageCount === pageCount) {
      setResult({ headings: stored.headings, scannedPages: pageCount, done: true });
      return;
    }

    const scan = async () => {
      const lines: TextLine[] = [];
      for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
        const text = documentHandle.handle().page(pageList[pageIndex].ref).text;
        const [snapshot, layout] = await Promise.all([text.get(), text.layout()]);
        if (cancelled) return;
        lines.push(...linesFromRuns(pageIndex, layout.runs, (start, count) => sliceText(snapshot, { start, count })));
        if ((pageIndex + 1) % PROGRESS_PAGES === 0) {
          setResult({ headings: detectHeadings(lines, pageIndex + 1), scannedPages: pageIndex + 1, done: false });
        }
      }
      const headings = detectHeadings(lines, pageCount);
      setResult({ headings, scannedPages: pageCount, done: true });
      writeStored(storageKey, { version: CACHE_VERSION, pageCount, headings });
    };

    scan().catch((error: unknown) => {
      if (cancelled) return;
      console.error('Failed to detect PDF headings:', error);
      setResult((current) => ({ ...current, done: true }));
    });
    return () => {
      cancelled = true;
    };
    // The page list is read through its length: its identity changes without the pages changing.
  }, [active, documentHandle, pageCount, storageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return { active, pageCount, ...result };
}
