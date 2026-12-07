export const CONTENT_UPLOAD_FORMATS = [
  {
    key: 'pdf',
    label: 'PDF',
    mimeTypes: ['application/pdf'],
    extensions: ['.pdf'],
    maxSizeMb: 10,
  },
  {
    key: 'image',
    label: 'Image',
    mimeTypes: ['image/*'],
    extensions: ['.jpg', '.jpeg', '.png'],
    maxSizeMb: 5,
  },
  {
    key: 'doc',
    label: 'DOC/DOCX',
    mimeTypes: [
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    extensions: ['.doc', '.docx'],
    maxSizeMb: 10,
  },
  {
    key: 'excel',
    label: 'Excel',
    mimeTypes: [
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    extensions: ['.xls', '.xlsx', '.xlc'],
    maxSizeMb: 10,
  },
] as const;

export type ContentUploadFormat = (typeof CONTENT_UPLOAD_FORMATS)[number];

const getFileExtension = (fileName: string): string => {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? `.${parts.pop()}` : '';
};

export function getContentUploadFormatForFile(file: File): ContentUploadFormat | undefined {
  const extension = getFileExtension(file.name);

  return CONTENT_UPLOAD_FORMATS.find((format) => {
    const extensionMatches = (format.extensions as readonly string[]).includes(extension);
    const mimeMatches = format.mimeTypes.some((mimeType) => {
      if (mimeType.endsWith('/*')) {
        return file.type.startsWith(mimeType.slice(0, -2));
      }
      return file.type === mimeType;
    });

    return extensionMatches || mimeMatches;
  });
}

export function getContentUploadSizeError(file: File): string | null {
  const format = getContentUploadFormatForFile(file);
  if (!format) return null;

  const maxSizeBytes = format.maxSizeMb * 1024 * 1024;
  if (file.size <= maxSizeBytes) return null;

  return `${format.label} files must be ${format.maxSizeMb} MB or less`;
}

export const PROFILE_IMAGE_UPLOAD_CONFIG = {
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
  extensions: ['.jpg', '.jpeg', '.png', '.webp'] as const,
  maxSizeMb: 5,
} as const;

export const PROFILE_IMAGE_UPLOAD_MAX_SIZE_BYTES =
  PROFILE_IMAGE_UPLOAD_CONFIG.maxSizeMb * 1024 * 1024;

export const PROFILE_IMAGE_UPLOAD_ACCEPT = [
  ...PROFILE_IMAGE_UPLOAD_CONFIG.extensions,
].join(',');

const acceptTokens = CONTENT_UPLOAD_FORMATS.flatMap((format) => [
  ...format.mimeTypes,
  ...format.extensions,
]);

export const CONTENT_UPLOAD_ACCEPT = acceptTokens.join(',');

export const CONTENT_UPLOAD_ALLOWED_EXTENSIONS: string[] = CONTENT_UPLOAD_FORMATS.flatMap(
  (format) => format.extensions
);

export const CONTENT_UPLOAD_LABEL = 'PDF, Image, DOC, or Excel';

export const CONTENT_UPLOAD_ERROR_MESSAGE = `Please upload a ${CONTENT_UPLOAD_LABEL} file`;

export const CONTENT_UPLOAD_INFO_ITEMS = CONTENT_UPLOAD_FORMATS.map((format) => ({
  label: format.label,
  extensions: format.extensions.join(', '),
  maxSizeLabel: `${format.maxSizeMb} MB`,
}));

// Must match CONTENT_BULK_UPLOAD_MAX_FILES on the backend
export const CONTENT_UPLOAD_MAX_FILES = 10;

/**
 * Builds a default content title from a file name: drops the extension and
 * replaces characters the title validator rejects (e.g. dots, commas) with spaces.
 */
export function getContentTitleFromFileName(fileName: string): string {
  const baseName = fileName.replace(/\.[^.]+$/, '');
  return baseName
    .replace(/[^a-zA-Z0-9\s_\-()[\]&|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .trim();
}

export const CONTENT_TITLE_RULES = {
  minLength: 3,
  maxLength: 100,
} as const;

export const CONTENT_UPLOAD_MESSAGES = {
  batchRequired: 'Please select a batch',
  filesRequired: 'Please select at least one file',
  fixTitles: 'Please fix the highlighted file titles',
  titleTooShort: `Title must be at least ${CONTENT_TITLE_RULES.minLength} characters long`,
  titleLabel: 'Content title',
  fallbackError: 'Failed to upload content',
  uploadInterrupted: 'Upload interrupted',
  connectionLost:
    'Internet connection lost while uploading. Files already uploaded are saved and will not be uploaded again. Reconnect and press "Resume upload" to continue.',
  connectionRestored: 'Connection restored. Press "Resume upload" to continue where it stopped.',
  discardTitle: 'Discard changes?',
  discardMessage: 'Your selected files and entered details will be lost.',
  discardConfirm: 'Discard changes',
  rejectedFiles: (count: number) =>
    `${count} file(s) could not be uploaded. Fix or remove them, then press "Retry failed" to upload only those.`,
  uploadedSuccess: (count: number) =>
    count === 1 ? 'Content uploaded successfully' : `${count} contents uploaded successfully`,
} as const;

export const CONTENT_UPLOAD_ERROR_CODES = ['ERR_NETWORK', 'ECONNABORTED'] as const;
