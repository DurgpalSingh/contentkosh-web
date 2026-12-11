import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CloudAlert,
  CloudCheck,
  Coffee,
  Loader2,
  Minus,
  Moon,
  MoveHorizontal,
  PanelLeft,
  Plus,
  Sun,
  Undo2,
} from 'lucide-react';
import { useStage, useStageState } from '@embedpdf/react/stage';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  PDF_VIEWER_READING_MODES,
  PDF_VIEWER_THEMES,
  PDF_VIEWER_ZOOM,
  type PdfReadingMode,
} from '@/lib/pdf-viewer/viewerConfig';
import type { HighlightController } from './useHighlights';

const READING_MODE_ICONS = { light: Sun, sepia: Coffee, dark: Moon } as const;

type ToolbarButtonProps = {
  label: string;
  readingMode: PdfReadingMode;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children: React.ReactNode;
};

function ToolbarButton({ label, readingMode, onClick, disabled, pressed, children }: ToolbarButtonProps) {
  const theme = PDF_VIEWER_THEMES[readingMode];
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn('h-9 w-9 shrink-0 rounded-lg md:h-8 md:w-8', theme.hover, pressed && theme.active)}
    >
      {children}
    </Button>
  );
}

export function SidebarToggle({ readingMode, open, onToggle }: {
  readingMode: PdfReadingMode;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <ToolbarButton label={open ? 'Hide sidebar' : 'Show sidebar'} readingMode={readingMode} pressed={open} onClick={onToggle}>
      <PanelLeft className="h-4 w-4" />
    </ToolbarButton>
  );
}

export function PageControls({ readingMode }: { readingMode: PdfReadingMode }) {
  const stage = useStage();
  const { currentPageIndex, pageCount } = useStageState();
  /** What the user is typing; null while the box simply mirrors the current page. */
  const [draft, setDraft] = useState<string | null>(null);
  const theme = PDF_VIEWER_THEMES[readingMode];

  const commitDraft = () => {
    const page = Number(draft);
    if (draft !== null && Number.isInteger(page) && page >= 1 && page <= pageCount) {
      stage.goToPage(page - 1, { behavior: 'instant' });
    }
    setDraft(null);
  };

  return (
    <div role="group" aria-label="Page navigation" className="inline-flex shrink-0 items-center">
      <ToolbarButton label="Previous page" readingMode={readingMode} onClick={() => stage.previousPage()} disabled={currentPageIndex <= 0}>
        <ChevronLeft className="h-4 w-4" />
      </ToolbarButton>
      <input
        type="text"
        inputMode="numeric"
        aria-label="Current page number"
        value={draft ?? String(pageCount ? currentPageIndex + 1 : '')}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onFocus={(event) => event.target.select()}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        className={cn(
          'h-8 w-12 rounded-lg border bg-transparent text-center text-sm font-semibold tabular-nums outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20',
          theme.chrome
        )}
      />
      <span className={cn('whitespace-nowrap px-2 text-xs font-medium', theme.muted)}>of {pageCount || '—'}</span>
      <ToolbarButton label="Next page" readingMode={readingMode} onClick={() => stage.nextPage()} disabled={currentPageIndex >= pageCount - 1}>
        <ChevronRight className="h-4 w-4" />
      </ToolbarButton>
    </div>
  );
}

export function ZoomControls({ readingMode }: { readingMode: PdfReadingMode }) {
  const stage = useStage();
  const zoomLevel = useStageState((state) => state.zoomLevel);
  const zoomMode = useStageState((state) => state.zoomMode);

  return (
    <div role="group" aria-label="Zoom controls" className="inline-flex shrink-0 items-center">
      <ToolbarButton label="Zoom out" readingMode={readingMode} onClick={() => stage.zoomOut()} disabled={zoomLevel <= PDF_VIEWER_ZOOM.min}>
        <Minus className="h-4 w-4" />
      </ToolbarButton>
      <span className="w-12 text-center text-xs font-semibold tabular-nums" aria-live="polite">
        {Math.round(zoomLevel * 100)}%
      </span>
      <ToolbarButton label="Zoom in" readingMode={readingMode} onClick={() => stage.zoomIn()} disabled={zoomLevel >= PDF_VIEWER_ZOOM.max}>
        <Plus className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton label="Fit page width" readingMode={readingMode} onClick={() => stage.fitWidth()} pressed={zoomMode === 'fit-width'}>
        <MoveHorizontal className="h-4 w-4" />
      </ToolbarButton>
    </div>
  );
}

export function ReadingModeSwitch({ readingMode, onChange }: {
  readingMode: PdfReadingMode;
  onChange: (mode: PdfReadingMode) => void;
}) {
  return (
    <div role="group" aria-label="Reading mode" className="inline-flex shrink-0 items-center">
      {PDF_VIEWER_READING_MODES.map((mode) => {
        const Icon = READING_MODE_ICONS[mode];
        return (
          <ToolbarButton
            key={mode}
            label={`${PDF_VIEWER_THEMES[mode].label} reading mode`}
            readingMode={readingMode}
            pressed={mode === readingMode}
            onClick={() => onChange(mode)}
          >
            <Icon className="h-4 w-4" />
          </ToolbarButton>
        );
      })}
    </div>
  );
}

export function UndoButton({ readingMode, highlights }: { readingMode: PdfReadingMode; highlights: HighlightController }) {
  // Only students highlight.
  if (!highlights.enabled) return null;
  return (
    <ToolbarButton label="Undo highlight change" readingMode={readingMode} onClick={highlights.undo} disabled={!highlights.canUndo}>
      <Undo2 className="h-4 w-4" />
    </ToolbarButton>
  );
}

/** Whether highlights have reached the server; a failure can be retried by pressing it. */
export function SaveStatus({ highlights }: { highlights: HighlightController }) {
  if (highlights.saveStatus === 'idle') return null;
  if (highlights.saveStatus === 'error') {
    return (
      <button
        type="button"
        onClick={highlights.retrySave}
        title="Highlights are kept on this device. Press to try again."
        className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-semibold text-amber-600"
      >
        <CloudAlert className="h-4 w-4" />
        Not saved
      </button>
    );
  }
  const isSaving = highlights.saveStatus === 'saving';
  const Icon = isSaving ? Loader2 : CloudCheck;
  return (
    <span role="status" className={cn('inline-flex shrink-0 items-center gap-1 text-xs font-medium', isSaving ? 'text-blue-600' : 'text-emerald-600')}>
      <Icon className={cn('h-4 w-4', isSaving && 'animate-spin')} />
      <span className="sr-only md:not-sr-only">{isSaving ? 'Saving' : 'Saved'}</span>
    </span>
  );
}

export function CollapseToolbarButton({ readingMode, onCollapse }: {
  readingMode: PdfReadingMode;
  onCollapse: () => void;
}) {
  return (
    <ToolbarButton label="Hide toolbar" readingMode={readingMode} onClick={onCollapse}>
      <ChevronUp className="h-4 w-4" />
    </ToolbarButton>
  );
}
