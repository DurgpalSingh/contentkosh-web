import { useEffect, useRef, useState } from 'react';
import { useCapability, usePageList } from '@embedpdf/react/runtime';
import { cn } from '@/lib/utils';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import type { Box } from '@/lib/pdf-viewer/headings';
import { areaAround, wordBoxes, type WordBox, type WordTarget } from '@/lib/pdf-viewer/words';
import { DocumentHandleToken } from './engine';

/** Lettering size on screen, so text from any size of print is shown alike. */
const FONT_SIZE_PX = 13;
const PICTURE_PADDING = 1;

type Picture = { url: string; area: Box; words: WordBox[] };

type TextPictureProps = {
  pageIndex: number;
  target: WordTarget;
  /** Read out in place of the picture. */
  label: string;
  readingMode: PdfReadingMode;
  className?: string;
};

/**
 * Words shown as the page prints them, wrapping like text. The text stored inside some
 * PDFs is misspelled while the page itself is right, so the page is what gets shown.
 */
export function TextPicture({ pageIndex, target, label, readingMode, className }: TextPictureProps) {
  const documentHandle = useCapability(DocumentHandleToken);
  const pageRef = usePageList()[pageIndex]?.ref;
  const holder = useRef<HTMLSpanElement>(null);
  const [picture, setPicture] = useState<Picture | null>(null);
  const targetKey = JSON.stringify(target);

  useEffect(() => {
    const element = holder.current;
    if (!element || !pageRef) return;
    let cancelled = false;
    let revoke: (() => void) | undefined;

    const draw = async () => {
      const page = documentHandle.handle().page(pageRef);
      const words = wordBoxes((await page.text.layout()).runs, JSON.parse(targetKey) as WordTarget);
      if (words.length === 0) return;
      // The smallest lettering is enlarged the most, so the picture is drawn sharp enough for it.
      const scale = FONT_SIZE_PX / Math.min(...words.map((word) => word.fontSize));
      const area = areaAround(words, PICTURE_PADDING);
      const image = await page.render.image({
        target: { kind: 'rect', rect: area },
        viewport: { kind: 'scale', scale: scale * window.devicePixelRatio },
      });
      const objectUrl = await image.objectUrl();
      if (cancelled) return objectUrl.revoke();
      revoke = objectUrl.revoke;
      setPicture({ url: objectUrl.url, area, words });
    };

    // A long book has hundreds of headings, so each is drawn only when scrolled near.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      draw().catch((error: unknown) => console.error('Failed to draw PDF text:', error));
    }, { rootMargin: '200px' });
    observer.observe(element);

    return () => {
      cancelled = true;
      observer.disconnect();
      revoke?.();
    };
  }, [documentHandle, pageRef, targetKey]);

  return (
    <span ref={holder} role="img" aria-label={label} className={cn('block min-h-5 min-w-0', className)}>
      {picture && (
        <span className={cn('inline-flex max-w-full flex-wrap items-center gap-x-1 rounded bg-white px-0.5 grayscale', PDF_VIEWER_THEMES[readingMode].pageFilter)}>
          {picture.words.map((word) => {
            // Each word has its own scale, so large and small print come out alike.
            const scale = FONT_SIZE_PX / word.fontSize;
            return (
              <span
                key={`${word.x}-${word.y}`}
                className="block max-w-full bg-no-repeat"
                style={{
                  width: word.width * scale,
                  height: word.height * scale,
                  backgroundImage: `url(${picture.url})`,
                  backgroundSize: `${picture.area.width * scale}px ${picture.area.height * scale}px`,
                  backgroundPosition: `${(picture.area.x - word.x) * scale}px ${(picture.area.y - word.y) * scale}px`,
                }}
              />
            );
          })}
        </span>
      )}
    </span>
  );
}
