import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useCapability, usePageList } from '@embedpdf/react/runtime';
import { useStage } from '@embedpdf/react/stage';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { HIGHLIGHT_COLORS, type Highlight } from '@/lib/pdf-viewer/highlights';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import { DocumentHandleToken } from './engine';
import { PanelMessage, PanelSpinner } from './PanelStatus';
import { TextPicture } from './TextPicture';
import type { HighlightController } from './useHighlights';

type HighlightsPanelProps = {
  readingMode: PdfReadingMode;
  onNavigate: () => void;
  highlights: HighlightController;
};

export function HighlightsPanel({ readingMode, onNavigate, highlights }: HighlightsPanelProps) {
  const stage = useStage();
  const pageList = usePageList();
  const documentHandle = useCapability(DocumentHandleToken);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const theme = PDF_VIEWER_THEMES[readingMode];

  const jumpTo = (pageNumber: number, highlight: Highlight) => {
    const page = pageList[pageNumber - 1];
    if (!page) return;
    documentHandle.handle().page(page.ref).text.layout()
      .then(
        (layout) => {
          const [segment] = layout.segments(highlight);
          stage.reveal(pageNumber - 1, { rect: segment?.rect, align: { y: 'center' }, behavior: 'instant' });
        },
        (error: unknown) => {
          console.error('Failed to locate PDF highlight:', error);
          stage.goToPage(pageNumber - 1, { behavior: 'instant' });
        }
      )
      .then(onNavigate);
  };

  if (highlights.phase === 'loading') {
    return <PanelSpinner label="Loading highlights" />;
  }

  if (highlights.count === 0) {
    return <PanelMessage readingMode={readingMode}>Select text on a page to highlight it.</PanelMessage>;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1 px-2 pt-2">
        {isConfirmingClear ? (
          <>
            <span className="mr-auto text-xs font-medium">Remove all {highlights.count} highlights?</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setIsConfirmingClear(false)}>Cancel</Button>
            <Button
              type="button"
              size="sm"
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => {
                highlights.clearAll();
                setIsConfirmingClear(false);
              }}
            >
              Remove all
            </Button>
          </>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={() => setIsConfirmingClear(true)}>Clear all</Button>
        )}
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-auto p-2">
        {Object.entries(highlights.pages)
          .sort(([left], [right]) => Number(left) - Number(right))
          .flatMap(([pageKey, pageHighlights]) =>
            pageHighlights.map((highlight) => (
              <li key={highlight.id} className="flex items-start gap-1">
                <button
                  type="button"
                  onClick={() => jumpTo(Number(pageKey), highlight)}
                  className={cn('flex min-w-0 flex-1 gap-2 rounded-lg p-2 text-left', theme.hover)}
                >
                  <span className="w-1 shrink-0 self-stretch rounded-full" style={{ backgroundColor: HIGHLIGHT_COLORS[highlight.color].hex }} />
                  <span className="min-w-0 flex-1">
                    <TextPicture
                      pageIndex={Number(pageKey) - 1}
                      target={{ start: highlight.start, count: highlight.count }}
                      label={highlight.text}
                      readingMode={readingMode}
                      className="max-h-24 overflow-hidden"
                    />
                    {highlight.note && <span className={cn('mt-1 block break-words text-xs italic', theme.muted)}>{highlight.note}</span>}
                    <span className={cn('mt-1 block text-[11px] font-medium', theme.muted)}>Page {pageKey}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => highlights.remove({ pageNumber: Number(pageKey), id: highlight.id })}
                  aria-label="Remove highlight"
                  title="Remove highlight"
                  className={cn('mt-1 rounded-md p-1.5', theme.hover)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))
          )}
      </ul>
    </div>
  );
}
