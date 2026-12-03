'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CONTENT_FILE_VIEWER_DEFAULT_DEVICE_PIXEL_RATIO,
  CONTENT_FILE_VIEWER_PDF,
  CONTENT_FILE_VIEWER_PDF_HIGHLIGHT,
  CONTENT_FILE_VIEWER_PDF_SPEECH_API,
  CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL,
  type PdfTextHighlightSnapshot,
  type ContentFileViewerPdfSelectionTool,
} from '@/lib/contentFileViewer.config';
import { PdfTextHighlightsService } from '@/lib/api/services/PdfTextHighlightsService';
import { PdfCanvasToolbar } from './PdfCanvasToolbar';
import { usePdfSpeech } from './usePdfSpeech';
import {
  applyPdfTextHighlight,
  createPdfTextHighlightSnapshot,
  getPdfTextSelectionPageNumbers,
  isPdfTextSelection,
  parsePdfTextHighlightSnapshot,
  removePdfTextHighlight,
  restorePdfTextHighlights,
} from './pdfTextHighlight';

export type PdfCanvasPreviewProps = {
  blob?: Blob;
  url?: string;
  title: string;
  enableHighlight?: boolean;
  highlightUserId?: number;
  highlightContentId?: number;
  onUnsavedChangesChange?: (hasUnsavedChanges: boolean) => void;
  onRegisterHighlightSave?: (save: (() => Promise<boolean>) | null) => void;
  onReady: () => void;
  onError: (error?: unknown) => void;
};

const MIN_ZOOM = 50;
const MAX_ZOOM = 200;

/** Renders PDF pages on demand and prepares audio text progressively with pdf.js. */
export function PdfCanvasPreview({
  blob,
  url,
  title,
  enableHighlight = false,
  highlightUserId,
  highlightContentId,
  onUnsavedChangesChange,
  onRegisterHighlightSave,
  onReady,
  onError,
}: PdfCanvasPreviewProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const renderPdfPageRef = useRef<((pageNumber: number) => Promise<void>) | null>(null);
  const zoomRef = useRef(100);
  const highlightSnapshotRef = useRef<PdfTextHighlightSnapshot | null>(null);
  const highlightSavePromiseRef = useRef<Promise<boolean> | null>(null);
  const hasUnsavedHighlightsRef = useRef(false);
  const pageInputDirtyRef = useRef(false);
  const pendingPageRef = useRef<number | null>(null);
  const selectionToolRef = useRef<ContentFileViewerPdfSelectionTool>(null);

  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [zoom, setZoom] = useState(100);
  const [documentReady, setDocumentReady] = useState(false);
  const [selectionTool, setSelectionTool] = useState<ContentFileViewerPdfSelectionTool>(null);
  const [highlightSyncError, setHighlightSyncError] = useState(false);
  const [highlightDataReady, setHighlightDataReady] = useState(!enableHighlight);
  const [hasUnsavedHighlights, setHasUnsavedHighlights] = useState(false);
  const [isSavingHighlights, setIsSavingHighlights] = useState(false);
  const legacyHighlightStorageKey = highlightUserId && highlightContentId
    ? CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.legacyStorageKey(highlightUserId, highlightContentId)
    : null;

  const pdfSpeech = usePdfSpeech();
  const {
    cachePdfPageText,
    configurePdfAudio,
    resetPdfSpeech,
    setSpeechPreparing,
  } = pdfSpeech;

  const updateUnsavedHighlights = useCallback((hasUnsavedChanges: boolean) => {
    hasUnsavedHighlightsRef.current = hasUnsavedChanges;
    setHasUnsavedHighlights(hasUnsavedChanges);
    onUnsavedChangesChange?.(hasUnsavedChanges);
  }, [onUnsavedChangesChange]);

  const goToPage = (page: number) => {
    if (!Number.isInteger(page) || page < 1 || page > pageCount) return;
    pageInputDirtyRef.current = false;
    setCurrentPage(page);
    setPageInput(String(page));
    const target = containerRef.current?.querySelector<HTMLElement>(`[data-page-number="${page}"]`);
    if (target) {
      pendingPageRef.current = null;
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      void renderPdfPageRef.current?.(page);
    } else {
      pendingPageRef.current = page;
    }
  };

  const submitPageInput = (): number => {
    const page = Number(pageInput);
    if (!Number.isInteger(page) || page < 1 || page > pageCount) {
      pageInputDirtyRef.current = false;
      setPageInput(String(currentPage));
      return currentPage;
    }
    pageInputDirtyRef.current = false;
    if (page !== currentPage || pageInput !== String(page)) {
      goToPage(page);
    }
    return page;
  };

  const getFitWidthZoom = () => {
    const baseWidth = Number(
      containerRef.current?.querySelector<HTMLElement>('.pdf-page-surface')?.dataset.baseWidth
    );
    const availableWidth = (scrollContainerRef.current?.clientWidth ?? 0) - CONTENT_FILE_VIEWER_PDF.horizontalPaddingPx;
    if (!baseWidth || availableWidth <= 0) return 100;
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round((availableWidth / baseWidth) * 100)));
  };

  const handleSpeechToggle = () => {
    const startPage = pageInputDirtyRef.current ? submitPageInput() : currentPage;
    pdfSpeech.togglePdfSpeech(startPage);
  };

  const toggleSelectionTool = (tool: Exclude<ContentFileViewerPdfSelectionTool, null>) => {
    const nextTool = selectionTool === tool ? null : tool;
    selectionToolRef.current = nextTool;
    setSelectionTool(nextTool);
    window.getSelection()?.removeAllRanges();
  };

  const saveHighlightChanges = useCallback((): Promise<boolean> => {
    if (!enableHighlight || !highlightContentId || !highlightSnapshotRef.current) {
      return Promise.resolve(false);
    }
    if (!hasUnsavedHighlightsRef.current) return Promise.resolve(true);
    if (highlightSavePromiseRef.current) return highlightSavePromiseRef.current;

    const snapshot = highlightSnapshotRef.current;
    setIsSavingHighlights(true);
    const savePromise = (async () => {
      try {
        const savedSnapshot = await PdfTextHighlightsService.savePdfTextHighlights(highlightContentId, snapshot);
        const snapshotIsCurrent = highlightSnapshotRef.current === snapshot;
        if (snapshotIsCurrent) {
          highlightSnapshotRef.current = savedSnapshot;
          updateUnsavedHighlights(false);
        }
        if (highlightUserId) {
          try {
            window.localStorage.removeItem(
              CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.legacyStorageKey(highlightUserId, highlightContentId)
            );
          } catch (storageError) {
            console.warn('Could not remove migrated local PDF highlights:', storageError);
          }
        }
        setHighlightSyncError(false);
        return snapshotIsCurrent;
      } catch (error) {
        console.error('Failed to save PDF text highlights:', error);
        setHighlightSyncError(true);
        return false;
      } finally {
        setIsSavingHighlights(false);
      }
    })();

    highlightSavePromiseRef.current = savePromise;
    void savePromise.finally(() => {
      if (highlightSavePromiseRef.current === savePromise) {
        highlightSavePromiseRef.current = null;
      }
    });
    return savePromise;
  }, [enableHighlight, highlightContentId, highlightUserId, updateUnsavedHighlights]);

  useEffect(() => {
    onRegisterHighlightSave?.(saveHighlightChanges);
    return () => onRegisterHighlightSave?.(null);
  }, [onRegisterHighlightSave, saveHighlightChanges]);

  const applySelectionTool = useCallback(() => {
    const root = containerRef.current;
    const selection = window.getSelection();
    const tool = selectionToolRef.current;
    if (!enableHighlight || !highlightContentId || !root || !tool || !isPdfTextSelection(selection, root)) return;

    const range = selection.getRangeAt(0).cloneRange();
    const affectedPages = getPdfTextSelectionPageNumbers(range, root);
    if (affectedPages.length === 0) return;
    const selectionRoot = affectedPages.length === 1
      ? root.querySelector<HTMLElement>(`[data-page-number="${affectedPages[0]}"]`) ?? root
      : root;
    if (tool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.HIGHLIGHT) {
      applyPdfTextHighlight(range, selectionRoot);
    } else {
      removePdfTextHighlight(range, selectionRoot);
    }
    selection.removeAllRanges();

    const currentSnapshot = highlightSnapshotRef.current ?? {
      version: CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.VERSION,
      pages: {},
    };
    const changedPages = createPdfTextHighlightSnapshot(
      root,
      CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.VERSION,
      affectedPages
    );
    const pages = { ...currentSnapshot.pages };
    for (const pageNumber of affectedPages) {
      const key = String(pageNumber);
      const page = changedPages.pages[key];
      if (page) pages[key] = page;
      else delete pages[key];
    }
    const snapshot = { version: CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.VERSION, pages };
    highlightSnapshotRef.current = snapshot;
    updateUnsavedHighlights(true);
  }, [enableHighlight, highlightContentId, updateUnsavedHighlights]);

  useEffect(() => {
    if (!enableHighlight) return;

    const handlePointerUp = () => {
      if (selectionToolRef.current) {
        window.setTimeout(applySelectionTool, 0);
      }
    };

    document.addEventListener('pointerup', handlePointerUp);
    return () => {
      document.removeEventListener('pointerup', handlePointerUp);
    };
  }, [applySelectionTool, enableHighlight]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: { destroy: () => Promise<void> } | null = null;
    let pageRenderObserver: IntersectionObserver | null = null;
    const renderTasks = new Map<number, { cancel: () => void }>();
    const renderPromises = new Map<number, Promise<void>>();
    const pagesInRenderRange = new Set<number>();
    const container = containerRef.current;

    const speechGeneration = resetPdfSpeech();
    setHighlightSyncError(false);
    setHighlightDataReady(!enableHighlight || !highlightContentId);
    updateUnsavedHighlights(false);
    highlightSnapshotRef.current = null;
    setPageCount(0);
    setCurrentPage(1);
    pageInputDirtyRef.current = false;
    setPageInput('1');
    setZoom(100);
    setDocumentReady(false);
    selectionToolRef.current = null;
    setSelectionTool(null);
    pendingPageRef.current = null;
    container?.replaceChildren();

    const renderPdf = async () => {
      if (!container) return;

      try {
        let savedHighlights: PdfTextHighlightSnapshot | null = null;
        let legacyHighlights: PdfTextHighlightSnapshot | null = null;
        if (legacyHighlightStorageKey) {
          try {
            const serializedLegacyHighlights = window.localStorage.getItem(legacyHighlightStorageKey);
            if (serializedLegacyHighlights) {
              legacyHighlights = parsePdfTextHighlightSnapshot(
                serializedLegacyHighlights,
                CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.VERSION
              );
            }
          } catch (storageError) {
            console.error('Failed to read local PDF highlights for migration:', storageError);
            setHighlightSyncError(true);
          }
        }
        if (enableHighlight && highlightContentId) {
          void PdfTextHighlightsService.getPdfTextHighlights(highlightContentId)
            .then((responseSnapshot) => {
              const serverSnapshot = parsePdfTextHighlightSnapshot(
                JSON.stringify(responseSnapshot),
                CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.VERSION
              );
              if (cancelled) return null;
              const hasServerHighlights = Object.keys(serverSnapshot.pages).length > 0;
              const snapshot = hasServerHighlights || !legacyHighlights
                ? serverSnapshot
                : legacyHighlights;
              savedHighlights = snapshot;
              highlightSnapshotRef.current = snapshot;
              setHighlightDataReady(true);
              setHighlightSyncError(false);
              updateUnsavedHighlights(!hasServerHighlights && Boolean(legacyHighlights));
              restorePdfTextHighlights(container, snapshot);
              if (hasServerHighlights && legacyHighlightStorageKey) {
                try {
                  window.localStorage.removeItem(legacyHighlightStorageKey);
                } catch (storageError) {
                  console.warn('Could not remove migrated local PDF highlights:', storageError);
                }
              }
              return snapshot;
            })
            .catch((error: unknown) => {
              if (cancelled) return null;
              console.error('Failed to load PDF text highlights:', error);
              const fallbackSnapshot = legacyHighlights ?? {
                version: CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.VERSION,
                pages: {},
              };
              savedHighlights = fallbackSnapshot;
              highlightSnapshotRef.current = fallbackSnapshot;
              setHighlightDataReady(true);
              setHighlightSyncError(true);
              updateUnsavedHighlights(Boolean(legacyHighlights));
              restorePdfTextHighlights(container, fallbackSnapshot);
            });
        }

        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = CONTENT_FILE_VIEWER_PDF.workerSrc;

        if (!blob && !url) throw new Error('A PDF file source is required.');
        const source = blob
          ? {
              data: await blob.arrayBuffer(),
              wasmUrl: CONTENT_FILE_VIEWER_PDF.wasmUrl,
            }
          : {
              url,
              withCredentials: true,
              disableStream: true,
              disableAutoFetch: true,
              rangeChunkSize: CONTENT_FILE_VIEWER_PDF.rangeChunkSize,
              wasmUrl: CONTENT_FILE_VIEWER_PDF.wasmUrl,
            };
        const task = pdfjs.getDocument(source);
        loadingTask = task;
        const pdf = await task.promise;
        setPageCount(pdf.numPages);

        if (pdf.numPages === 0) {
          setDocumentReady(true);
          setSpeechPreparing(false);
          onReady();
          return;
        }

        const pagePromises = new Map<number, ReturnType<typeof pdf.getPage>>();
        type PdfPage = Awaited<ReturnType<typeof pdf.getPage>>;
        type PdfPageTextContent = Awaited<ReturnType<PdfPage['getTextContent']>>;
        const textContentPromises = new Map<number, Promise<PdfPageTextContent>>();
        const getPdfPage = (pageNumber: number) => {
          let promise = pagePromises.get(pageNumber);
          if (!promise) {
            promise = pdf.getPage(pageNumber);
            pagePromises.set(pageNumber, promise);
            void promise.then(
              () => pagePromises.delete(pageNumber),
              () => pagePromises.delete(pageNumber)
            );
          }
          return promise;
        };
        const getPageTextContent = (
          pageNumber: number,
          page: Awaited<ReturnType<typeof pdf.getPage>>
        ) => {
          let promise = textContentPromises.get(pageNumber);
          if (!promise) {
            promise = page.getTextContent();
            textContentPromises.set(pageNumber, promise);
            void promise.then(
              () => textContentPromises.delete(pageNumber),
              () => textContentPromises.delete(pageNumber)
            );
          }
          return promise;
        };
        const getPdfPageText = (textContent: PdfPageTextContent): string => {
          const textParts: string[] = [];
          for (const item of textContent.items) {
            if ('str' in item && item.str) textParts.push(item.str);
          }
          return textParts.join(' ');
        };

        const firstPage = await getPdfPage(1);
        const firstPageViewport = firstPage.getViewport({ scale: CONTENT_FILE_VIEWER_PDF.baseScale });
        const availableWidth = Math.max(
          container.clientWidth - CONTENT_FILE_VIEWER_PDF.horizontalPaddingPx,
          CONTENT_FILE_VIEWER_PDF.minAvailableWidthPx
        );
        const initialScale = Math.min(
          CONTENT_FILE_VIEWER_PDF.maxScale,
          availableWidth / firstPageViewport.width
        );
        const initialViewport = firstPage.getViewport({ scale: initialScale });
        const initialWidth = Math.floor(initialViewport.width);
        const initialHeight = Math.floor(initialViewport.height);
        const pageShells = new Map<number, HTMLElement>();

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) return;
          const pageShell = document.createElement('div');
          pageShell.className = 'mx-auto mb-6 flex w-fit scroll-mt-3 flex-col gap-2';
          pageShell.dataset.pageNumber = String(pageNumber);

          const pageLabel = document.createElement('div');
          pageLabel.className = 'text-center text-xs font-medium text-slate-500';
          pageLabel.textContent = CONTENT_FILE_VIEWER_PDF.pageLabel(pageNumber, pdf.numPages);

          const pageSurface = document.createElement('div');
          pageSurface.className = 'pdf-page-surface relative rounded-lg bg-white shadow-md ring-1 ring-slate-200';
          pageSurface.dataset.baseWidth = String(initialWidth);
          pageSurface.dataset.baseHeight = String(initialHeight);
          pageSurface.style.width = `${initialWidth}px`;
          pageSurface.style.height = `${initialHeight}px`;
          pageShell.append(pageLabel, pageSurface);
          container.append(pageShell);
          pageShells.set(pageNumber, pageShell);
          if (pendingPageRef.current === pageNumber) {
            pendingPageRef.current = null;
            pageShell.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }

        const releaseRenderedPage = (pageSurface: HTMLElement) => {
          const canvas = pageSurface.querySelector('canvas');
          if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
          }
          pageSurface.replaceChildren();
          delete pageSurface.dataset.rendered;
        };

        const renderPageImpl = async (pageNumber: number): Promise<void> => {
          if (cancelled) return;
          const pageShell = pageShells.get(pageNumber);
          const pageSurface = pageShell?.querySelector<HTMLElement>('.pdf-page-surface');
          if (!pageShell || !pageSurface || pageSurface.dataset.rendered === 'true') return;

          const page = await getPdfPage(pageNumber);
          if (cancelled || pageSurface.dataset.rendered === 'true') return;

          const baseViewport = page.getViewport({ scale: CONTENT_FILE_VIEWER_PDF.baseScale });
          const pageAvailableWidth = Math.max(
            container.clientWidth - CONTENT_FILE_VIEWER_PDF.horizontalPaddingPx,
            CONTENT_FILE_VIEWER_PDF.minAvailableWidthPx
          );
          const scale = Math.min(CONTENT_FILE_VIEWER_PDF.maxScale, pageAvailableWidth / baseViewport.width);
          const viewport = page.getViewport({ scale });
          const baseWidth = Math.floor(viewport.width);
          const baseHeight = Math.floor(viewport.height);
          const outputScale = Math.min(
            window.devicePixelRatio || CONTENT_FILE_VIEWER_DEFAULT_DEVICE_PIXEL_RATIO,
            CONTENT_FILE_VIEWER_PDF.maxDevicePixelRatio,
            Math.sqrt(CONTENT_FILE_VIEWER_PDF.maxCanvasPixels / (viewport.width * viewport.height))
          );
          pageSurface.dataset.baseWidth = String(baseWidth);
          pageSurface.dataset.baseHeight = String(baseHeight);
          pageSurface.style.width = `${Math.round(baseWidth * zoomRef.current / 100)}px`;
          pageSurface.style.height = `${Math.round(baseHeight * zoomRef.current / 100)}px`;

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${Math.round(baseWidth * zoomRef.current / 100)}px`;
          canvas.style.height = `${Math.round(baseHeight * zoomRef.current / 100)}px`;
          canvas.dataset.baseWidth = String(baseWidth);
          canvas.dataset.baseHeight = String(baseHeight);
          canvas.className = 'rounded-lg bg-white shadow-md ring-1 ring-slate-200';
          const textLayerDiv = document.createElement('div');
          textLayerDiv.className = 'pdf-text-layer textLayer';
          textLayerDiv.style.width = `${baseWidth}px`;
          textLayerDiv.style.height = `${baseHeight}px`;
          textLayerDiv.style.transform = `scale(${zoomRef.current / 100})`;
          textLayerDiv.style.setProperty('--total-scale-factor', String(viewport.scale));
          textLayerDiv.style.setProperty('--scale-round-x', '1px');
          textLayerDiv.style.setProperty('--scale-round-y', '1px');
          pageSurface.replaceChildren(canvas, textLayerDiv);
          pageSurface.dataset.rendered = 'true';

          const canvasRenderTask = page.render({
            canvas,
            viewport,
            transform: [outputScale, 0, 0, outputScale, 0, 0],
            intent: 'display',
            annotationMode: pdfjs.AnnotationMode.ENABLE,
          });
          renderTasks.set(pageNumber, canvasRenderTask);
          try {
            const textContent = await getPageTextContent(pageNumber, page);
            cachePdfPageText(pageNumber, getPdfPageText(textContent), speechGeneration);
            const textLayer = new pdfjs.TextLayer({
              textContentSource: textContent,
              container: textLayerDiv,
              viewport,
            });
            await Promise.all([canvasRenderTask.promise, textLayer.render()]);
            if (cancelled || pageSurface.dataset.rendered !== 'true') return;
            if (savedHighlights) {
              restorePdfTextHighlights(container, savedHighlights, [pageNumber]);
            }
            if (pageNumber === 1) {
              setDocumentReady(true);
              onReady();
            }
            if (!pagesInRenderRange.has(pageNumber)) {
              releaseRenderedPage(pageSurface);
            }
          } finally {
            renderTasks.delete(pageNumber);
            page.cleanup();
          }
        };
        const renderPage = (pageNumber: number): Promise<void> => {
          const existingRender = renderPromises.get(pageNumber);
          if (existingRender) return existingRender;
          const renderPromise = renderPageImpl(pageNumber);
          renderPromises.set(pageNumber, renderPromise);
          void renderPromise.then(
            () => {
              if (renderPromises.get(pageNumber) === renderPromise) renderPromises.delete(pageNumber);
            },
            () => {
              if (renderPromises.get(pageNumber) === renderPromise) renderPromises.delete(pageNumber);
            }
          );
          return renderPromise;
        };
        renderPdfPageRef.current = renderPage;

        pageRenderObserver = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            const pageNumber = Number((entry.target as HTMLElement).dataset.pageNumber);
            if (!pageNumber) continue;
            if (entry.isIntersecting) {
              pagesInRenderRange.add(pageNumber);
              void renderPage(pageNumber).catch((error: unknown) => {
                if (!cancelled) console.error(`Failed to render PDF page ${pageNumber}:`, error);
              });
              continue;
            }

            pagesInRenderRange.delete(pageNumber);
            const pageSurface = entry.target.querySelector<HTMLElement>('.pdf-page-surface');
            if (pageSurface?.dataset.rendered !== 'true') continue;
            if (!renderTasks.has(pageNumber)) releaseRenderedPage(pageSurface);
          }
        }, {
          root: scrollContainerRef.current,
          rootMargin: CONTENT_FILE_VIEWER_PDF.renderAheadRootMargin,
        });
        for (const pageShell of pageShells.values()) pageRenderObserver.observe(pageShell);
        pagesInRenderRange.add(1);
        await renderPage(1);

        const loadPageText = async (pageNumber: number): Promise<string> => {
          const page = await getPdfPage(pageNumber);
          const textContent = await getPageTextContent(pageNumber, page);
          const pageText = getPdfPageText(textContent);
          if (!renderTasks.has(pageNumber)) page.cleanup();
          return pageText;
        };
        configurePdfAudio(pdf.numPages, loadPageText, speechGeneration);
      } catch (err) {
        if (cancelled) return;
        setSpeechPreparing(false);
        console.error('Failed to render PDF preview:', err);
        onError(err);
      }
    };

    renderPdf();

    return () => {
      cancelled = true;
      renderPdfPageRef.current = null;
      pageRenderObserver?.disconnect();
      for (const renderTask of renderTasks.values()) renderTask.cancel();
      renderPromises.clear();
      window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY]?.cancel();
      loadingTask?.destroy().catch(() => undefined);
      container?.replaceChildren();
    };
  }, [
    blob,
    enableHighlight,
    highlightContentId,
    legacyHighlightStorageKey,
    onError,
    onReady,
    cachePdfPageText,
    configurePdfAudio,
    resetPdfSpeech,
    setSpeechPreparing,
    updateUnsavedHighlights,
    url,
  ]);

  useEffect(() => {
    zoomRef.current = zoom;
    containerRef.current?.querySelectorAll<HTMLElement>('.pdf-page-surface[data-base-width]').forEach((surface) => {
      const baseWidth = Number(surface.dataset.baseWidth);
      const baseHeight = Number(surface.dataset.baseHeight);
      const scaledWidth = Math.round(baseWidth * zoom / 100);
      const scaledHeight = Math.round(baseHeight * zoom / 100);
      surface.style.width = `${scaledWidth}px`;
      surface.style.height = `${scaledHeight}px`;
      const canvas = surface.querySelector<HTMLCanvasElement>('canvas');
      if (canvas) {
        canvas.style.width = `${scaledWidth}px`;
        canvas.style.height = `${scaledHeight}px`;
      }
      const textLayer = surface.querySelector<HTMLElement>('.pdf-text-layer');
      if (textLayer) textLayer.style.transform = `scale(${zoom / 100})`;
    });
  }, [documentReady, zoom]);

  useEffect(() => {
    if (!documentReady || !scrollContainerRef.current || !containerRef.current) return;
    const visiblePageAreas = new Map<number, number>();
    const observer = new IntersectionObserver((entries) => {
      let page = 0;
      let largestVisibleArea = 0;
      for (const entry of entries) {
        const pageNumber = Number((entry.target as HTMLElement).dataset.pageNumber);
        if (!pageNumber) continue;
        if (entry.isIntersecting) {
          visiblePageAreas.set(pageNumber, entry.intersectionRect.width * entry.intersectionRect.height);
        } else {
          visiblePageAreas.delete(pageNumber);
        }
      }
      for (const [pageNumber, visibleArea] of visiblePageAreas) {
        if (visibleArea > largestVisibleArea) {
          page = pageNumber;
          largestVisibleArea = visibleArea;
        }
      }
      if (page) {
        setCurrentPage(page);
        if (!pageInputDirtyRef.current) setPageInput(String(page));
      }
    }, {
      root: scrollContainerRef.current,
      threshold: [0.2, 0.5, 0.8],
    });

    containerRef.current.querySelectorAll('[data-page-number]').forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, [documentReady]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-100" aria-label={CONTENT_FILE_VIEWER_PDF.previewLabel(title)}>
      <PdfCanvasToolbar
        currentPage={currentPage}
        documentReady={documentReady}
        enableHighlight={enableHighlight}
        hasPdfText={pdfSpeech.hasPdfText}
        highlightDataReady={highlightDataReady}
        highlightSyncError={highlightSyncError}
        hasUnsavedHighlights={hasUnsavedHighlights}
        isSavingHighlights={isSavingHighlights}
        pageCount={pageCount}
        pageInput={pageInput}
        selectionTool={selectionTool}
        speechAvailable={pdfSpeech.speechAvailable}
        speechError={pdfSpeech.speechError}
        speechPreparing={pdfSpeech.speechPreparing}
        speechState={pdfSpeech.speechState}
        speechWaitingForText={pdfSpeech.speechWaitingForText}
        speechRate={pdfSpeech.speechRate}
        selectedVoice={pdfSpeech.selectedVoice}
        availableVoices={pdfSpeech.availableVoices}
        availableVoicesByLocale={pdfSpeech.availableVoicesByLocale}
        zoom={zoom}
        fitWidthZoom={getFitWidthZoom()}
        onPageInputChange={(value) => {
          pageInputDirtyRef.current = true;
          setPageInput(value);
        }}
        onPageInputBlur={() => {
          if (pageInputDirtyRef.current) submitPageInput();
        }}
        onPageInputKeyDown={() => submitPageInput()}
        onGoToPage={goToPage}
        onZoomChange={setZoom}
        onFitWidth={() => setZoom(getFitWidthZoom())}
        onToggleSelectionTool={toggleSelectionTool}
        onSaveHighlights={() => void saveHighlightChanges()}
        onSpeechToggle={handleSpeechToggle}
        onSpeechStop={pdfSpeech.stopPdfSpeech}
        onVoiceChange={pdfSpeech.changePdfSpeechVoice}
        onSpeechRateChange={pdfSpeech.changePdfSpeechRate}
      />

      <div
        ref={scrollContainerRef}
        className={`min-h-0 flex-1 overflow-auto px-3 py-5 sm:px-5 ${
          selectionTool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.HIGHLIGHT
            ? 'pdf-highlighter-active'
            : selectionTool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.ERASE
              ? 'pdf-eraser-active'
              : ''
        }`}
      >
        <div ref={containerRef} className="mx-auto w-fit min-w-full" />
      </div>
    </div>
  );
}
