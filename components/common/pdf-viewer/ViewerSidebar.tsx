import { Highlighter, LayoutGrid, ListTree } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DetectedHeadingsList } from './DetectedHeadingsList';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import { HeadingsPanel } from './HeadingsPanel';
import { HighlightsPanel } from './HighlightsPanel';
import { ThumbnailsPanel } from './ThumbnailsPanel';
import type { DetectedHeadings } from './useDetectedHeadings';
import type { HighlightController } from './useHighlights';

const SIDEBAR_TABS = [
  { id: 'headings', label: 'Headings', Icon: ListTree },
  { id: 'pages', label: 'Pages', Icon: LayoutGrid },
  { id: 'highlights', label: 'Highlights', Icon: Highlighter },
] as const;

export type PdfSidebarTab = (typeof SIDEBAR_TABS)[number]['id'];

type ViewerSidebarProps = {
  readingMode: PdfReadingMode;
  tab: PdfSidebarTab;
  onTabChange: (tab: PdfSidebarTab) => void;
  /** Called after the user jumps somewhere, so the phone drawer can close. */
  onNavigate: () => void;
  highlights: HighlightController;
  detectedHeadings: DetectedHeadings;
};

export function ViewerSidebar({ readingMode, tab, onTabChange, onNavigate, highlights, detectedHeadings }: ViewerSidebarProps) {
  const theme = PDF_VIEWER_THEMES[readingMode];
  // Only students highlight, so others have no highlights tab.
  const tabs = SIDEBAR_TABS.filter(({ id }) => highlights.enabled || id !== 'highlights');
  const panelProps = { readingMode, onNavigate };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div role="tablist" className={cn('flex shrink-0 gap-1 border-b p-2', theme.chrome)}>
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === tab}
            onClick={() => onTabChange(id)}
            className={cn(
              'flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold',
              theme.hover,
              id === tab && theme.active
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1">
        {tab === 'headings' && (detectedHeadings.active
          ? <DetectedHeadingsList {...panelProps} detected={detectedHeadings} />
          : <HeadingsPanel {...panelProps} />)}
        {tab === 'pages' && <ThumbnailsPanel {...panelProps} />}
        {tab === 'highlights' && <HighlightsPanel {...panelProps} highlights={highlights} />}
      </div>
    </div>
  );
}
