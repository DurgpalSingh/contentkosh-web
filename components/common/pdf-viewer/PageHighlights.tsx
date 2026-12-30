import { useMemo, useState } from 'react';
import { usePage } from '@embedpdf/react/runtime';
import { useSelection } from '@embedpdf/react/selection';
import { quadInPixels, svgPoints } from '@embedpdf/web';
import { cn } from '@/lib/utils';
import { HIGHLIGHT_COLORS, type Highlight } from '@/lib/pdf-viewer/highlights';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';
import type { HighlightRef } from './useHighlights';
import { useTextLayout } from './useTextLayout';

type Point = { x: number; y: number };

function isInsidePolygon(point: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index];
    const b = polygon[previous];
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

type PageHighlightsProps = {
  highlights: Highlight[];
  readingMode: PdfReadingMode;
  onOpen: (target: HighlightRef) => void;
  children: React.ReactNode;
};

/** Draws a page's highlights from their saved character ranges, without touching the PDF. */
export function PageHighlights({ highlights, readingMode, onOpen, children }: PageHighlightsProps) {
  const page = usePage();
  const selection = useSelection();
  const layout = useTextLayout(page.ref, highlights.length > 0);
  const [hoveredHighlightId, setHoveredHighlightId] = useState<string | null>(null);

  const shapes = useMemo(
    () => (layout
      ? highlights.map((highlight) => ({
          highlight,
          polygons: layout.segments(highlight).map((segment) => quadInPixels(segment.quad, page.transform)),
        }))
      : []),
    [highlights, layout, page.transform]
  );

  // The overlay ignores the pointer so text under it stays selectable; pointer positions are matched here.
  const hitTest = (event: React.MouseEvent<HTMLDivElement>) => {
    if (selection.getSnapshot().range) return null;
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    return shapes.find(({ polygons }) => polygons.some((polygon) => isInsidePolygon(point, polygon))) ?? null;
  };

  const openAt = (event: React.MouseEvent<HTMLDivElement>) => {
    const hit = hitTest(event);
    if (hit) onOpen({ pageNumber: page.pageIndex + 1, id: hit.highlight.id });
  };

  return (
    <div
      className="absolute inset-0"
      onClick={openAt}
      onMouseMove={(event) => {
        const hit = hitTest(event);
        setHoveredHighlightId((current) => current === (hit?.highlight.id ?? null) ? current : hit?.highlight.id ?? null);
      }}
      onMouseLeave={() => setHoveredHighlightId(null)}
      style={{ cursor: hoveredHighlightId ? 'pointer' : undefined }}
    >
      {children}
      <svg className={cn('pointer-events-none absolute inset-0 h-full w-full overflow-visible', PDF_VIEWER_THEMES[readingMode].highlightBlend)}>
        {shapes.map(({ highlight, polygons }) =>
          polygons.map((polygon, index) => (
            <g key={`${highlight.id}-${index}`}>
              <polygon
                points={svgPoints(polygon)}
                fill={HIGHLIGHT_COLORS[highlight.color].hex}
                fillOpacity={0.45}
                stroke={highlight.id === hoveredHighlightId ? '#334155' : 'none'}
                strokeWidth={highlight.id === hoveredHighlightId ? 2 : 0}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {/* A dashed underline marks highlights that carry a note. */}
              {highlight.note && polygon.length === 4 && (
                <line
                  x1={polygon[3].x}
                  y1={polygon[3].y}
                  x2={polygon[2].x}
                  y2={polygon[2].y}
                  stroke="#475569"
                  strokeWidth={1.5}
                  strokeDasharray="3 2"
                />
              )}
            </g>
          ))
        )}
      </svg>
    </div>
  );
}
