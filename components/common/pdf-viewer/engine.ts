import { localEngine } from '@embedpdf/engine';
import type { DocumentHandle } from '@embedpdf/engine-core/runtime';
import { createCapabilityToken, definePlugin } from '@embedpdf/react/runtime';
import { ZoomMode, stagePlugin, type StageCapability } from '@embedpdf/react/stage';
import { renderPlugin } from '@embedpdf/react/render';
import { interactionPlugin } from '@embedpdf/react/interaction';
import { selectionPlugin } from '@embedpdf/react/selection';
import { outlinePlugin } from '@embedpdf/react/outline';
import { PDF_VIEWER_FALLBACK_FONT, PDF_VIEWER_ZOOM } from '@/lib/pdf-viewer/viewerConfig';

/** A second stage over the same document, used as the page thumbnail strip. */
export const ThumbnailStageToken = createCapabilityToken<StageCapability>('ck-stage-thumbnails');

type DocumentHandleApi = { handle: () => DocumentHandle };

/** Gives components the open document, for reading page text and layout. */
export const DocumentHandleToken = createCapabilityToken<DocumentHandleApi>('ck-document-handle');

const documentHandlePlugin = definePlugin<void, DocumentHandleApi>({
  id: 'ck-document-handle',
  token: DocumentHandleToken,
  scope: 'document',
  create: (context) => ({ api: { handle: () => context.doc } }),
});

/** Shared by every viewer; this module is only ever loaded in the browser. */
export const pdfEngine = localEngine({
  fallbackFonts: [
    {
      key: PDF_VIEWER_FALLBACK_FONT.key,
      familyName: PDF_VIEWER_FALLBACK_FONT.familyName,
      url: `${window.location.origin}${PDF_VIEWER_FALLBACK_FONT.path}`,
    },
  ],
});

export const pdfPlugins = [
  stagePlugin({
    zoom: { mode: ZoomMode.FitWidth },
    minZoom: PDF_VIEWER_ZOOM.min,
    maxZoom: PDF_VIEWER_ZOOM.max,
    gap: { px: 12 },
    pageFrame: { bottom: 24 },
    scrollChaining: false,
  }),
  stagePlugin({
    id: 'ck-stage-thumbnails',
    token: ThumbnailStageToken,
    zoom: { mode: ZoomMode.FitWidth },
    gap: { px: 10 },
    padding: { top: 10, bottom: 10, left: 40, right: 40 },
    pageFrame: { bottom: 20 },
    fitAlign: { x: 'center', y: 'start' },
    interaction: false,
    zoomGestures: false,
    scrollChaining: false,
    // The strip is narrow by design; the default compact-screen rule would override its padding.
    responsive: [],
  }),
  renderPlugin(),
  interactionPlugin(),
  selectionPlugin(),
  outlinePlugin(),
  documentHandlePlugin,
];
