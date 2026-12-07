'use client';

import { Edit, Trash2, Eye, FileText, FileImage, Calendar, HardDrive, User, BookOpen, Loader2, CheckCircle2, AlertCircle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { OverviewCard, OverviewCardMenuItem } from '@/components/common/OverviewCard';
import { Content } from '@/lib/api';
import { formatContentBytes, getContentTypeMeta } from './contentDisplay';

interface ContentGridCardProps {
  content: Content;
  onView: (content: Content) => void;
  onEdit?: (content: Content) => void;
  onDelete?: (content: Content) => void;
  onRetryAgentUpload?: (content: Content) => void;
}

export function ContentGridCard({ content, onView, onEdit, onDelete, onRetryAgentUpload }: ContentGridCardProps) {
  const menuItems: OverviewCardMenuItem[] = [];
  if (onEdit) {
    menuItems.push({ label: 'Edit', icon: Edit, onClick: () => onEdit(content) });
  }
  if (onDelete) {
    menuItems.push({ label: 'Delete', icon: Trash2, onClick: () => onDelete(content), variant: 'danger' });
  }

  const uploadedAt = content.createdAt ? new Date(content.createdAt).toLocaleString() : 'Unknown date';

  const typeMeta = getContentTypeMeta(content);


  const statusBadge = content.status ? (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${
        content.status === 'ACTIVE'
          ? 'bg-green-50 text-green-700 border-green-200'
          : 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      {content.status === 'ACTIVE' ? 'Active' : 'Inactive'}
    </span>
  ) : null;

  const agentUploadStatus = content.agentUploadStatus || 'NOT_APPLICABLE';
  const agentStatusBadge = (
    <span
      title={content.agentUploadError || undefined}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
        agentUploadStatus === 'SUCCEEDED'
          ? 'border-green-200 bg-green-50 text-green-700'
          : agentUploadStatus === 'FAILED'
            ? 'border-red-200 bg-red-50 text-red-700'
            : agentUploadStatus === 'NOT_APPLICABLE'
              ? 'border-slate-200 bg-slate-50 text-slate-600'
              : 'border-blue-200 bg-blue-50 text-blue-700'
      }`}
    >
      {agentUploadStatus === 'SUCCEEDED' ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
      {agentUploadStatus === 'FAILED' ? <AlertCircle className="h-3.5 w-3.5" /> : null}
      {agentUploadStatus === 'PENDING' || agentUploadStatus === 'PROCESSING' ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : null}
      {agentUploadStatus === 'SUCCEEDED'
        ? 'AI Agent ready'
        : agentUploadStatus === 'FAILED'
          ? 'AI Agent failed'
          : agentUploadStatus === 'NOT_APPLICABLE'
            ? 'AI Agent not required'
            : 'AI Agent processing'}
    </span>
  );

  return (
    <OverviewCard
      icon={
        <div className={`h-12 w-12 rounded-lg border border-slate-200 flex items-center justify-center ${typeMeta.icon}`}>
          <typeMeta.Icon className="h-6 w-6" />
        </div>
      }
      title={content.title || 'Untitled'}
      badges={[statusBadge, agentStatusBadge].filter(Boolean)}
      menuItems={menuItems}
      footer={
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1 border-blue-200 text-blue-700 hover:border-blue-400 hover:bg-blue-50"
            onClick={() => onView(content)}
          >
            <Eye className="h-4 w-4 mr-2" />
            View File
          </Button>
          {onRetryAgentUpload && agentUploadStatus === 'FAILED' ? (
            <Button
              variant="outline"
              className="border-red-200 text-red-700 hover:border-red-400 hover:bg-red-50"
              onClick={() => onRetryAgentUpload(content)}
              title={content.agentUploadError || 'Retry uploading this PDF to the AI Agent'}
            >
              <RotateCw className="h-4 w-4 mr-2" />
              Retry
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <div className="flex min-w-0 items-center">
          <HardDrive className="h-4 w-4 mr-2 shrink-0 text-slate-400" />
          <span className="truncate">{formatContentBytes(content.fileSize)}</span>
        </div>
        <div className="flex min-w-0 items-center">
          <User className="h-4 w-4 mr-2 shrink-0 text-slate-400" />
          <span className="truncate" title={content.uploader?.name || 'Unknown User'}>
            Upload By: {content.uploader?.name || 'Unknown User'}
          </span>
        </div>
        <div className="flex min-w-0 items-center">
          <BookOpen className="h-4 w-4 mr-2 shrink-0 text-slate-400" />
          <span className="truncate" title={content.subject?.name || 'Unassigned'}>
            Subject: {content.subject?.name || 'Unassigned'}
          </span>
        </div>
        <div className="flex min-w-0 items-center">
          <Calendar className="h-4 w-4 mr-2 shrink-0 text-slate-400" />
          <span className="truncate" title={uploadedAt}>{uploadedAt}</span>
        </div>
      </div>
    </OverviewCard>
  );
}
