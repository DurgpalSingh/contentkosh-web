import { Loader2 } from 'lucide-react';
import { useStage, useStageState } from '@embedpdf/react/stage';
import { cn } from '@/lib/utils';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import { PanelMessage } from './PanelStatus';
import { TextPicture } from './TextPicture';
import type { DetectedHeadings } from './useDetectedHeadings';

const INDENT_PX = 14;

type DetectedHeadingsListProps = {
  detected: DetectedHeadings;
  readingMode: PdfReadingMode;
  onNavigate: () => void;
};

export function DetectedHeadingsList({ detected, readingMode, onNavigate }: DetectedHeadingsListProps) {
  const stage = useStage();
  const currentPageIndex = useStageState((state) => state.currentPageIndex);
  const theme = PDF_VIEWER_THEMES[readingMode];
  const { headings, done, scannedPages, pageCount } = detected;
  const current = headings.findLastIndex((heading) => heading.pageIndex <= currentPageIndex);

  return (
    <div className="h-full overflow-auto p-2">
      {!done && (
        <p className={cn('flex items-center gap-2 p-2 text-xs', theme.muted)} role="status">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Finding headings… page {scannedPages} of {pageCount}
        </p>
      )}
      {done && headings.length === 0 && <PanelMessage readingMode={readingMode}>This PDF has no headings.</PanelMessage>}
      <ul>
        {headings.map((heading, index) => (
          <li key={`${heading.pageIndex}-${heading.box.y}`} style={{ paddingLeft: heading.depth * INDENT_PX }}>
            <button
              type="button"
              onClick={() => {
                stage.reveal(heading.pageIndex, { rect: heading.box, align: { y: 'start' }, behavior: 'instant' });
                onNavigate();
              }}
              aria-label={`${heading.text}, page ${heading.pageIndex + 1}`}
              className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left', theme.hover, index === current && theme.active)}
            >
              <TextPicture
                pageIndex={heading.pageIndex}
                target={heading.box}
                label={heading.text}
                readingMode={readingMode}
                className="flex-1"
              />
              <span className={cn('shrink-0 text-[11px] font-medium', theme.muted)}>{heading.pageIndex + 1}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
