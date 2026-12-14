import { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { HIGHLIGHT_COLORS, MAX_NOTE_LENGTH, type Highlight } from '@/lib/pdf-viewer/highlights';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import { TextPicture } from './TextPicture';

type HighlightCardProps = {
  pageNumber: number;
  highlight: Highlight;
  readingMode: PdfReadingMode;
  onSaveNote: (note: string) => void;
  onRemove: () => void;
  onClose: () => void;
};

/** One highlight's words, note and removal. Docked at the bottom so it fits phones. */
export function HighlightCard({ pageNumber, highlight, readingMode, onSaveNote, onRemove, onClose }: HighlightCardProps) {
  const [note, setNote] = useState(highlight.note ?? '');
  const theme = PDF_VIEWER_THEMES[readingMode];

  return (
    <div
      role="group"
      aria-label="Highlight details"
      className={cn('absolute inset-x-2 bottom-2 z-30 mx-auto max-w-md rounded-2xl border p-3 shadow-2xl', theme.chrome)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // The surrounding viewer modal also closes on Escape; only this card should.
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="flex items-start gap-2">
        <span className="w-1 self-stretch rounded-full" style={{ backgroundColor: HIGHLIGHT_COLORS[highlight.color].hex }} />
        <TextPicture
          pageIndex={pageNumber - 1}
          target={{ start: highlight.start, count: highlight.count }}
          label={highlight.text}
          readingMode={readingMode}
          className="max-h-20 flex-1 overflow-y-auto"
        />
        <button type="button" onClick={onClose} aria-label="Close highlight details" className={cn('rounded-md p-1', theme.hover)}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <Textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={MAX_NOTE_LENGTH}
        rows={2}
        placeholder="Add a note"
        aria-label="Note"
        className="mt-2 select-text resize-none text-sm"
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} className="text-red-600 hover:text-red-700">
          <Trash2 className="mr-1.5 h-4 w-4" />
          Remove
        </Button>
        <span className={cn('text-xs tabular-nums', theme.muted)}>{note.length}/{MAX_NOTE_LENGTH}</span>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            onSaveNote(note);
            onClose();
          }}
          disabled={note.trim() === (highlight.note ?? '')}
          className="bg-blue-600 text-white hover:bg-blue-700"
        >
          Save note
        </Button>
      </div>
    </div>
  );
}
