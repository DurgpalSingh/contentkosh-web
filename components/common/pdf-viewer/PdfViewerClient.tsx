'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { DocumentGate, Viewer } from '@embedpdf/react/runtime';
import { useAuthStore } from '@/store/useAuthStore';
import { pdfEngine, pdfPlugins } from './engine';
import type { PdfViewerProps } from './types';
import { usePdfBytes } from './usePdfBytes';
import { ViewerWorkspace } from './ViewerWorkspace';

let openedDocumentCount = 0;

function LoadingState({ progress }: { progress: number | null }) {
  return (
    <div role="status" className="flex h-full flex-col items-center justify-center gap-3 bg-slate-100 text-slate-700">
      <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      <p className="text-sm font-semibold">Loading PDF...</p>
      {progress !== null && progress < 1 && (
        <div className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full bg-blue-600 transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

/** Reports a document that cannot be shown to the surrounding modal, which displays the message. */
function ReportFailure({ error, onError }: { error: unknown; onError: (error: unknown) => void }) {
  useEffect(() => {
    console.error('Failed to open PDF document:', error);
    onError(error);
  }, [error, onError]);
  return null;
}

export default function PdfViewerClient({
  blob,
  url,
  title,
  isFullscreen = false,
  contentId,
  highlightContentId,
  onUnsavedChangesChange,
  onRegisterHighlightSave,
  onRegisterHighlightDiscard,
  onReady,
  onError,
}: PdfViewerProps) {
  const { bytes, progress } = usePdfBytes(blob, url, onError);
  const userId = useAuthStore((state) => state.user?.id);
  const businessId = useAuthStore((state) => state.user?.businessId);

  // The viewer shows its own loading progress, so the modal's overlay can go away at once.
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  useEffect(() => onReadyRef.current(), [blob, url]);

  const source = useMemo(() => {
    if (!bytes) return null;
    openedDocumentCount += 1;
    // The engine takes ownership of the bytes it is given, so it receives a copy.
    return { kind: 'bytes' as const, id: `ck-pdf-${openedDocumentCount}`, bytes: bytes.slice() };
  }, [bytes]);

  if (!source || !bytes) return <LoadingState progress={progress} />;

  return (
    <Viewer key={source.id} engine={pdfEngine} plugins={pdfPlugins} initialDocuments={[{ source }]}>
      <DocumentGate
        fallback={<LoadingState progress={null} />}
        error={(error) => <ReportFailure error={error} onError={onError} />}
        locked={() => <ReportFailure error={new Error('The PDF is password protected.')} onError={onError} />}
      >
        <ViewerWorkspace
          title={title}
          isFullscreen={isFullscreen}
          preferenceScope={{ businessId, userId, contentId }}
          bytes={bytes}
          highlightContentId={highlightContentId}
          onUnsavedChangesChange={onUnsavedChangesChange}
          onRegisterHighlightSave={onRegisterHighlightSave}
          onRegisterHighlightDiscard={onRegisterHighlightDiscard}
        />
      </DocumentGate>
    </Viewer>
  );
}
