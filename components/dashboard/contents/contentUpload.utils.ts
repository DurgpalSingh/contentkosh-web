import { Content, ContentsService } from '@/lib/api';
import {
  CONTENT_TITLE_RULES,
  CONTENT_UPLOAD_ERROR_CODES,
  CONTENT_UPLOAD_MESSAGES,
} from '@/lib/content-upload.config';
import { validateEntityName } from '@/lib/validation';
import {
  FILE_UPLOAD_STATUS,
  UPLOAD_OUTCOME,
  type ContentUploadFormValues,
  type FileUploadStates,
  type SelectedContentFile,
  type UploadOutcome,
  type UploadRunSummary,
} from '@/types/contentUpload';

export const getFileKey = (file: File): string => `${file.name}-${file.size}-${file.lastModified}`;

export const getTitleError = (title: string): string | null =>
  title.trim().length < CONTENT_TITLE_RULES.minLength
    ? CONTENT_UPLOAD_MESSAGES.titleTooShort
    : validateEntityName(title, CONTENT_UPLOAD_MESSAGES.titleLabel, CONTENT_TITLE_RULES.maxLength);

/** Title errors keyed by file id; empty when every title is valid. */
export const collectTitleErrors = (files: SelectedContentFile[]): Record<string, string> =>
  Object.fromEntries(
    files.flatMap((item) => {
      const titleError = getTitleError(item.title);
      return titleError ? [[item.id, titleError]] : [];
    }),
  );

export const withoutKey = <T>(record: Record<string, T>, key: string): Record<string, T> => {
  return Object.fromEntries(Object.entries(record).filter(([entryKey]) => entryKey !== key));
};

export const isUploaded = (states: FileUploadStates, id: string): boolean =>
  states[id]?.status === FILE_UPLOAD_STATUS.UPLOADED;

/** Network failures never reach the server, so axios gives an error without a response. */
export const isNetworkError = (err: unknown): boolean => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (typeof err !== 'object' || err === null) return false;
  const { isAxiosError, response, code, message } = err as Record<string, unknown>;
  const neverReachedServer = isAxiosError === true && !response;
  const hasNetworkCode = (CONTENT_UPLOAD_ERROR_CODES as readonly unknown[]).includes(code);
  return neverReachedServer || hasNetworkCode || message === 'Network Error';
};

export const getUploadErrorMessage = (err: unknown): string => {
  const { body, message } = (typeof err === 'object' && err !== null ? err : {}) as {
    body?: { message?: unknown };
    message?: unknown;
  };
  const text = body?.message ?? message ?? CONTENT_UPLOAD_MESSAGES.fallbackError;
  return String(text);
};

const buildUploadForm = (item: SelectedContentFile, values: ContentUploadFormValues): FormData => {
  const form = new FormData();
  form.append('files', item.file);
  form.append('titles', JSON.stringify([item.title.trim()]));
  form.append('status', values.status);
  if (values.subjectId !== undefined) form.append('subjectId', String(values.subjectId));
  return form;
};

/** Sends one file and reports what happened; the only place that catches upload errors. */
export async function uploadOneFile(
  item: SelectedContentFile,
  values: ContentUploadFormValues,
): Promise<UploadOutcome> {
  try {
    await ContentsService.postApiBatchesContentsBulk({
      batchId: values.batchId,
      formData: buildUploadForm(item, values),
    });
    return { kind: UPLOAD_OUTCOME.UPLOADED };
  } catch (err: unknown) {
    console.error('Content upload failed:', err);
    return isNetworkError(err)
      ? { kind: UPLOAD_OUTCOME.CONNECTION_LOST }
      : { kind: UPLOAD_OUTCOME.REJECTED, message: getUploadErrorMessage(err) };
  }
}

/**
 * Uploads files one at a time so a dropped connection loses at most the file in flight.
 * Stops at the first lost connection; files the server rejects are recorded and skipped.
 */
export async function uploadFilesSequentially(
  files: SelectedContentFile[],
  values: ContentUploadFormValues,
  onFileDone: (id: string, state: FileUploadStates[string]) => void,
): Promise<UploadRunSummary> {
  const summary: UploadRunSummary = { uploadedCount: 0, rejectedCount: 0, connectionLost: false };

  for (const item of files) {
    const outcome: UploadOutcome = navigator.onLine
      ? await uploadOneFile(item, values)
      : { kind: UPLOAD_OUTCOME.CONNECTION_LOST };

    if (outcome.kind === UPLOAD_OUTCOME.CONNECTION_LOST) {
      summary.connectionLost = true;
      onFileDone(item.id, { status: FILE_UPLOAD_STATUS.FAILED, message: CONTENT_UPLOAD_MESSAGES.uploadInterrupted });
      break;
    }
    if (outcome.kind === UPLOAD_OUTCOME.REJECTED) {
      summary.rejectedCount += 1;
      onFileDone(item.id, { status: FILE_UPLOAD_STATUS.FAILED, message: outcome.message });
      continue;
    }
    summary.uploadedCount += 1;
    onFileDone(item.id, { status: FILE_UPLOAD_STATUS.UPLOADED });
  }
  return summary;
}

export const DEFAULT_CONTENT_STATUS = Content.status.ACTIVE;

/** Message to show when a run did not finish cleanly, or null when every file is uploaded. */
export const getRunFailureMessage = (summary: UploadRunSummary): string | null => {
  if (summary.connectionLost) return CONTENT_UPLOAD_MESSAGES.connectionLost;
  return summary.rejectedCount > 0 ? CONTENT_UPLOAD_MESSAGES.rejectedFiles(summary.rejectedCount) : null;
};
