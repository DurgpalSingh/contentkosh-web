import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useCapability, usePageList } from '@embedpdf/react/runtime';
import { useStage, useStageState } from '@embedpdf/react/stage';
import { cn } from '@/lib/utils';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import type { Box, DetectedHeading } from '@/lib/pdf-viewer/headings';
import { DocumentHandleToken } from './engine';
import { PanelMessage } from './PanelStatus';
import type { DetectedHeadings } from './useDetectedHeadings';

const INDENT_PX = 14;
/** Screen pixels per PDF point, so every heading picture is shown at the same text size. */
const PICTURE_SCALE = 1.15;
const PICTURE_PADDING = 2;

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
              <HeadingPicture heading={heading} readingMode={readingMode} />
              <span className={cn('ml-auto shrink-0 text-[11px] font-medium', theme.muted)}>{heading.pageIndex + 1}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The heading as printed. The words stored inside some PDFs are misspelled while
 * the page itself is right, so the page is what gets shown.
 */
function HeadingPicture({ heading, readingMode }: { heading: DetectedHeading; readingMode: PdfReadingMode }) {
  const documentHandle = useCapability(DocumentHandleToken);
  const page = usePageList()[heading.pageIndex];
  const holder = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(null);

  const area: Box = {
    x: Math.max(0, heading.box.x - PICTURE_PADDING),
    y: Math.max(0, heading.box.y - PICTURE_PADDING),
    width: heading.box.width + PICTURE_PADDING * 2,
    height: heading.box.height + PICTURE_PADDING * 2,
  };
  const { x, y, width, height } = area;
  const pageRef = page?.ref;

  useEffect(() => {
    const element = holder.current;
    if (!element || !pageRef) return;
    let cancelled = false;
    let revoke: (() => void) | undefined;

    const draw = async () => {
      const image = await documentHandle.handle().page(pageRef).render.image({
        target: { kind: 'rect', rect: { x, y, width, height } },
        viewport: { kind: 'scale', scale: PICTURE_SCALE * window.devicePixelRatio },
      });
      const picture = await image.objectUrl();
      if (cancelled) return picture.revoke();
      revoke = picture.revoke;
      setUrl(picture.url);
    };

    // A long book has hundreds of headings, so each is drawn only when scrolled near.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      draw().catch((error: unknown) => console.error('Failed to draw PDF heading:', error));
    }, { rootMargin: '200px' });
    observer.observe(element);

    return () => {
      cancelled = true;
      observer.disconnect();
      revoke?.();
    };
  }, [documentHandle, height, pageRef, width, x, y]);

  return (
    <span ref={holder} className="block min-w-0" style={{ width: width * PICTURE_SCALE, aspectRatio: `${width} / ${height}` }}>
      {url && (
        // A picture made in the browser, so there is nothing for the image optimiser to do.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" draggable={false} className={cn('h-full w-full rounded-sm', PDF_VIEWER_THEMES[readingMode].pageFilter)} />
      )}
    </span>
  );
}
