import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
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

type HeadingRow = { heading: DetectedHeadings['headings'][number]; index: number; key: string; hasChildren: boolean };

/** Headings still on screen: everything under a collapsed heading is skipped. */
function visibleRows(headings: DetectedHeadings['headings'], collapsed: ReadonlySet<string>): HeadingRow[] {
  const rows: HeadingRow[] = [];
  let hiddenBelowDepth = Infinity;
  headings.forEach((heading, index) => {
    if (heading.depth > hiddenBelowDepth) return;
    hiddenBelowDepth = Infinity;
    const key = `${heading.pageIndex}-${heading.box.y}`;
    const hasChildren = (headings[index + 1]?.depth ?? 0) > heading.depth;
    rows.push({ heading, index, key, hasChildren });
    if (hasChildren && collapsed.has(key)) hiddenBelowDepth = heading.depth;
  });
  return rows;
}

export function DetectedHeadingsList({ detected, readingMode, onNavigate }: DetectedHeadingsListProps) {
  const stage = useStage();
  const currentPageIndex = useStageState((state) => state.currentPageIndex);
  const theme = PDF_VIEWER_THEMES[readingMode];
  const { headings, done, scannedPages, pageCount } = detected;
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const current = headings.findLastIndex((heading) => heading.pageIndex <= currentPageIndex);
  const rows = useMemo(() => visibleRows(headings, collapsed), [headings, collapsed]);

  const toggle = (key: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });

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
        {rows.map(({ heading, index, key, hasChildren }) => (
          <li key={key} className="flex items-start" style={{ paddingLeft: heading.depth * INDENT_PX }}>
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggle(key)}
                aria-label={collapsed.has(key) ? 'Expand heading' : 'Collapse heading'}
                aria-expanded={!collapsed.has(key)}
                className={cn('flex h-8 w-6 shrink-0 items-center justify-center rounded-md', theme.hover)}
              >
                {collapsed.has(key) ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
            ) : (
              <span className="w-6 shrink-0" />
            )}
            <button
              type="button"
              onClick={() => {
                stage.reveal(heading.pageIndex, { rect: heading.box, align: { y: 'start' }, behavior: 'instant' });
                onNavigate();
              }}
              aria-label={`${heading.text}, page ${heading.pageIndex + 1}`}
              className={cn('flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left', theme.hover, index === current && theme.active)}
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
