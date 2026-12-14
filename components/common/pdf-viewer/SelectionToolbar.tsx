import { StickyNote } from 'lucide-react';
import { cn } from '@/lib/utils';
import { HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/pdf-viewer/highlights';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';

type SelectionToolbarProps = {
  readingMode: PdfReadingMode;
  onHighlight: (color: HighlightColor) => void;
  onAddNote: () => void;
};

/** The popup over selected text. */
export function SelectionToolbar({ readingMode, onHighlight, onAddNote }: SelectionToolbarProps) {
  const theme = PDF_VIEWER_THEMES[readingMode];

  return (
    <div
      role="toolbar"
      aria-label="Highlight selected text"
      // Keeping the press from reaching the page stops it clearing the selection first.
      onPointerDown={(event) => event.preventDefault()}
      className={cn('flex items-center gap-1 rounded-xl border p-1 shadow-lg', theme.chrome)}
    >
      {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((color) => (
        <button
          key={color}
          type="button"
          onClick={() => onHighlight(color)}
          aria-label={`Highlight ${HIGHLIGHT_COLORS[color].label.toLowerCase()}`}
          title={`Highlight ${HIGHLIGHT_COLORS[color].label.toLowerCase()}`}
          className={cn('flex h-9 w-9 items-center justify-center rounded-lg', theme.hover)}
        >
          <span className="h-5 w-5 rounded-full ring-1 ring-black/15" style={{ backgroundColor: HIGHLIGHT_COLORS[color].hex }} />
        </button>
      ))}
      <button
        type="button"
        onClick={onAddNote}
        aria-label="Highlight and add a note"
        title="Highlight and add a note"
        className={cn('flex h-9 w-9 items-center justify-center rounded-lg', theme.hover)}
      >
        <StickyNote className="h-4 w-4" />
      </button>
    </div>
  );
}
