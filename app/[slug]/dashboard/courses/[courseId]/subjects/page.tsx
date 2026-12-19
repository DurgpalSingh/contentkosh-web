'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { AddSubjectModal } from '@/components/modals/AddSubjectModal';
import { EditSubjectModal } from '@/components/modals/EditSubjectModal';
import { DeleteConfirmModal } from '@/components/modals/DeleteConfirmModal';
import { CoursesService, SubjectsService, Subject, Course } from '@/lib/api';
import { Plus, ArrowLeft } from 'lucide-react';
import { SubjectGridCard } from '@/components/dashboard/courses/subjects/SubjectGridCard';
import { USER_ROLES } from '@/lib/constants';
import { EmptyState } from '@/components/common/EmptyState';
import { toast } from 'sonner';
import { useDashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';

export default function CourseSubjectsPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuthStore();
  const isAdmin = user?.role === USER_ROLES.ADMIN;

  const courseId = Number(params?.courseId);
  const examId = Number(searchParams.get('examId')) || undefined;

  const [course, setCourse] = useState<Course | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);

  const fetchData = useCallback(async () => {
    if (!courseId || !examId) return;

    setLoading(true);
    try {
      const response = await CoursesService.getApiExamsCourses1(
        examId,
        courseId,
        undefined,
        'subjects'
      );

      const data = response.data as Course | undefined;
      setCourse(data || null);
      const sortedSubjects = [...(data?.subjects || [])].sort((a, b) => {
        const tA = new Date(a.createdAt || 0).getTime();
        const tB = new Date(b.createdAt || 0).getTime();
        return tB - tA;
      });
      setSubjects(sortedSubjects);
      setError(null);
    } catch (err) {
      console.error('Failed to load course subjects', err);
      setError('Failed to load subjects.');
    } finally {
      setLoading(false);
    }
  }, [examId, courseId]);

  useEffect(() => {
    if (examId && courseId) fetchData();
  }, [examId, courseId, fetchData]);

  const handleAdd = useCallback(() => setIsAddOpen(true), []);

  useDashboardPageHeader({
    title: 'Subjects',
    description: course?.name ? `Subjects in ${course.name}` : 'Manage subjects for this course',
    action: isAdmin
      ? { label: 'Add Subject', onClick: handleAdd, icon: Plus }
      : undefined,
  });

  const handleEdit = (s: Subject) => {
    setSelectedSubject(s);
    setIsEditOpen(true);
  };

  const handleDelete = (s: Subject) => {
    setSelectedSubject(s);
    setIsDeleteOpen(true);
  };

  const confirmDelete = async () => {
    if (!selectedSubject?.id || !examId || !courseId) return;

    try {
      await SubjectsService.deleteApiExamsCoursesSubjects(
        examId,
        courseId,
        selectedSubject.id
      );
      setIsDeleteOpen(false);
      setSelectedSubject(null);
      await fetchData();
      toast.success('Subject deleted successfully');
    } catch (err) {
      console.error('Failed to delete subject', err);
      toast.error('Failed to delete subject. Please try again.');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-8">
        <div>
          <Button
            variant="ghost"
            className="-ml-3 text-slate-500 hover:bg-white hover:text-slate-800"
            onClick={() => router.back()}
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
            {error}
          </div>
        )}

        {/* Content */}
        {subjects.length === 0 ? (
          <EmptyState
            title='No subjects yet'
            description={
              isAdmin
                ? 'Start by adding subjects to organize lessons and materials for this course.'
                : 'You are not assigned to any batch. Please contact the administrator.'
            }
            action={
              isAdmin ? (
                <Button
                  onClick={handleAdd}
                  className="mt-6 inline-flex items-center gap-2 rounded-lg border border-blue-600 bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 text-sm font-medium transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  Add Subject
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {subjects.map((subject) => (
              <SubjectGridCard
                key={subject.id}
                subject={subject}
                onEdit={handleEdit}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      {isAddOpen && examId && courseId && (
        <AddSubjectModal
          isOpen={isAddOpen}
          onClose={() => setIsAddOpen(false)}
          examId={examId}
          courseId={courseId}
          onSubjectCreated={fetchData}
        />
      )}

      {isEditOpen && selectedSubject && examId && courseId && (
        <EditSubjectModal
          isOpen={isEditOpen}
          onClose={() => {
            setIsEditOpen(false);
            setSelectedSubject(null);
          }}
          examId={examId}
          courseId={courseId}
          subject={selectedSubject}
          onSubjectUpdated={fetchData}
        />
      )}

      {isDeleteOpen && selectedSubject && (
        <DeleteConfirmModal
          isOpen={isDeleteOpen}
          onClose={() => {
            setIsDeleteOpen(false);
            setSelectedSubject(null);
          }}
          onConfirm={confirmDelete}
          title="Delete Subject"
          message="Are you sure you want to delete this subject? This action cannot be undone."
          itemName={selectedSubject.name}
        />
      )}
    </>
  );
}
