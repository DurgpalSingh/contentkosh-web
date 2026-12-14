import { deviceKey, readStored, writeStored } from './deviceStorage';
import { PDF_VIEWER_READING_MODES, type PdfReadingMode } from './viewerConfig';

/** Identifies whose preferences for which content these are. Stored on this device only. */
export type PdfPreferenceScope = {
  businessId?: number;
  userId?: number;
  contentId?: number;
};

type PdfPreferences = {
  pageIndex?: number;
  readingMode?: PdfReadingMode;
};

/** Without a content id there is nothing stable to remember a file by. */
function storageKey({ businessId, userId, contentId }: PdfPreferenceScope): string | null {
  return contentId === undefined ? null : deviceKey(businessId, userId, contentId);
}

export function loadPdfPreferences(scope: PdfPreferenceScope): PdfPreferences {
  const stored = readStored<PdfPreferences>(storageKey(scope));
  return {
    pageIndex: Number.isInteger(stored?.pageIndex) ? stored?.pageIndex : undefined,
    readingMode: PDF_VIEWER_READING_MODES.find((mode) => mode === stored?.readingMode),
  };
}

export function savePdfPreferences(scope: PdfPreferenceScope, changes: PdfPreferences): void {
  writeStored(storageKey(scope), { ...loadPdfPreferences(scope), ...changes });
}
