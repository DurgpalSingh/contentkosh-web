import { useEffect } from 'react';
import { Stage, useStage, useStageState } from '@embedpdf/react/stage';
import { RenderLayer } from '@embedpdf/react/render';
import { cn } from '@/lib/utils';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import { ThumbnailStageToken } from './engine';

export function ThumbnailsPanel({ readingMode, onNavigate }: { readingMode: PdfReadingMode; onNavigate: () => void }) {
  const mainStage = useStage();
  const thumbnailStage = useStage(ThumbnailStageToken);
  const currentPageIndex = useStageState((state) => state.currentPageIndex);
  const theme = PDF_VIEWER_THEMES[readingMode];

  useEffect(() => {
    thumbnailStage.reveal(currentPageIndex);
  }, [currentPageIndex, thumbnailStage]);

  return (
    <Stage
      token={ThumbnailStageToken}
      style={{ height: '100%', width: '100%' }}
      pageChrome={(page) => (
        <span className={cn('absolute bottom-0 left-0 w-full text-center text-[11px] leading-5', theme.muted)}>
          {page.pageIndex + 1}
        </span>
      )}
    >
      {(page) => (
        <button
          type="button"
          onClick={() => {
            mainStage.goToPage(page.pageIndex, { behavior: 'instant' });
            onNavigate();
          }}
          aria-label={`Go to page ${page.pageIndex + 1}`}
          aria-current={page.pageIndex === currentPageIndex ? 'page' : undefined}
          className="absolute inset-0 block h-full w-full bg-white"
        >
          <span className={cn('absolute inset-0 block', theme.pageFilter)}>
            <RenderLayer thumbnail />
          </span>
          {page.pageIndex === currentPageIndex && <span className="absolute inset-0 block ring-4 ring-inset ring-blue-600" />}
        </button>
      )}
    </Stage>
  );
}
