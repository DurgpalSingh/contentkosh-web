'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { X, AlertCircle, Info, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Content, Subject } from '@/lib/api';
import { MultiFileUploadArea } from '../dashboard/contents/MultiFileUploadArea';
import { SelectedContentFileItem } from '../dashboard/contents/SelectedContentFileItem';
import {
  DEFAULT_CONTENT_STATUS,
  collectTitleErrors,
  getFileKey,
  getRunFailureMessage,
  isUploaded,
  uploadFilesSequentially,
  withoutKey,
} from '../dashboard/contents/contentUpload.utils';
import {
  CONTENT_UPLOAD_ACCEPT,
  CONTENT_UPLOAD_INFO_ITEMS,
  CONTENT_UPLOAD_LABEL,
  CONTENT_UPLOAD_MAX_FILES,
  CONTENT_UPLOAD_MESSAGES,
  getContentTitleFromFileName,
} from '@/lib/content-upload.config';
import {
  type ContentUploadBatchOption,
  type FileUploadStates,
  type SelectedContentFile,
} from '@/types/contentUpload';
import { Select } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { toast } from 'sonner';
import { DeleteConfirmModal } from '@/components/modals/DeleteConfirmModal';

interface AddContentModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedBatchId?: number;
  onBatchChange: (batchId?: number) => void;
  batches: ContentUploadBatchOption[];
  subjects: Subject[];
  initialSubjectId?: number;
  onCreated?: () => void;
}

export function AddContentModal({
  isOpen,
  onClose,
  selectedBatchId,
  onBatchChange,
  batches,
  subjects,
  initialSubjectId,
  onCreated,
}: AddContentModalProps) {
  const [status, setStatus] = useState<Content.status>(DEFAULT_CONTENT_STATUS);
  const [selectedFiles, setSelectedFiles] = useState<SelectedContentFile[]>([]);
  const [titleErrors, setTitleErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isUploadInfoOpen, setIsUploadInfoOpen] = useState(false);
  const [isDiscardConfirmationOpen, setIsDiscardConfirmationOpen] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | undefined>(initialSubjectId);
  // Per-file upload result, so an interrupted upload can resume without re-sending finished files.
  const [uploadStates, setUploadStates] = useState<FileUploadStates>({});
  const [networkLost, setNetworkLost] = useState(false);
  const initialBatchIdRef = useRef(selectedBatchId);

  const reset = useCallback(() => {
    setStatus(DEFAULT_CONTENT_STATUS);
    setSelectedFiles([]);
    setTitleErrors({});
    setError(null);
    setUploadStates({});
    setNetworkLost(false);
    setSelectedSubjectId(initialSubjectId);
  }, [initialSubjectId]);

  const handleClose = useCallback(() => {
    if (loading || isDiscardConfirmationOpen) return;
    const hasUnsavedChanges =
      selectedFiles.length > 0 ||
      status !== DEFAULT_CONTENT_STATUS ||
      selectedSubjectId !== initialSubjectId ||
      selectedBatchId !== initialBatchIdRef.current;
    if (hasUnsavedChanges) {
      setIsDiscardConfirmationOpen(true);
      return;
    }
    reset();
    onClose();
  }, [initialSubjectId, isDiscardConfirmationOpen, loading, onClose, reset, selectedBatchId, selectedFiles.length, selectedSubjectId, status]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !loading) handleClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [handleClose, isOpen, loading]);

  useEffect(() => {
    if (!isOpen || !loading) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isOpen, loading]);

  useEffect(() => {
    if (!isOpen || !networkLost) return;
    const handleOnline = () => {
      setError(CONTENT_UPLOAD_MESSAGES.connectionRestored);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [isOpen, networkLost]);

  useEffect(() => {
    if (!isOpen) {
      setIsDiscardConfirmationOpen(false);
      return;
    }
    setSelectedSubjectId(initialSubjectId);
  }, [isOpen, initialSubjectId, subjects]);

  const handleAddFiles = (files: File[]) => {
    setSelectedFiles((prev) => {
      const existingKeys = new Set(prev.map((item) => item.id));
      const added = files
        .filter((file) => !existingKeys.has(getFileKey(file)))
        .map((file) => ({
          id: getFileKey(file),
          file,
          title: getContentTitleFromFileName(file.name),
        }));
      return [...prev, ...added];
    });
  };

  const handleRemoveFile = (id: string) => {
    setSelectedFiles((prev) => prev.filter((item) => item.id !== id));
    setUploadStates((prev) => withoutKey(prev, id));
    setTitleErrors((prev) => withoutKey(prev, id));
    setError(null);
  };

  const handleTitleChange = (id: string, title: string) => {
    setSelectedFiles((prev) => prev.map((item) => (item.id === id ? { ...item, title } : item)));
    setTitleErrors((prev) => withoutKey(prev, id));
  };

  const recordFileResult = (id: string, state: FileUploadStates[string]) =>
    setUploadStates((prev) => ({ ...prev, [id]: state }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedBatchId === undefined) return setError(CONTENT_UPLOAD_MESSAGES.batchRequired);
    if (selectedFiles.length === 0) return setError(CONTENT_UPLOAD_MESSAGES.filesRequired);

    // Files that already reached the server are never sent again.
    const filesToUpload = selectedFiles.filter((item) => !isUploaded(uploadStates, item.id));
    const nextTitleErrors = collectTitleErrors(filesToUpload);
    setTitleErrors(nextTitleErrors);
    if (Object.keys(nextTitleErrors).length > 0) return setError(CONTENT_UPLOAD_MESSAGES.fixTitles);

    setLoading(true);
    setError(null);
    setNetworkLost(false);
    const summary = await uploadFilesSequentially(
      filesToUpload,
      { batchId: selectedBatchId, status, subjectId: selectedSubjectId },
      recordFileResult,
    );
    setLoading(false);

    if (summary.uploadedCount > 0) onCreated?.();
    const failureMessage = getRunFailureMessage(summary);
    if (failureMessage) {
      setNetworkLost(summary.connectionLost);
      return setError(failureMessage);
    }

    toast.success(CONTENT_UPLOAD_MESSAGES.uploadedSuccess(selectedFiles.length));
    reset();
    onClose();
  };

  const uploadedCount = selectedFiles.filter((item) => isUploaded(uploadStates, item.id)).length;
  const remainingCount = selectedFiles.length - uploadedCount;
  const hasPartialUpload = uploadedCount > 0 && remainingCount > 0;

  const getSubmitLabel = (): string => {
    if (loading) return 'Uploading...';
    if (hasPartialUpload) return `${networkLost ? 'Resume upload' : 'Retry failed'} (${remainingCount} remaining)`;
    return selectedFiles.length > 1 ? `Upload ${selectedFiles.length} files` : 'Upload';
  };

  if (!isOpen) return null;

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={handleClose} />

      <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-y-auto max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-blue-600 to-blue-700">
          <h2 className="text-lg font-semibold text-white">Add Content</h2>
          <Button variant="ghost" size="icon" onClick={handleClose} disabled={loading} className="text-white/80 hover:text-white hover:bg-white/20">
            <X className="h-5 w-5" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded text-sm flex items-start gap-2">
              {networkLost ? <WifiOff className="w-5 h-5 flex-shrink-0 mt-0.5" /> : <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />}
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700">Batch <span className="text-red-500">*</span></label>
            <Select
              id="add-content-batch"
              disabled={loading || uploadedCount > 0}
              value={selectedBatchId ?? ''}
              onChange={(value) =>
                onBatchChange(value === '' ? undefined : Number(value))
              }
              options={[
                { value: '', label: 'Select a batch' },
                ...batches.flatMap((b) =>
                  typeof b.id === 'number'
                    ? [
                        {
                          value: b.id,
                          label: `${b.displayName || b.codeName || 'Unnamed Batch'}${b.courseName ? ` • ${b.courseName}` : ''}`,
                        },
                      ]
                    : [],
                ),
              ]}
              triggerClassName="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Subject (optional)</label>
            <Select
              id="add-content-subject"
              value={selectedSubjectId ?? ''}
              onChange={(value) =>
                setSelectedSubjectId(value === '' ? undefined : Number(value))
              }
              options={[
                { value: '', label: 'No subject selected' },
                ...subjects.flatMap((s) =>
                  typeof s.id === 'number'
                    ? [
                        {
                          value: s.id,
                          label: s.name || 'Unnamed Subject',
                        },
                      ]
                    : [],
                ),
              ]}
              triggerClassName="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                Files ({CONTENT_UPLOAD_LABEL}) <span className="text-red-500">*</span>
                <Popover open={isUploadInfoOpen} onOpenChange={setIsUploadInfoOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="Upload format and size info"
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full text-slate-500 hover:text-slate-700"
                      onMouseEnter={() => setIsUploadInfoOpen(true)}
                      onMouseLeave={() => setIsUploadInfoOpen(false)}
                      onFocus={() => setIsUploadInfoOpen(true)}
                      onBlur={() => setIsUploadInfoOpen(false)}
                    >
                      <Info className="h-4 w-4" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-80 p-3 text-xs"
                    align="start"
                    sideOffset={8}
                    onMouseEnter={() => setIsUploadInfoOpen(true)}
                    onMouseLeave={() => setIsUploadInfoOpen(false)}
                  >
                    <p className="mb-2 font-semibold text-slate-800">Upload Rules</p>
                    <ul className="space-y-1 text-slate-600">
                      {CONTENT_UPLOAD_INFO_ITEMS.map((item) => (
                        <li key={item.label}>
                          {item.label}: {item.extensions} (Max {item.maxSizeLabel})
                        </li>
                      ))}
                    </ul>
                  </PopoverContent>
                </Popover>
              </span>
            </label>
            <div className="mt-1 space-y-3">
              {selectedFiles.length > 0 && (
                <ul className="space-y-2" aria-label="Selected files">
                  {selectedFiles.map((item, index) => (
                    <SelectedContentFileItem
                      key={item.id}
                      item={item}
                      index={index}
                      titleError={titleErrors[item.id]}
                      uploadState={uploadStates[item.id]}
                      disabled={loading}
                      onTitleChange={handleTitleChange}
                      onRemove={handleRemoveFile}
                    />
                  ))}
                </ul>
              )}
              <MultiFileUploadArea
                accept={CONTENT_UPLOAD_ACCEPT}
                acceptedLabel={CONTENT_UPLOAD_LABEL}
                selectedCount={selectedFiles.length}
                maxFiles={CONTENT_UPLOAD_MAX_FILES}
                onAdd={handleAddFiles}
                onError={setError}
                disabled={loading}
              />
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-4">
            <Button type="button" variant="outline" onClick={handleClose} disabled={loading}>Cancel</Button>
            <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white" disabled={loading}>
              {getSubmitLabel()}
            </Button>
          </div>
        </form>
      </div>
    </div>
    <DeleteConfirmModal
      isOpen={isDiscardConfirmationOpen}
      onClose={() => setIsDiscardConfirmationOpen(false)}
      onConfirm={async () => {
        reset();
        setIsDiscardConfirmationOpen(false);
        onClose();
      }}
      title={CONTENT_UPLOAD_MESSAGES.discardTitle}
      message={CONTENT_UPLOAD_MESSAGES.discardMessage}
      confirmLabel={CONTENT_UPLOAD_MESSAGES.discardConfirm}
    />
    </>
  );
}
