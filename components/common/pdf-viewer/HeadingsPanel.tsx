import { ChevronDown, ChevronRight } from 'lucide-react';
import { useOutline, useOutlineState } from '@embedpdf/react/outline';
import { cn } from '@/lib/utils';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';

import { PanelMessage, PanelSpinner } from './PanelStatus';

const INDENT_PX = 14;

/** The PDF's built-in headings; choosing one jumps to its page. */
export function HeadingsPanel({ readingMode, onNavigate }: { readingMode: PdfReadingMode; onNavigate: () => void }) {
  const outline = useOutline();
  const { rows, status, current } = useOutlineState();
  const theme = PDF_VIEWER_THEMES[readingMode];

  if (rows.length === 0) {
    return status === 'idle' || status === 'loading'
      ? <PanelSpinner label="Loading headings" />
      : <PanelMessage readingMode={readingMode}>This PDF has no headings.</PanelMessage>;
  }

  return (
    <ul className="h-full overflow-auto p-2">
      {rows.map((row, index) => {
        const isCurrent = current !== null && JSON.stringify(current) === JSON.stringify(row.item.ref);
        const Chevron = row.expanded ? ChevronDown : ChevronRight;
        return (
          <li key={index} className="flex items-start" style={{ paddingLeft: row.depth * INDENT_PX }}>
            {row.hasChildren ? (
              <button
                type="button"
                onClick={() => outline.toggle(row.item.ref)}
                aria-label={row.expanded ? 'Collapse heading' : 'Expand heading'}
                aria-expanded={row.expanded}
                className={cn('flex h-8 w-6 shrink-0 items-center justify-center rounded-md', theme.hover)}
              >
                <Chevron className="h-4 w-4" />
              </button>
            ) : (
              <span className="w-6 shrink-0" />
            )}
            <button
              type="button"
              onClick={() => {
                outline.activate(row.item.ref);
                onNavigate();
              }}
              className={cn(
                'min-w-0 flex-1 break-words rounded-md px-2 py-1.5 text-left text-sm leading-5',
                row.depth === 0 && 'font-medium',
                theme.hover,
                isCurrent && theme.active
              )}
            >
              {row.item.title}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
