import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Gauge,
  Headphones,
  Highlighter,
  Languages,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Square,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  CONTENT_FILE_VIEWER_PDF_AUDIO_PREPARING_LABEL,
  CONTENT_FILE_VIEWER_PDF_HIGHLIGHT,
  CONTENT_FILE_VIEWER_PDF_NO_VOICES_LABEL,
  CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL,
  CONTENT_FILE_VIEWER_PDF_SELECTION_TOOL_COPY,
  CONTENT_FILE_VIEWER_PDF_VOICE_LANGUAGES,
  type ContentFileViewerPdfSelectionTool,
} from '@/lib/contentFileViewer.config';
import { getPdfSpeechVoiceKey, type PdfSpeechState } from './usePdfSpeech';

type PdfSpeechVoiceGroups = Map<string, SpeechSynthesisVoice[]>;

type PdfCanvasToolbarProps = {
  currentPage: number;
  documentReady: boolean;
  enableHighlight: boolean;
  hasPdfText: boolean;
  highlightDataReady: boolean;
  highlightSyncError: boolean;
  hasUnsavedHighlights: boolean;
  isSavingHighlights: boolean;
  pageCount: number;
  pageInput: string;
  selectionTool: ContentFileViewerPdfSelectionTool;
  speechAvailable: boolean;
  speechError: string | null;
  speechPreparing: boolean;
  speechState: PdfSpeechState;
  speechWaitingForText: boolean;
  speechRate: number;
  selectedVoice: string;
  availableVoices: SpeechSynthesisVoice[];
  availableVoicesByLocale: PdfSpeechVoiceGroups;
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
  onSpeechToggle: () => void;
  onSpeechStop: () => void;
  onVoiceChange: (voiceKey: string) => void;
  onSpeechRateChange: (rate: number) => void;
};

const SPEECH_RATES = [0.75, 1, 1.25, 1.5, 2];
const MIN_ZOOM = 50;
const MAX_ZOOM = 200;
const ZOOM_STEP = 10;

export function PdfCanvasToolbar({
  currentPage,
  documentReady,
  enableHighlight,
  hasPdfText,
  highlightDataReady,
  highlightSyncError,
  hasUnsavedHighlights,
  isSavingHighlights,
  pageCount,
  pageInput,
  selectionTool,
  speechAvailable,
  speechError,
  speechPreparing,
  speechState,
  speechWaitingForText,
  speechRate,
  selectedVoice,
  availableVoices,
  availableVoicesByLocale,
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
  onSpeechToggle,
  onSpeechStop,
  onVoiceChange,
  onSpeechRateChange,
}: PdfCanvasToolbarProps) {
  return (
    <div className="z-10 shrink-0 border-b border-slate-200 bg-white shadow-sm">
      <div className="mx-auto flex w-full max-w-6xl flex-nowrap items-center justify-start gap-2 overflow-x-auto px-4 py-2 sm:px-5">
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

        {enableHighlight && <ToolbarDivider />}

        <div role="group" aria-label="PDF audio controls" className="inline-flex h-10 shrink-0 items-center gap-1">
          <Headphones className="ml-1 h-4 w-4 text-blue-600" aria-hidden="true" />
          {(speechPreparing || speechWaitingForText) && (
            <span role="status" aria-live="polite" className="inline-flex items-center gap-1 text-xs text-blue-700">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {CONTENT_FILE_VIEWER_PDF_AUDIO_PREPARING_LABEL}
            </span>
          )}
          <Button
            type="button"
            size="sm"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onSpeechToggle}
            disabled={speechPreparing || !hasPdfText || !speechAvailable || availableVoices.length === 0}
            className="h-8 rounded-lg bg-blue-600 px-3 text-white shadow-sm hover:bg-blue-700"
            aria-label={speechState === 'speaking'
              ? 'Pause PDF audio'
              : speechState === 'paused'
                ? 'Resume PDF audio'
                : 'Listen to PDF'}
          >
            {speechState === 'speaking'
              ? <Pause className="mr-1.5 h-4 w-4" />
              : <Play className="mr-1.5 h-4 w-4" />}
            {speechState === 'speaking' ? 'Pause' : speechState === 'paused' ? 'Resume' : 'Listen'}
          </Button>
          {speechState !== 'idle' && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onSpeechStop}
              className="h-8 w-8 rounded-lg text-slate-600"
              aria-label="Stop audio"
              title="Stop audio"
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        <label className="flex h-9 min-w-0 shrink items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 shadow-sm transition focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
          <Languages className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="text-xs font-medium text-slate-500">Voice</span>
          <select
            value={selectedVoice}
            onChange={(event) => onVoiceChange(event.target.value)}
            disabled={!speechAvailable || availableVoices.length === 0}
            className="h-full min-w-0 max-w-[145px] cursor-pointer bg-transparent pr-0.5 text-xs font-medium text-slate-700 outline-none disabled:cursor-not-allowed disabled:opacity-60"
            aria-label="Speech voice"
          >
            {CONTENT_FILE_VIEWER_PDF_VOICE_LANGUAGES.map((language) => {
              const languageVoices = availableVoicesByLocale.get(language.code.toLowerCase()) ?? [];
              if (languageVoices.length === 0) return null;
              return (
                <optgroup key={language.code} label={language.label}>
                  {languageVoices.map((voice) => (
                    <option key={getPdfSpeechVoiceKey(voice)} value={getPdfSpeechVoiceKey(voice)}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </optgroup>
              );
            })}
            {availableVoices.length === 0 && (
              <option value="">{CONTENT_FILE_VIEWER_PDF_NO_VOICES_LABEL}</option>
            )}
          </select>
        </label>

        <label className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 shadow-sm transition focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
          <Gauge className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <span className="text-xs font-medium text-slate-500">Speed</span>
          <select
            value={speechRate}
            onChange={(event) => onSpeechRateChange(Number(event.target.value))}
            disabled={!speechAvailable}
            className="h-full cursor-pointer bg-transparent pr-0.5 text-xs font-semibold text-slate-700 outline-none disabled:cursor-not-allowed disabled:opacity-60"
            aria-label="Speech speed"
          >
            {SPEECH_RATES.map((rate) => (
              <option key={rate} value={rate}>{rate}×</option>
            ))}
          </select>
        </label>

        {speechError && (
          <div
            role="status"
            aria-live="polite"
            className="flex h-9 min-w-0 max-w-[190px] shrink items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-medium text-amber-800"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
            <span className="truncate">{speechError}</span>
          </div>
        )}
        {highlightSyncError && (
          <div role="status" className="text-xs font-medium text-amber-700">
            {CONTENT_FILE_VIEWER_PDF_HIGHLIGHT.ERROR_MESSAGE}
          </div>
        )}
      </div>
    </div>
  );
}

function ToolbarDivider() {
  return <span className="h-6 w-px shrink-0 bg-slate-200" aria-hidden="true" />;
}
