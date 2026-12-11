export type PdfViewerProps = {
  blob?: Blob;
  url?: string;
  title: string;
  /** When true, the toolbar can be collapsed to give the PDF more room. */
  isFullscreen?: boolean;
  /** Highlighting is on only when this is given. */
  highlightContentId?: number;
  /** Lets the viewer remember the last page and reading mode of this content. */
  contentId?: number;
  onUnsavedChangesChange?: (hasUnsavedChanges: boolean) => void;
  onRegisterHighlightSave?: (save: (() => Promise<boolean>) | null) => void;
  /** Lets the modal's "Discard changes" drop highlights that failed to save. */
  onRegisterHighlightDiscard?: (discard: (() => void) | null) => void;
  onReady: () => void;
  onError: (error?: unknown) => void;
};
