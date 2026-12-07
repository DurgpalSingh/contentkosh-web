'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';

import { useAuthStore } from '@/store/useAuthStore';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Plus, Search, Layers3, LayoutGrid, List } from 'lucide-react';
import { AddContentModal } from '@/components/modals/AddContentModal';
import { EditContentModal } from '@/components/modals/EditContentModal';
import { DeleteConfirmModal } from '@/components/modals/DeleteConfirmModal';
import { ContentsService, BatchesService, SubjectsService, Content, Batch, Subject } from '@/lib/api';
import { ContentGridCard } from '@/components/dashboard/contents/ContentGridCard';
import { ContentListView } from '@/components/dashboard/contents/ContentListView';
import { ContentFileViewerModal } from '@/components/dashboard/contents/ContentFileViewerModal';
import { ContentsFilterModal } from '@/components/dashboard/contents/ContentsFilterModal';
import { USER_ROLES } from '@/lib/constants';
import { EmptyState } from '@/components/common/EmptyState';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { createIndexedTextFilter } from '@/lib/indexedFiltering';
import { buildSubjectsByCourseIndex } from '@/lib/subjectsByCourseIndex';

type ContentViewMode = 'grid' | 'list';
const CONTENT_VIEW_MODE_STORAGE_KEY = 'contents:viewMode:v2';

export default function ContentsPage() {
  const { user, business, isAuthenticated, isLoading, isInitialized } = useAuthStore();

  const [batches, setBatches] = useState<Batch[]>([]);

  const [selectedBatchId, setSelectedBatchId] = useState<number | undefined>(undefined);

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | undefined>(undefined);

  const [contents, setContents] = useState<Content[]>([]);
  const contentsByBatchIdRef = useRef<Map<number, Content[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const agentStatusesRef = useRef<Map<number, string>>(new Map());

  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ContentViewMode>('list');

  // Restore the last used view after mount (localStorage isn't available during SSR)
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(CONTENT_VIEW_MODE_STORAGE_KEY);
      if (stored === 'grid' || stored === 'list') setViewMode(stored);
    } catch {
      // Storage may be blocked; keep the default view
    }
  }, []);

  const handleViewModeChange = useCallback((mode: ContentViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(CONTENT_VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Storage may be blocked; the choice just won't persist
    }
  }, []);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [selectedContent, setSelectedContent] = useState<Content | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [viewerContent, setViewerContent] = useState<Content | null>(null);

  const isAdmin = user?.role === USER_ROLES.ADMIN;
  const isStudent = user?.role === USER_ROLES.STUDENT;

  const getCreatedAtTime = useCallback((date?: string) => {
    return date ? new Date(date).getTime() : 0;
  }, []);

  const { subjectsByCourseId, subjectIdsByCourseId } = useMemo(
    () => buildSubjectsByCourseIndex(subjects),
    [subjects],
  );

  const indexedContentFilter = useMemo(() => {
    return createIndexedTextFilter(contents, {
      getId: (c) => (typeof c.id === 'number' ? c.id : null),
      getSearchText: (c) => c.title,
      getCreatedAt: (c) => c.createdAt,
      getFacetValues: (c, id) =>
        typeof c.subjectId === 'number' ? [[id, 'subjectId', c.subjectId]] : [],
      ngramLength: 3,
    });
  }, [contents]);

  const filteredContents = useMemo(() => {
    return indexedContentFilter.filter({
      query: searchQuery,
      selectedFacets: { subjectId: selectedSubjectId },
    });
  }, [indexedContentFilter, searchQuery, selectedSubjectId]);

  const sortByCreatedAtDesc = useCallback(<T extends { createdAt?: string }>(items: T[]) => {
    return [...items].sort((a, b) => getCreatedAtTime(b.createdAt) - getCreatedAtTime(a.createdAt));
  }, [getCreatedAtTime]);

  const fetchAndCacheContents = useCallback(async (batchId: number) => {
    setLoading(true);
    setError(null);
    try {
      const contentsResponse = await ContentsService.getApiBatchesContents({ batchId, status: Content.status.ACTIVE });
      const fetched = (contentsResponse.data ?? []) as Content[];
      fetched.sort((a, b) =>
        (b.createdAt ? new Date(b.createdAt).getTime() : 0) - (a.createdAt ? new Date(a.createdAt).getTime() : 0)
      );
      setContents(fetched);
      contentsByBatchIdRef.current.set(batchId, fetched);
    } catch (err) {
      console.error('Failed to load contents:', err);
      setError('Failed to load contents');
      setContents([]);
      contentsByBatchIdRef.current.set(batchId, []);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadContentsForBatch = useCallback(
    async (batchId: number) => {
      const cached = contentsByBatchIdRef.current.get(batchId);
      if (cached) {
        setError(null);
        setContents(cached);
        return;
      }

      await fetchAndCacheContents(batchId);
    },
    [fetchAndCacheContents]
  );

  const fetchSubjects = useCallback(async () => {
    if (!user?.id) return;
    const subjects = await SubjectsService.getApiSubjectsUser();
    setSubjects((subjects.data ?? []) as Subject[]);
  }, [user?.id]);

  const loadPageData = useCallback(async () => {
    if (!business?.id) return;
    setLoading(true);
    setError(null);
    try {
      const batchesRes = await BatchesService.getApiBatchesAll();
      setBatches(sortByCreatedAtDesc((batchesRes.data ?? []) as Batch[]));

      await fetchSubjects();
    } catch (err) {
      console.error('Failed to load data:', err);
      setError('Failed to load contents data');
    } finally {
      setLoading(false);
    }
  }, [business?.id, sortByCreatedAtDesc, fetchSubjects]);

  useEffect(() => {
    if (!isAuthenticated || !business?.id) return;
    loadPageData();
  }, [isAuthenticated, business?.id, loadPageData]);

  // subjects are loaded as part of loadPageData()

  useEffect(() => {
    if (!selectedBatchId && batches.length > 0) {
      const defaultBatch = batches[0];
      setSelectedBatchId(defaultBatch.id);
      return;
    }

    if (selectedBatchId) {
      loadContentsForBatch(selectedBatchId);
    } else {
      setContents([]);
    }
  }, [selectedBatchId, batches, loadContentsForBatch]);

  useEffect(() => {
    if (!selectedBatchId || !contents.some((content) =>
      content.agentUploadStatus === 'PENDING' || content.agentUploadStatus === 'PROCESSING'
    )) return;

    const pollAgentStatuses = async () => {
      try {
        const response = await ContentsService.getApiBatchesContents({
          batchId: selectedBatchId,
          status: Content.status.ACTIVE,
        });
        const fetched = (response.data ?? []) as Content[];
        fetched.forEach((content) => {
          if (!content.id || !content.agentUploadStatus) return;
          const previousStatus = agentStatusesRef.current.get(content.id);
          if (previousStatus && previousStatus !== 'SUCCEEDED' && content.agentUploadStatus === 'SUCCEEDED') {
            toast.success(`"${content.title}" is ready in CK Agent.`);
          }
          if (previousStatus && previousStatus !== 'FAILED' && content.agentUploadStatus === 'FAILED') {
            toast.error(content.agentUploadError || `"${content.title}" could not be uploaded to CK Agent.`);
          }
          agentStatusesRef.current.set(content.id, content.agentUploadStatus);
        });
        setContents(fetched);
        contentsByBatchIdRef.current.set(selectedBatchId, fetched);
      } catch (pollError) {
        console.error('Failed to poll CK Agent upload status:', pollError);
      }
    };

    const intervalId = window.setInterval(() => void pollAgentStatuses(), 4000);
    return () => window.clearInterval(intervalId);
  }, [contents, selectedBatchId]);

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId),
    [batches, selectedBatchId]
  );

  const selectedCourseId = selectedBatch?.courseId;

  const subjectIdsForSelectedCourse = useMemo(() => {
    if (typeof selectedCourseId !== 'number') return undefined;
    return subjectIdsByCourseId.get(selectedCourseId);
  }, [selectedCourseId, subjectIdsByCourseId]);

  useEffect(() => {
    if (selectedSubjectId === undefined) return;
    if (typeof selectedCourseId !== 'number') {
      setSelectedSubjectId(undefined);
      return;
    }

    if (!subjectIdsForSelectedCourse?.has(selectedSubjectId)) {
      setSelectedSubjectId(undefined);
    }
  }, [selectedCourseId, selectedSubjectId, subjectIdsForSelectedCourse]);

  const subjectsForSelectedBatch = useMemo(() => {
    if (typeof selectedCourseId !== 'number') return [];
    return subjectsByCourseId.get(selectedCourseId) ?? [];
  }, [selectedCourseId, subjectsByCourseId]);

  const initialSubjectIdForModals = useMemo(() => {
    if (selectedSubjectId !== undefined && subjectIdsForSelectedCourse?.has(selectedSubjectId)) {
      return selectedSubjectId;
    }
    return subjectsForSelectedBatch[0]?.id;
  }, [selectedSubjectId, subjectIdsForSelectedCourse, subjectsForSelectedBatch]);

  const handleAdd = useCallback(() => {
    setIsAddOpen(true);
  }, []);

  const handleView = useCallback((c: Content) => {
    setViewerContent(c);
  }, []);

  const handleEdit = useCallback((c: Content) => {
    if (isStudent) return;
    setSelectedContent(c);
    setIsEditOpen(true);
  }, [isStudent]);

  const handleDelete = useCallback((c: Content) => {
    if (isStudent) return;
    setSelectedContent(c);
    setIsDeleteOpen(true);
  }, [isStudent]);

  const handleRetryAgentUpload = useCallback(async (c: Content) => {
    if (isStudent || !c.id) return;
    try {
      const response = await ContentsService.postApiContentsRetryAgentUpload({ contentId: c.id });
      const updatedContent = response.data ?? { ...c, agentUploadStatus: Content.agentUploadStatus.PENDING, agentUploadError: undefined };
      agentStatusesRef.current.set(c.id, updatedContent.agentUploadStatus ?? 'PENDING');
      setContents((current) => {
        const updated = current.map((item) => (item.id === c.id ? updatedContent : item));
        if (selectedBatchId) contentsByBatchIdRef.current.set(selectedBatchId, updated);
        return updated;
      });
      toast.success(`Retrying AI Agent upload for "${c.title}"`);
    } catch (retryError) {
      console.error('Failed to retry AI Agent upload:', retryError);
      toast.error(retryError instanceof Error ? retryError.message : 'Failed to retry AI Agent upload');
    }
  }, [isStudent, selectedBatchId]);

  const confirmDelete = useCallback(async () => {
    if (!selectedContent?.id) throw new Error('No content selected for deletion');
    await ContentsService.deleteApiContents({ contentId: selectedContent.id });
    if (selectedBatchId) {
      const updated = (contentsByBatchIdRef.current.get(selectedBatchId) ?? contents)
        .filter((content) => content.id !== selectedContent.id);
      contentsByBatchIdRef.current.set(selectedBatchId, updated);
      setContents(updated);
    }
    toast.success('Content deleted successfully');
  }, [contents, selectedContent, selectedBatchId]);

  if (isLoading || !isInitialized || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <>
      <div
        className={`space-y-5 sm:space-y-6 ${
          viewMode === 'list' && filteredContents.length > 0 && !error
            ? 'flex h-[calc(100dvh-8rem)] min-h-0 flex-col overflow-hidden'
            : ''
        }`}
      >
        <div className="rounded-2xl bg-gradient-to-br from-slate-50 via-white to-blue-50 border border-slate-200 p-4 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-blue-700 bg-blue-100/70 px-2 py-1 rounded-full">
                <Layers3 className="h-3.5 w-3.5" />
                Content Library
              </div>
              <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">Contents</h1>
              <p className="text-slate-600 mt-1">Manage uploaded content for your batches</p>
            </div>
            {!isStudent && (
              <Button
                onClick={handleAdd}
                className={`w-full bg-blue-600 hover:bg-blue-700 sm:w-auto ${!selectedBatchId ? 'opacity-60 cursor-not-allowed' : ''}`}
                disabled={!selectedBatchId}
              >
                <Plus className="h-5 w-5 mr-2" />
                Add Content
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
          <div className="relative flex-1 w-full sm:w-auto">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-gray-400" />
            </div>
            <Input
              className="block h-11 w-full rounded-lg border border-gray-300 pl-10 pr-10"
              placeholder="Search by title..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex w-full items-center gap-3 xl:w-auto xl:justify-end">
            <div
              role="group"
              aria-label="View mode"
              className="inline-flex h-11 shrink-0 items-center rounded-lg border border-gray-300 bg-white p-1"
            >
              {([
                { mode: 'grid', label: 'Grid view', Icon: LayoutGrid },
                { mode: 'list', label: 'List view', Icon: List },
              ] as const).map(({ mode, label, Icon }) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleViewModeChange(mode)}
                  aria-pressed={viewMode === mode}
                  aria-label={label}
                  title={label}
                  className={`flex h-full items-center justify-center rounded-md px-2.5 transition-colors ${
                    viewMode === mode
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              ))}
            </div>
            <ContentsFilterModal
              batches={batches}
              selectedBatchId={selectedBatchId}
              onBatchChange={setSelectedBatchId}
              subjectsForCourse={subjectsForSelectedBatch}
              selectedSubjectId={selectedSubjectId}
              onSubjectChange={setSelectedSubjectId}
            />
          </div>
        </div>

        {error ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-red-700 text-center">{error}</div>
        ) : filteredContents.length === 0 ? (
          searchQuery ? (
            <div className="text-center py-12">
              <h3 className="text-lg font-medium text-gray-900">No contents found</h3>
              <p className="text-gray-600 mt-2">No contents match your search query.</p>
            </div>
          ) : (
            <EmptyState
              title={isAdmin ? 'No contents found' : 'No Content Assigned Yet.'}
              description={
                isAdmin
                  ? (selectedBatchId
                    ? 'Add content to this batch to get started.'
                    : 'Select a batch to view contents.')
                  : 'You are not assigned to any batch. Please contact the administrator.'
              }
              action={
                isAdmin ? (
                  <Button onClick={handleAdd} className='bg-blue-600 hover:bg-blue-500'>
                    <Plus className="h-4 w-4 mr-2" />
                    Create content
                  </Button>
                ) : undefined
              }
            />
          )
        ) : viewMode === 'list' ? (
          <ContentListView
            className="min-h-0 flex-1"
            contents={filteredContents}
            onView={handleView}
            onEdit={!isStudent ? handleEdit : undefined}
            onDelete={!isStudent ? handleDelete : undefined}
            onRetryAgentUpload={!isStudent ? handleRetryAgentUpload : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredContents.map(c => (
              <ContentGridCard
                key={c.id}
                content={c}
                onView={handleView}
                onEdit={!isStudent ? handleEdit : undefined}
                onDelete={!isStudent ? handleDelete : undefined}
                onRetryAgentUpload={!isStudent ? handleRetryAgentUpload : undefined}
              />
            ))}
          </div>
        )}
      </div>

      {!isStudent && isAddOpen && (
        <AddContentModal
          isOpen={isAddOpen}
          onClose={() => setIsAddOpen(false)}
          selectedBatchId={selectedBatchId}
          onBatchChange={setSelectedBatchId}
          batches={batches}
          subjects={subjectsForSelectedBatch}
          initialSubjectId={initialSubjectIdForModals}
          onCreated={() => selectedBatchId && fetchAndCacheContents(selectedBatchId)}
        />
      )}

      {!isStudent && isEditOpen && selectedContent && (
        <EditContentModal
          isOpen={isEditOpen}
          onClose={() => { setIsEditOpen(false); setSelectedContent(null); }}
          content={selectedContent}
          subjects={subjectsForSelectedBatch}
          onUpdated={() => selectedBatchId && fetchAndCacheContents(selectedBatchId)}
        />
      )}

      {!isStudent && isDeleteOpen && (
        <DeleteConfirmModal
          isOpen={isDeleteOpen}
          onClose={() => setIsDeleteOpen(false)}
          onConfirm={confirmDelete}
          title="Delete Content"
          message="Are you sure you want to delete this content? This action cannot be undone."
          itemName={selectedContent?.title ?? 'this content'}
        />
      )}

      <ContentFileViewerModal
        isOpen={Boolean(viewerContent)}
        content={viewerContent}
        onClose={() => setViewerContent(null)}
      />
    </>
  );
}
