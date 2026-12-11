import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sliceText, type PageRef } from '@embedpdf/engine-core/runtime';
import { useCapability, usePageList } from '@embedpdf/react/runtime';
import { useSelection } from '@embedpdf/react/selection';
import { PdfTextHighlightsService } from '@/lib/api/services/PdfTextHighlightsService';
import { deviceKey } from '@/lib/pdf-viewer/deviceStorage';
import {
  addHighlight,
  createHighlightId,
  removeHighlight,
  setHighlightNote,
  trimBlankEnds,
  type HighlightColor,
  type HighlightPages,
  type HighlightSnapshot,
} from '@/lib/pdf-viewer/highlights';
import { createHighlightSync, type HighlightSaveStatus, type HighlightSync } from '@/lib/pdf-viewer/highlightSync';
import { loadHighlights } from '@/lib/pdf-viewer/loadHighlights';
import type { PdfPreferenceScope } from '@/lib/pdf-viewer/viewerPreferences';
import { DocumentHandleToken } from './engine';

const MAX_UNDO_STEPS = 50;

export type HighlightRef = { pageNumber: number; id: string };

type UseHighlightsOptions = {
  scope: PdfPreferenceScope;
  /** Highlighting is off when undefined (only students highlight). */
  highlightContentId?: number;
  bytes: Uint8Array;
  onUnsavedChangesChange?: (hasUnsavedChanges: boolean) => void;
  onRegisterHighlightSave?: (save: (() => Promise<boolean>) | null) => void;
  onRegisterHighlightDiscard?: (discard: (() => void) | null) => void;
};

type LoadPhase = 'loading' | 'ready' | 'error';

/** Loads, edits and saves the highlights of one document. */
export function useHighlights({
  scope,
  highlightContentId,
  bytes,
  onUnsavedChangesChange,
  onRegisterHighlightSave,
  onRegisterHighlightDiscard,
}: UseHighlightsOptions) {
  const enabled = highlightContentId !== undefined;
  const documentHandle = useCapability(DocumentHandleToken);
  const selection = useSelection();
  const pageList = usePageList();
  const pageRefs = useRef<PageRef[]>([]);
  pageRefs.current = pageList.map((page) => page.ref);
  const hasPages = pageList.length > 0;

  const [pages, setPages] = useState<HighlightPages>({});
  const [phase, setPhase] = useState<LoadPhase>('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveStatus, setSaveStatus] = useState<HighlightSaveStatus>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const [undoDepth, setUndoDepth] = useState(0);
  const pagesRef = useRef<HighlightPages>({});
  const history = useRef<HighlightPages[]>([]);
  const unmatchedRef = useRef<HighlightSnapshot['unmatched']>(undefined);
  const syncRef = useRef<HighlightSync | null>(null);

  const showPages = useCallback((next: HighlightPages) => {
    pagesRef.current = next;
    setPages(next);
  }, []);

  const save = useCallback((next: HighlightPages) => {
    const unmatched = unmatchedRef.current;
    syncRef.current?.change({ version: 2, pages: next, ...(unmatched ? { unmatched } : {}) });
  }, []);

  const storageKey = deviceKey('pending-highlights', scope.businessId, scope.userId, highlightContentId);

  useEffect(() => {
    if (highlightContentId === undefined) return;
    const sync = createHighlightSync({
      storageKey,
      save: (latest) => PdfTextHighlightsService.savePdfTextHighlights<HighlightSnapshot>(highlightContentId, latest),
      onStatus: setSaveStatus,
    });
    syncRef.current = sync;
    const retry = () => void sync.flush();
    const warnBeforeClosing = (event: BeforeUnloadEvent) => {
      if (sync.hasUnsavedChanges()) event.preventDefault();
    };
    window.addEventListener('online', retry);
    window.addEventListener('beforeunload', warnBeforeClosing);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('beforeunload', warnBeforeClosing);
      // Closing within the save delay must not drop the last change.
      void sync.flush();
      syncRef.current = null;
    };
  }, [highlightContentId, storageKey]);

  useEffect(() => {
    if (highlightContentId === undefined || !hasPages) return;
    let cancelled = false;
    setPhase('loading');
    history.current = [];
    setUndoDepth(0);

    loadHighlights({
      contentId: highlightContentId,
      storageKey,
      bytes,
      documentHandle: documentHandle.handle(),
      pageRefs: pageRefs.current,
    }).then(
      ({ snapshot, isUnsaved, lostCount }) => {
        if (cancelled) return;
        unmatchedRef.current = snapshot.unmatched;
        showPages(snapshot.pages);
        if (isUnsaved) save(snapshot.pages);
        if (lostCount > 0) {
          setNotice(`${lostCount} old highlight(s) could not be moved to the new viewer. Their saved data has been kept.`);
        }
        setPhase('ready');
      },
      (error: unknown) => {
        if (cancelled) return;
        console.error('Failed to load PDF highlights:', error);
        // Editing stays off: saving now could overwrite highlights that failed to load.
        setPhase('error');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [bytes, documentHandle, hasPages, highlightContentId, loadAttempt, save, showPages, storageKey]);

  const commit = useCallback((next: HighlightPages) => {
    history.current = [...history.current, pagesRef.current].slice(-MAX_UNDO_STEPS);
    setUndoDepth(history.current.length);
    showPages(next);
    save(next);
  }, [save, showPages]);

  /** Highlights the selected text and returns the first highlight created. */
  const highlightSelection = useCallback(async (color: HighlightColor): Promise<HighlightRef | null> => {
    const range = selection.getSnapshot().range;
    if (!range) return null;
    const indexOf = (ref: PageRef) => pageRefs.current.findIndex((page) => page.objectNumber === ref.objectNumber);
    const firstIndex = indexOf(range.start.page);
    const lastIndex = indexOf(range.end.page);
    selection.clear();
    if (firstIndex < 0) return null;

    const snapshots = await Promise.all(
      pageRefs.current.slice(firstIndex, lastIndex + 1).map((ref) => documentHandle.handle().page(ref).text.get())
    );
    let next = pagesRef.current;
    let first: HighlightRef | null = null;
    for (const [offset, snapshot] of snapshots.entries()) {
      const pageIndex = firstIndex + offset;
      const readText = (start: number, count: number) => sliceText(snapshot, { start, count });
      const from = pageIndex === firstIndex ? range.start.index : 0;
      const to = pageIndex === lastIndex ? range.end.index : snapshot.charCount;
      const run = trimBlankEnds(from, to - from, readText);
      if (run.count <= 0) continue;

      const id = createHighlightId();
      first ??= { pageNumber: pageIndex + 1, id };
      next = addHighlight(next, pageIndex + 1, { id, ...run, color, text: readText(run.start, run.count) }, readText);
    }
    if (first) commit(next);
    return first;
  }, [commit, documentHandle, selection]);

  const undo = useCallback(() => {
    const previous = history.current.pop();
    if (!previous) return;
    setUndoDepth(history.current.length);
    showPages(previous);
    save(previous);
  }, [save, showPages]);

  const flush = useCallback(() => syncRef.current?.flush() ?? Promise.resolve(false), []);
  const discard = useCallback(() => syncRef.current?.discard(), []);

  useEffect(() => {
    if (!enabled) return;
    onRegisterHighlightSave?.(flush);
    onRegisterHighlightDiscard?.(discard);
    return () => {
      onRegisterHighlightSave?.(null);
      onRegisterHighlightDiscard?.(null);
    };
  }, [discard, enabled, flush, onRegisterHighlightDiscard, onRegisterHighlightSave]);

  // Only a failed save is worth stopping the user for; a pending one is flushed on close.
  useEffect(() => {
    onUnsavedChangesChange?.(saveStatus === 'error');
  }, [onUnsavedChangesChange, saveStatus]);

  return useMemo(() => ({
    enabled,
    phase,
    pages,
    saveStatus,
    notice,
    canUndo: undoDepth > 0,
    count: Object.values(pages).reduce((total, highlights) => total + highlights.length, 0),
    highlightSelection,
    remove: (target: HighlightRef) => commit(removeHighlight(pagesRef.current, target.pageNumber, target.id)),
    setNote: (target: HighlightRef, note: string) =>
      commit(setHighlightNote(pagesRef.current, target.pageNumber, target.id, note)),
    clearAll: () => commit({}),
    undo,
    retrySave: () => void flush(),
    retryLoad: () => setLoadAttempt((attempt) => attempt + 1),
    dismissNotice: () => setNotice(null),
  }), [commit, enabled, flush, highlightSelection, notice, pages, phase, saveStatus, undo, undoDepth]);
}

export type HighlightController = ReturnType<typeof useHighlights>;
