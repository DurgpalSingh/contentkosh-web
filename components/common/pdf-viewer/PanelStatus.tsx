import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PDF_VIEWER_THEMES, type PdfReadingMode } from '@/lib/pdf-viewer/viewerConfig';

export function PanelSpinner({ label }: { label: string }) {
  return (
    <div className="flex justify-center p-6">
      <Loader2 className="h-5 w-5 animate-spin text-blue-600" aria-label={label} />
    </div>
  );
}

/** What a sidebar panel says when it has nothing to list. */
export function PanelMessage({ readingMode, children }: { readingMode: PdfReadingMode; children: React.ReactNode }) {
  return <p className={cn('p-4 text-center text-sm', PDF_VIEWER_THEMES[readingMode].muted)}>{children}</p>;
}
