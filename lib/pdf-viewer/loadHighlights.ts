import type { DocumentHandle, PageRef } from '@embedpdf/engine-core/runtime';
import { PdfTextHighlightsService } from '@/lib/api/services/PdfTextHighlightsService';
import type { PdfTextHighlightSnapshot } from '@/lib/contentFileViewer.config';
import { convertLegacyHighlights } from './convertLegacyHighlights';
import type { HighlightSnapshot } from './highlights';
import { loadPendingHighlights } from './highlightSync';

type LoadHighlightsOptions = {
  contentId: number;
  storageKey: string;
  bytes: Uint8Array;
  documentHandle: DocumentHandle;
  pageRefs: PageRef[];
};

export type LoadedHighlights = {
  snapshot: HighlightSnapshot;
  /** The server does not hold this yet, so it has to be saved. */
  isUnsaved: boolean;
  /** Old highlights that could not be moved over during this load. */
  lostCount: number;
};

/** Unsaved changes on this device win over the server; old highlights are converted on the way. */
export async function loadHighlights({
  contentId,
  storageKey,
  bytes,
  documentHandle,
  pageRefs,
}: LoadHighlightsOptions): Promise<LoadedHighlights> {
  const pending = loadPendingHighlights(storageKey);
  if (pending) return { snapshot: pending, isUnsaved: true, lostCount: 0 };

  const stored = await PdfTextHighlightsService.getPdfTextHighlights<PdfTextHighlightSnapshot | HighlightSnapshot>(contentId);
  if (stored.version === 2) return { snapshot: stored as HighlightSnapshot, isUnsaved: false, lostCount: 0 };

  const legacy = stored as PdfTextHighlightSnapshot;
  if (Object.keys(legacy.pages).length === 0) {
    return { snapshot: { version: 2, pages: {} }, isUnsaved: false, lostCount: 0 };
  }

  const snapshot = await convertLegacyHighlights(legacy, bytes, documentHandle, pageRefs);
  const lostCount = Object.values(snapshot.unmatched ?? {}).reduce((total, page) => total + page.ranges.length, 0);
  console.info(`Converted old PDF highlights of content ${contentId}; ${lostCount} unmatched.`);
  return { snapshot, isUnsaved: true, lostCount };
}
