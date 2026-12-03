'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CONTENT_FILE_VIEWER_DEFAULT_DEVICE_PIXEL_RATIO,
  CONTENT_FILE_VIEWER_PDF,
  CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL,
  type ContentFileViewerPdfSelectionTool,
} from '@/lib/contentFileViewer.config';
import { PdfCanvasToolbar } from './PdfCanvasToolbar';
import { splitPdfSpeechText, usePdfSpeech } from './usePdfSpeech';
import {
  applyPdfTextHighlight,
  isPdfTextSelection,
  removePdfTextHighlight,
} from './pdfTextHighlight';

const MIN_ZOOM = 50;
const MAX_ZOOM = 200;

export type PdfCanvasPreviewProps = {
  blob?: Blob;
  url?: string;
  title: string;
  enableHighlight?: boolean;
  onReady: () => void;
  onError: (error?: unknown) => void;
};

/** Renders a PDF with selectable text and optional highlighting/audio controls. */
export function PdfCanvasPreview({ blob, url, title, enableHighlight = false, onReady, onError }: PdfCanvasPreviewProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pageInputDirtyRef = useRef(false);
  const pendingPageRef = useRef<number | null>(null);
  const selectionToolRef = useRef<ContentFileViewerPdfSelectionTool>(null);

  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [zoom, setZoom] = useState(100);
  const [documentReady, setDocumentReady] = useState(false);
  const [selectionTool, setSelectionTool] = useState<ContentFileViewerPdfSelectionTool>(null);
  const {
    availableVoices,
    availableVoicesByLocale,
    changePdfSpeechRate,
    changePdfSpeechVoice,
    hasPdfText,
    resetPdfSpeech,
    selectedVoice,
    setPdfSpeechPages,
    speechAvailable,
    speechError,
    speechRate,
    speechState,
    stopPdfSpeech,
    togglePdfSpeech,
  } = usePdfSpeech();

  const goToPage = (page: number) => {
    if (!Number.isInteger(page) || page < 1 || page > pageCount) return;
    pageInputDirtyRef.current = false;
    setCurrentPage(page);
    setPageInput(String(page));
    const target = containerRef.current?.querySelector<HTMLElement>(`[data-page-number="${page}"]`);
    if (target) {
      pendingPageRef.current = null;
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      containerRef.current?.querySelector<HTMLCanvasElement>('canvas')?.dataset.baseWidth
    );
    const availableWidth = (scrollContainerRef.current?.clientWidth ?? 0) - CONTENT_FILE_VIEWER_PDF.horizontalPaddingPx;
    if (!baseWidth || availableWidth <= 0) return 100;
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round((availableWidth / baseWidth) * 100)));
  };

  const commitPageInput = () => {
    if (pageInputDirtyRef.current) submitPageInput();
  };

  const handleSpeechToggle = () => {
    const startPage = pageInputDirtyRef.current ? submitPageInput() : currentPage;
    togglePdfSpeech(startPage);
  };

  const toggleSelectionTool = (tool: Exclude<ContentFileViewerPdfSelectionTool, null>) => {
    const nextTool = selectionTool === tool ? null : tool;
    selectionToolRef.current = nextTool;
    setSelectionTool(nextTool);
    window.getSelection()?.removeAllRanges();
  };

  const applySelectionTool = useCallback(() => {
    const root = containerRef.current;
    const selection = window.getSelection();
    const tool = selectionToolRef.current;
    if (!enableHighlight || !root || !tool || !isPdfTextSelection(selection, root)) return;

    const range = selection.getRangeAt(0).cloneRange();
    if (tool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.HIGHLIGHT) {
      applyPdfTextHighlight(range, root);
    } else {
      removePdfTextHighlight(range, root);
    }
    selection.removeAllRanges();
  }, [enableHighlight]);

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
    const container = containerRef.current;

    resetPdfSpeech();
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
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = CONTENT_FILE_VIEWER_PDF.workerSrc;

        if (!blob && !url) throw new Error('A PDF file source is required.');
        const source = blob
          ? { data: await blob.arrayBuffer() }
          : { url, withCredentials: true };
        const task = pdfjs.getDocument(source);
        loadingTask = task;
        const pdf = await task.promise;
        const extractedPages: string[][] = [];
        setPageCount(pdf.numPages);

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          if (cancelled) return;

          const page = await pdf.getPage(pageNumber);
          let textContent: Awaited<ReturnType<typeof page.getTextContent>> | null = null;
          let pageText = '';
          try {
            textContent = await page.getTextContent();
            const pageTextParts: string[] = [];
            for (const textItem of textContent.items) {
              if ('str' in textItem && textItem.str) pageTextParts.push(textItem.str);
            }
            pageText = pageTextParts.join(' ');
          } catch (textError) {
            console.error('Failed to extract text for PDF audio playback:', textError);
          }
          extractedPages.push(splitPdfSpeechText(pageText));

          const baseViewport = page.getViewport({ scale: CONTENT_FILE_VIEWER_PDF.baseScale });
          const availableWidth = Math.max(
            container.clientWidth - CONTENT_FILE_VIEWER_PDF.horizontalPaddingPx,
            CONTENT_FILE_VIEWER_PDF.minAvailableWidthPx
          );
          const scale = Math.min(CONTENT_FILE_VIEWER_PDF.maxScale, availableWidth / baseViewport.width);
          const viewport = page.getViewport({ scale });
          const outputScale = window.devicePixelRatio || CONTENT_FILE_VIEWER_DEFAULT_DEVICE_PIXEL_RATIO;

          const pageShell = document.createElement('div');
          pageShell.className = 'mx-auto mb-6 flex w-fit scroll-mt-3 flex-col gap-2';
          pageShell.dataset.pageNumber = String(pageNumber);

          const pageLabel = document.createElement('div');
          pageLabel.className = 'text-center text-xs font-medium text-slate-500';
          pageLabel.textContent = CONTENT_FILE_VIEWER_PDF.pageLabel(pageNumber, pdf.numPages);

          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Canvas rendering is not supported.');

          const baseWidth = Math.floor(viewport.width);
          const baseHeight = Math.floor(viewport.height);
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${baseWidth}px`;
          canvas.style.height = `${baseHeight}px`;
          canvas.dataset.baseWidth = String(baseWidth);
          canvas.dataset.baseHeight = String(baseHeight);
          canvas.className = 'rounded-lg bg-white shadow-md ring-1 ring-slate-200';

          const pageSurface = document.createElement('div');
          pageSurface.className = 'pdf-page-surface relative';
          pageSurface.style.width = `${baseWidth}px`;
          pageSurface.style.height = `${baseHeight}px`;

          const textLayerDiv = document.createElement('div');
          textLayerDiv.className = 'pdf-text-layer textLayer';
          textLayerDiv.style.width = `${baseWidth}px`;
          textLayerDiv.style.height = `${baseHeight}px`;
          textLayerDiv.style.setProperty('--total-scale-factor', String(viewport.scale));
          textLayerDiv.style.setProperty('--scale-round-x', '1px');
          textLayerDiv.style.setProperty('--scale-round-y', '1px');

          pageSurface.append(canvas, textLayerDiv);
          pageShell.append(pageLabel, pageSurface);
          container.append(pageShell);
          if (pendingPageRef.current === pageNumber) {
            pendingPageRef.current = null;
            pageShell.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }

          context.setTransform(outputScale, 0, 0, outputScale, 0, 0);
          const renderTasks = [page.render({ canvas, canvasContext: context, viewport }).promise];
          if (textContent) {
            const textLayer = new pdfjs.TextLayer({
              textContentSource: textContent,
              container: textLayerDiv,
              viewport,
            });
            textLayerDiv.style.width = `${baseWidth}px`;
            textLayerDiv.style.height = `${baseHeight}px`;
            renderTasks.push(textLayer.render());
          }
          await Promise.all(renderTasks);
          if (pageNumber === 1 && !cancelled) onReady();
        }

        if (!cancelled) {
          setDocumentReady(true);
          setPdfSpeechPages(extractedPages);
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to render PDF preview:', err);
        onError(err);
      }
    };

    renderPdf();

    return () => {
      cancelled = true;
      loadingTask?.destroy().catch(() => undefined);
      container?.replaceChildren();
    };
  }, [blob, onError, onReady, resetPdfSpeech, setPdfSpeechPages, url]);

  useEffect(() => {
    containerRef.current?.querySelectorAll<HTMLCanvasElement>('canvas[data-base-width]').forEach((canvas) => {
      const baseWidth = Number(canvas.dataset.baseWidth);
      const baseHeight = Number(canvas.dataset.baseHeight);
      const scaledWidth = Math.round(baseWidth * zoom / 100);
      const scaledHeight = Math.round(baseHeight * zoom / 100);
      canvas.style.width = `${scaledWidth}px`;
      canvas.style.height = `${scaledHeight}px`;
      if (canvas.parentElement) {
        canvas.parentElement.style.width = `${scaledWidth}px`;
        canvas.parentElement.style.height = `${scaledHeight}px`;
      }
      const textLayer = canvas.parentElement?.querySelector<HTMLElement>('.pdf-text-layer');
      if (textLayer) textLayer.style.transform = `scale(${zoom / 100})`;
    });
  }, [documentReady, zoom]);

  useEffect(() => {
    if (!documentReady || !scrollContainerRef.current || !containerRef.current) return;
    const observer = new IntersectionObserver(() => {
      const viewport = scrollContainerRef.current?.getBoundingClientRect();
      const pages = containerRef.current?.querySelectorAll<HTMLElement>('[data-page-number]');
      if (!viewport || !pages) return;
      let page = 0;
      let largestVisibleArea = 0;
      for (const target of pages) {
        const bounds = target.getBoundingClientRect();
        const visibleWidth = Math.max(0, Math.min(bounds.right, viewport.right) - Math.max(bounds.left, viewport.left));
        const visibleHeight = Math.max(0, Math.min(bounds.bottom, viewport.bottom) - Math.max(bounds.top, viewport.top));
        const visibleArea = visibleWidth * visibleHeight;
        if (visibleArea > largestVisibleArea) {
          page = Number(target.getAttribute('data-page-number'));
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
        hasPdfText={hasPdfText}
        pageCount={pageCount}
        pageInput={pageInput}
        selectionTool={selectionTool}
        speechAvailable={speechAvailable}
        speechError={speechError}
        speechState={speechState}
        speechRate={speechRate}
        selectedVoice={selectedVoice}
        availableVoices={availableVoices}
        availableVoicesByLocale={availableVoicesByLocale}
        zoom={zoom}
        onPageInputChange={(value) => {
          pageInputDirtyRef.current = true;
          setPageInput(value);
        }}
        onPageInputBlur={commitPageInput}
        onPageInputKeyDown={commitPageInput}
        onGoToPage={goToPage}
        onZoomChange={setZoom}
        onFitWidth={() => setZoom(getFitWidthZoom())}
        onToggleSelectionTool={toggleSelectionTool}
        onSpeechToggle={handleSpeechToggle}
        onSpeechStop={stopPdfSpeech}
        onVoiceChange={changePdfSpeechVoice}
        onSpeechRateChange={changePdfSpeechRate}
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
