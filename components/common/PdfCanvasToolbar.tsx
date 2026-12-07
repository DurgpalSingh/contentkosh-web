import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eraser,
  Highlighter,
  Loader2,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  CONTENT_FILE_VIEWER_PDF_HIGHLIGHT,
  CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL,
  CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL_COPY,
  type ContentFileViewerPdfSelectionTool,
} from '@/lib/contentFileViewer.config';

type PdfCanvasToolbarProps = {
  /** When provided, shows an arrow at the right end that collapses the toolbar. */
  onCollapse?: () => void;
  currentPage: number;
  documentReady: boolean;
  enableHighlight: boolean;
  highlightDataReady: boolean;
  highlightSyncError: boolean;
  hasUnsavedHighlights: boolean;
  isSavingHighlights: boolean;
  pageCount: number;
  pageInput: string;
  selectionTool: ContentFileViewerPdfSelectionTool;
  zoom: number;
  fitWidthZoom: number;
  onPageInputChange: (value: string) => void;
  onPageInputBlur: () => void;
  onPageInputKeyDown: () => void;
  onGoToPage: (page: number) => void;
  onZoomChange: (update: (zoom: number) => number) => void;
  onFitWidth: () => void;
  onToggleSelectionTool: (tool: Exclude<ContentFileViewerPdfSelectionTool, null>) => void;
  onSaveHighlights: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

const MIN_ZOOM = 50;
const MAX_ZOOM = 200;
const ZOOM_STEP = 10;

export function PdfCanvasToolbar({
  onCollapse,
  currentPage,
  documentReady,
  enableHighlight,
  highlightDataReady,
  highlightSyncError,
  hasUnsavedHighlights,
  isSavingHighlights,
  pageCount,
  pageInput,
  selectionTool,
  zoom,
  fitWidthZoom,
  onPageInputChange,
  onPageInputBlur,
  onPageInputKeyDown,
  onGoToPage,
  onZoomChange,
  onFitWidth,
  onToggleSelectionTool,
  onSaveHighlights,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: PdfCanvasToolbarProps) {
  return (
    <div className="z-10 flex shrink-0 items-center border-b border-slate-200 bg-white shadow-sm">
      <div className="mx-auto flex min-w-0 flex-1 max-w-6xl flex-nowrap items-center justify-start gap-2 overflow-x-auto px-4 py-2 sm:px-5">
        <div role="group" aria-label="Page navigation" className="inline-flex shrink-0 items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onGoToPage(currentPage - 1)}
            disabled={pageCount === 0 || currentPage <= 1}
            aria-label="Previous page"
            title="Previous page"
            className="h-8 w-8 rounded-lg text-slate-600"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.25} />
          </Button>
          <label htmlFor="pdf-page-number" className="sr-only">Go to page</label>
          <input
            id="pdf-page-number"
            type="number"
            min={1}
            max={pageCount || undefined}
            value={pageInput}
            onChange={(event) => onPageInputChange(event.target.value)}
            onBlur={onPageInputBlur}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                onPageInputKeyDown();
                event.currentTarget.blur();
              }
            }}
            disabled={pageCount === 0}
            className="h-8 w-12 rounded-lg border border-slate-200 bg-white text-center text-sm font-semibold tabular-nums text-slate-800 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
            aria-label="Current page number"
          />
          <span className="whitespace-nowrap px-2 text-xs font-medium text-slate-500">
            of <span className="font-semibold text-slate-700">{pageCount || '—'}</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onGoToPage(currentPage + 1)}
            disabled={pageCount === 0 || currentPage >= pageCount}
            aria-label="Next page"
            title="Next page"
            className="h-8 w-8 rounded-lg text-slate-600"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2.25} />
          </Button>
        </div>

        <ToolbarDivider />

        <div role="group" aria-label="Zoom controls" className="inline-flex shrink-0 items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onZoomChange((current) => Math.max(MIN_ZOOM, current - ZOOM_STEP))}
            disabled={!documentReady || zoom <= MIN_ZOOM}
            aria-label="Zoom out"
            title="Zoom out"
            className="h-8 w-8 rounded-lg text-slate-600"
          >
            <Minus className="h-4 w-4" strokeWidth={2.25} />
          </Button>
          <span className="w-14 text-center text-xs font-semibold tabular-nums text-slate-700" aria-live="polite">
            {zoom}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onZoomChange((current) => Math.min(MAX_ZOOM, current + ZOOM_STEP))}
            disabled={!documentReady || zoom >= MAX_ZOOM}
            aria-label="Zoom in"
            title="Zoom in"
            className="h-8 w-8 rounded-lg text-slate-600"
          >
            <Plus className="h-4 w-4" strokeWidth={2.25} />
          </Button>
          <span className="mx-1.5 h-5 w-px bg-slate-200" aria-hidden="true" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onFitWidth}
            disabled={!documentReady || zoom === fitWidthZoom}
            className="h-8 rounded-lg px-2 text-xs font-medium text-slate-600"
            title="Fit page width to viewer"
          >
            <RotateCcw className="mr-1 h-3.5 w-3.5 text-slate-500" />
            Fit
          </Button>
        </div>

        {enableHighlight && (
          <>
            <ToolbarDivider />
            <div
              role="group"
              aria-label="PDF text highlighting"
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50/80 px-1.5 shadow-sm"
            >
              {!highlightDataReady && (
                <span role="status" aria-live="polite" className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  {CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.LOADING_LABEL}
                </span>
              )}
              <Button
                type="button"
                size="icon"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onToggleSelectionTool(CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.HIGHLIGHT)}
                disabled={!documentReady || !highlightDataReady}
                variant={selectionTool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.HIGHLIGHT ? 'default' : 'outline'}
                className={`h-8 w-8 rounded-lg ${
                  selectionTool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.HIGHLIGHT
                    ? 'bg-amber-500 text-white hover:bg-amber-600'
                    : 'border-amber-200 bg-white text-amber-800 hover:bg-amber-100'
                }`}
                aria-label={CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL_COPY.HIGHLIGHT.ariaLabel}
                aria-pressed={selectionTool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.HIGHLIGHT}
                title={CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL_COPY.HIGHLIGHT.title}
              >
                <Highlighter className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onToggleSelectionTool(CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.ERASE)}
                disabled={!documentReady || !highlightDataReady}
                variant={selectionTool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.ERASE ? 'default' : 'outline'}
                className={`h-8 w-8 rounded-lg ${
                  selectionTool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.ERASE
                    ? 'bg-slate-700 text-white hover:bg-slate-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
                aria-label={CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL_COPY.ERASE.ariaLabel}
                aria-pressed={selectionTool === CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL.ERASE}
                title={CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL_COPY.ERASE.title}
              >
                <Eraser className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onMouseDown={(event) => event.preventDefault()}
                onClick={onUndo}
                disabled={!canUndo}
                aria-label="Undo highlight change"
                title="Undo (Ctrl+Z)"
                className="h-8 w-8 rounded-lg text-slate-700 hover:bg-white disabled:text-slate-300"
              >
                <Undo2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onMouseDown={(event) => event.preventDefault()}
                onClick={onRedo}
                disabled={!canRedo}
                aria-label="Redo highlight change"
                title="Redo (Ctrl+Shift+Z)"
                className="h-8 w-8 rounded-lg text-slate-700 hover:bg-white disabled:text-slate-300"
              >
                <Redo2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant={hasUnsavedHighlights ? 'default' : 'ghost'}
                size="icon"
                onClick={onSaveHighlights}
                disabled={!documentReady || !highlightDataReady || !hasUnsavedHighlights || isSavingHighlights}
                aria-label={isSavingHighlights
                  ? CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.SAVING_LABEL
                  : CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.SAVE_BUTTON_LABEL}
                title={isSavingHighlights
                  ? CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.SAVING_LABEL
                  : CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.SAVE_BUTTON_LABEL}
                className={`h-8 w-8 rounded-lg disabled:opacity-100 ${
                  hasUnsavedHighlights
                    ? 'bg-blue-600 text-white shadow-sm hover:bg-blue-700 disabled:bg-blue-300'
                    : 'text-slate-400 hover:bg-white hover:text-slate-700 disabled:text-slate-300'
                }`}
              >
                {isSavingHighlights
                  ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  : <Save className="h-4 w-4" aria-hidden="true" />}
              </Button>
              {(hasUnsavedHighlights || isSavingHighlights) && (
                <span
                  role="status"
                  aria-live="polite"
                  className={`whitespace-nowrap px-1 text-[11px] font-medium ${
                    isSavingHighlights ? 'text-blue-700' : 'text-amber-700'
                  }`}
                >
                  {isSavingHighlights
                    ? CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.SAVING_LABEL
                    : CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.UNSAVED_LABEL}
                </span>
              )}
            </div>
          </>
        )}

        {highlightSyncError && (
          <div role="status" className="text-xs font-medium text-amber-700">
            {CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.ERROR_MESSAGE}
          </div>
        )}
      </div>
      {onCollapse && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onCollapse}
          aria-label="Hide toolbar"
          title="Hide toolbar"
          className="mr-2 h-8 w-8 shrink-0 rounded-full text-slate-600"
        >
          <ChevronUp className="h-4 w-4" strokeWidth={2.25} />
        </Button>
      )}
    </div>
  );
}

function ToolbarDivider() {
  return <span className="h-6 w-px shrink-0 bg-slate-200" aria-hidden="true" />;
}
