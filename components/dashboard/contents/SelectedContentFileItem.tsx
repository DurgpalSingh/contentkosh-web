import { CheckCircle2, FileText, Image as ImageIcon, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { CONTENT_TITLE_RULES, CONTENT_UPLOAD_MESSAGES } from '@/lib/content-upload.config';
import { FILE_UPLOAD_STATUS, type FileUploadState, type SelectedContentFile } from '@/types/contentUpload';
import { formatFileSize } from './FileUploadArea';

interface SelectedContentFileItemProps {
  item: SelectedContentFile;
  index: number;
  titleError?: string;
  uploadState?: FileUploadState;
  disabled: boolean;
  onTitleChange: (id: string, title: string) => void;
  onRemove: (id: string) => void;
}

const getBorderClass = (isUploaded: boolean, hasProblem: boolean): string => {
  if (isUploaded) return 'border-green-200 bg-green-50/60';
  return hasProblem ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50';
};

export function SelectedContentFileItem({
  item,
  index,
  titleError,
  uploadState,
  disabled,
  onTitleChange,
  onRemove,
}: SelectedContentFileItemProps) {
  const FileIcon = item.file.type.startsWith('image/') ? ImageIcon : FileText;
  const isUploaded = uploadState?.status === FILE_UPLOAD_STATUS.UPLOADED;
  const failureMessage = uploadState?.status === FILE_UPLOAD_STATUS.FAILED ? uploadState.message : undefined;
  const hintText = failureMessage
    ? `Not uploaded: ${failureMessage}`
    : titleError ?? `${item.title.length}/${CONTENT_TITLE_RULES.maxLength} characters`;
  const hintClass = failureMessage || titleError ? 'text-red-600' : 'text-gray-500';

  return (
    <li className={`rounded-lg border p-3 ${getBorderClass(isUploaded, Boolean(titleError || failureMessage))}`}>
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <FileIcon className="h-4 w-4 shrink-0 text-slate-400" />
        <span className="truncate" title={item.file.name}>{item.file.name}</span>
        <span className="shrink-0">· {formatFileSize(item.file.size)}</span>
        {isUploaded && (
          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-green-700">
            <CheckCircle2 className="h-3.5 w-3.5" /> Uploaded
          </span>
        )}
        <button
          type="button"
          onClick={() => onRemove(item.id)}
          className="ml-auto shrink-0 rounded-full p-1 hover:bg-red-100 transition-colors disabled:opacity-50"
          aria-label={`Remove ${item.file.name}`}
          disabled={disabled}
        >
          <X className="h-4 w-4 text-red-600" />
        </button>
      </div>
      <label htmlFor={`content-title-${index}`} className="sr-only">
        Title for {item.file.name}
      </label>
      <Input
        id={`content-title-${index}`}
        value={item.title}
        onChange={(e) => onTitleChange(item.id, e.target.value)}
        placeholder={CONTENT_UPLOAD_MESSAGES.titleLabel}
        aria-invalid={Boolean(titleError)}
        className={`mt-2 w-full border rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors ${titleError ? 'border-red-400' : 'border-gray-300'}`}
        maxLength={CONTENT_TITLE_RULES.maxLength}
        disabled={disabled || isUploaded}
      />
      <p className={`mt-1 text-xs ${hintClass}`}>{hintText}</p>
    </li>
  );
}
