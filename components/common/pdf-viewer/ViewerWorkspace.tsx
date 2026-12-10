import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Scrollbar, Stage, useStage, useStageState } from '@embedpdf/react/stage';
import { RenderLayer } from '@embedpdf/react/render';
import { PagePointerSource } from '@embedpdf/react/interaction';
import { SelectionHandles, SelectionLayer, SelectionMenu } from '@embedpdf/react/selection';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { deviceKey } from '@/lib/pdf-viewer/deviceStorage';
import type { Highlight } from '@/lib/pdf-viewer/highlights';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import { loadPdfPreferences, savePdfPreferences, type PdfPreferenceScope } from '@/lib/pdf-viewer/viewerPreferences';
import { HighlightCard } from './HighlightCard';
import { PageHighlights } from './PageHighlights';
import { SelectionToolbar } from './SelectionToolbar';
import type { PdfViewerProps } from './types';
import { useDetectedHeadings } from './useDetectedHeadings';
import { useHighlights, type HighlightRef } from './useHighlights';
import { useIsDesktop } from './useIsDesktop';
import { useIsScannedPdf } from './useScannedNotice';
import { ViewerSidebar, type PdfSidebarTab } from './ViewerSidebar';
import {
  CollapseToolbarButton,
  PageControls,
  ReadingModeSwitch,
  SaveStatus,
  SidebarToggle,
  UndoButton,
  ZoomControls,
} from './ViewerToolbar';

const NO_HIGHLIGHTS: Highlight[] = [];

type ViewerWorkspaceProps = Pick<
  PdfViewerProps,
  'title' | 'highlightContentId' | 'onUnsavedChangesChange' | 'onRegisterHighlightSave' | 'onRegisterHighlightDiscard'
> & {
  isFullscreen: boolean;
  preferenceScope: PdfPreferenceScope;
  bytes: Uint8Array;
};

function Notice({ children, onAction, actionLabel }: { children: React.ReactNode; onAction?: () => void; actionLabel?: string }) {
  return (
    <div role="status" className="flex shrink-0 items-center gap-3 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <p className="flex-1">{children}</p>
      {onAction && <button type="button" onClick={onAction} className="font-semibold underline">{actionLabel}</button>}
    </div>
  );
}

/** Reopens the document on the page last read, then keeps that page up to date. */
function useResumeLastPage(scope: PdfPreferenceScope) {
  const stage = useStage();
  const pageCount = useStageState((state) => state.pageCount);
  const currentPageIndex = useStageState((state) => state.currentPageIndex);
  const [restored, setRestored] = useState(false);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  useEffect(() => {
    if (restored || pageCount === 0) return;
    // Wait a frame so the stage has measured itself and placed the first page.
    const frame = requestAnimationFrame(() => {
      const { pageIndex } = loadPdfPreferences(scopeRef.current);
      if (pageIndex) stage.goToPage(pageIndex, { behavior: 'instant' });
      setRestored(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [pageCount, restored, stage]);

  useEffect(() => {
    if (restored) savePdfPreferences(scopeRef.current, { pageIndex: currentPageIndex });
  }, [currentPageIndex, restored]);
}

export function ViewerWorkspace({
  title,
  isFullscreen,
  preferenceScope,
  bytes,
  highlightContentId,
  onUnsavedChangesChange,
  onRegisterHighlightSave,
  onRegisterHighlightDiscard,
}: ViewerWorkspaceProps) {
  const highlights = useHighlights({
    scope: preferenceScope,
    highlightContentId,
    bytes,
    onUnsavedChangesChange,
    onRegisterHighlightSave,
    onRegisterHighlightDiscard,
  });
  const isScanned = useIsScannedPdf();
  const { businessId, contentId } = preferenceScope;
  // Headings belong to the file, not to the reader, so everyone on this device shares them.
  const detectedHeadings = useDetectedHeadings(
    contentId === undefined ? null : deviceKey('headings', businessId, contentId, bytes.byteLength)
  );
  const [openHighlight, setOpenHighlight] = useState<HighlightRef | null>(null);
  const canHighlight = highlights.enabled && highlights.phase === 'ready';
  const openedHighlight = openHighlight
    ? highlights.pages[String(openHighlight.pageNumber)]?.find((highlight) => highlight.id === openHighlight.id)
    : undefined;
  const isDesktop = useIsDesktop();
  const pageCount = useStageState((state) => state.pageCount);
  const [readingMode, setReadingMode] = useState<PdfReadingMode>(
    () => loadPdfPreferences(preferenceScope).readingMode ?? 'light'
  );
  const [sidebarTab, setSidebarTab] = useState<PdfSidebarTab>('headings');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isToolbarCollapsed, setIsToolbarCollapsed] = useState(false);
  const theme = PDF_VIEWER_THEMES[readingMode];
  const isToolbarVisible = !(isFullscreen && isToolbarCollapsed);

  useResumeLastPage(preferenceScope);

  // Always start expanded when entering or leaving full screen.
  useEffect(() => {
    setIsToolbarCollapsed(false);
  }, [isFullscreen]);

  const changeReadingMode = (mode: PdfReadingMode) => {
    setReadingMode(mode);
    savePdfPreferences(preferenceScope, { readingMode: mode });
  };

  const sidebarProps = { readingMode, tab: sidebarTab, onTabChange: setSidebarTab, highlights, detectedHeadings };
  const toggleSidebar = () => (isDesktop ? setIsSidebarOpen((open) => !open) : setIsDrawerOpen(true));
  const sidebarToggle = (
    <SidebarToggle readingMode={readingMode} open={isDesktop ? isSidebarOpen : isDrawerOpen} onToggle={toggleSidebar} />
  );

  return (
    // Copying PDF text is not allowed. Selection on the page is drawn by the engine and has no
    // clipboard wiring; `select-none` stops copying the text shown in lists and cards.
    <div className={cn('relative flex h-full min-h-0 flex-col select-none', theme.canvas)} aria-label={`${title} PDF preview`}>
      {!isToolbarVisible && (
        <button
          type="button"
          onClick={() => setIsToolbarCollapsed(false)}
          aria-label="Show toolbar"
          title="Show toolbar"
          className={cn('absolute right-4 top-0 z-20 flex h-6 w-10 items-center justify-center rounded-b-lg border border-t-0 shadow-md', theme.chrome)}
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      )}

      {isToolbarVisible && (
        <div className={cn('z-10 flex shrink-0 items-center justify-between gap-2 border-b px-2 py-1.5 shadow-sm md:px-4', theme.chrome)}>
          {isDesktop && sidebarToggle}
          <PageControls readingMode={readingMode} />
          {isDesktop && <ZoomControls readingMode={readingMode} />}
          <div className="flex items-center gap-1">
            <SaveStatus highlights={highlights} />
            {isDesktop && <UndoButton readingMode={readingMode} highlights={highlights} />}
            <ReadingModeSwitch readingMode={readingMode} onChange={changeReadingMode} />
            {isFullscreen && <CollapseToolbarButton readingMode={readingMode} onCollapse={() => setIsToolbarCollapsed(true)} />}
          </div>
        </div>
      )}

      {highlights.phase === 'error' && (
        <Notice onAction={highlights.retryLoad} actionLabel="Try again">
          Your highlights could not be loaded, so highlighting is paused.
        </Notice>
      )}
      {highlights.notice && <Notice onAction={highlights.dismissNotice} actionLabel="OK">{highlights.notice}</Notice>}
      {highlights.enabled && isScanned && (
        <Notice>This looks like a scanned PDF, so its text cannot be selected or highlighted.</Notice>
      )}

      <div className="relative flex min-h-0 flex-1">
        {isDesktop && isSidebarOpen && (
          <aside className={cn('w-64 shrink-0 border-r', theme.chrome)}>
            <ViewerSidebar {...sidebarProps} onNavigate={() => {}} />
          </aside>
        )}

        <Stage
          style={{ flex: 1, minWidth: 0, minHeight: 0 }}
          overlay={
            <>
              <SelectionHandles />
              {canHighlight && (
                <SelectionMenu>
                  <SelectionToolbar
                    readingMode={readingMode}
                    onHighlight={(color) => void highlights.highlightSelection(color)}
                    onAddNote={() => void highlights.highlightSelection('yellow').then(setOpenHighlight)}
                  />
                </SelectionMenu>
              )}
              <Scrollbar axis="y" autoHide={false} />
              <Scrollbar axis="x" />
            </>
          }
          pageChrome={(page) => (
            <span className={cn('absolute bottom-0 left-0 w-full text-center text-xs font-medium leading-6', theme.muted)}>
              Page {page.pageIndex + 1} of {pageCount}
            </span>
          )}
        >
          {(page) => (
            <PageHighlights
              highlights={highlights.pages[String(page.pageIndex + 1)] ?? NO_HIGHLIGHTS}
              readingMode={readingMode}
              onOpen={setOpenHighlight}
            >
              <div className={cn('absolute inset-0 bg-white shadow-md', theme.pageFilter)}>
                <RenderLayer />
              </div>
              <SelectionLayer />
              <PagePointerSource />
            </PageHighlights>
          )}
        </Stage>

        {openHighlight && openedHighlight && (
          <HighlightCard
            key={openHighlight.id}
            pageNumber={openHighlight.pageNumber}
            highlight={openedHighlight}
            readingMode={readingMode}
            onSaveNote={(note) => highlights.setNote(openHighlight, note)}
            onRemove={() => {
              highlights.remove(openHighlight);
              setOpenHighlight(null);
            }}
            onClose={() => setOpenHighlight(null)}
          />
        )}
      </div>

      {!isDesktop && isToolbarVisible && (
        <div className={cn('flex shrink-0 items-center justify-between border-t px-3 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]', theme.chrome)}>
          {sidebarToggle}
          <UndoButton readingMode={readingMode} highlights={highlights} />
          <ZoomControls readingMode={readingMode} />
        </div>
      )}

      {!isDesktop && (
        <Sheet open={isDrawerOpen} onOpenChange={setIsDrawerOpen}>
          <SheetContent
            className={cn('select-none', theme.chrome)}
            aria-describedby={undefined}
            // The surrounding viewer modal also closes on Escape; only the drawer should.
            onEscapeKeyDown={(event) => event.stopPropagation()}
          >
            <SheetTitle className="px-3 pt-3 text-sm font-semibold">Contents</SheetTitle>
            <div className="mt-2 min-h-0 flex-1">
              <ViewerSidebar {...sidebarProps} onNavigate={() => setIsDrawerOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
