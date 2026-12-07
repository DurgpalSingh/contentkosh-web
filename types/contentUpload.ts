import type { Content } from '@/lib/api';

export interface SelectedContentFile {
  id: string;
  file: File;
  title: string;
}

export const FILE_UPLOAD_STATUS = {
  UPLOADED: 'uploaded',
  FAILED: 'failed',
} as const;

export type FileUploadState =
  | { status: typeof FILE_UPLOAD_STATUS.UPLOADED }
  | { status: typeof FILE_UPLOAD_STATUS.FAILED; message: string };

export type FileUploadStates = Record<string, FileUploadState>;

export const UPLOAD_OUTCOME = {
  UPLOADED: 'uploaded',
  CONNECTION_LOST: 'connection-lost',
  REJECTED: 'rejected',
} as const;

export type UploadOutcome =
  | { kind: typeof UPLOAD_OUTCOME.UPLOADED }
  | { kind: typeof UPLOAD_OUTCOME.CONNECTION_LOST }
  | { kind: typeof UPLOAD_OUTCOME.REJECTED; message: string };

/** What a whole upload run produced; the modal turns this into one message. */
export interface UploadRunSummary {
  uploadedCount: number;
  rejectedCount: number;
  connectionLost: boolean;
}

export interface ContentUploadBatchOption {
  id?: number;
  displayName?: string;
  codeName?: string;
  courseName?: string;
}

export interface ContentUploadFormValues {
  batchId: number;
  status: Content.status;
  subjectId?: number;
}
