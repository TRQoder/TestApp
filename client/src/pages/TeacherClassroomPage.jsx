import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useClassroomSocket, useSocketEvent } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { formatISTDateTime } from '../utils/time';

export default function TeacherClassroomPage() {
  const { classroomId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [classroom, setClassroom] = useState(null);
  const [approvedStudents, setApprovedStudents] = useState([]);
  const [tests, setTests] = useState([]);
  const [activeTab, setActiveTab] = useState('tests');
  const [copied, setCopied] = useState(false);
  const [showCreateModeModal, setShowCreateModeModal] = useState(false);

  const [showEditClassroomModal, setShowEditClassroomModal] = useState(false);
  const [editClassName, setEditClassName] = useState('');
  const [editClassSubject, setEditClassSubject] = useState('');
  const [editClassError, setEditClassError] = useState('');
  const [savingClassroom, setSavingClassroom] = useState(false);

  const [showDeleteClassroomModal, setShowDeleteClassroomModal] = useState(false);
  const [deletingClassroom, setDeletingClassroom] = useState(false);

  const [deleteTestTarget, setDeleteTestTarget] = useState(null);
  const [deletingTest, setDeletingTest] = useState(false);

  const [removeStudentTarget, setRemoveStudentTarget] = useState(null);
  const [removingStudent, setRemovingStudent] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyTestId, setBusyTestId] = useState('');

  const loadClassroom = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      setError('');
      try {
        const data = await apiFetch(`/teacher/classrooms/${classroomId}`);
        setClassroom(data.classroom);
        setApprovedStudents(data.approvedStudents || []);
        setTests(data.tests || []);
      } catch (err) {
        if (!silent) {
          setError(err.message || 'Unable to load classroom');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [classroomId]
  );

  useEffect(() => {
    loadClassroom();
  }, [loadClassroom]);

  useClassroomSocket(classroomId);

  const handleClassroomRefresh = useCallback(
    (payload) => {
      if (payload?.classroomId && payload.classroomId !== classroomId) return;
      loadClassroom({ silent: true });
    },
    [classroomId, loadClassroom]
  );

  useSocketEvent('classroom:updated', (payload) => {
    if (payload?.classroom?.id === classroomId) {
      setClassroom((prev) => (prev ? { ...prev, ...payload.classroom } : payload.classroom));
    }
  });
  useSocketEvent('classroom:deleted', (payload) => {
    if (payload?.classroomId === classroomId) {
      navigate('/teacher', { replace: true });
    }
  });
  useSocketEvent('classroom:request_created', handleClassroomRefresh);
  useSocketEvent('classroom:students_changed', handleClassroomRefresh);
  useSocketEvent('test:updated', handleClassroomRefresh);
  useSocketEvent('test:published', handleClassroomRefresh);
  useSocketEvent('test:closed', handleClassroomRefresh);
  useSocketEvent('test:deleted', handleClassroomRefresh);
  useSocketEvent('test:release_updated', handleClassroomRefresh);
  useSocketEvent('attempt:finalized', handleClassroomRefresh);

  const handlePublishTest = async (testId) => {
    setActionError('');
    setBusyTestId(testId);
    try {
      await apiFetch(`/teacher/tests/${testId}/publish`, { method: 'POST' });
      await loadClassroom();
    } catch (err) {
      setActionError(err.message || 'Unable to publish test');
    } finally {
      setBusyTestId('');
    }
  };

  const handleCloseTest = async (testId) => {
    setActionError('');
    setBusyTestId(testId);
    try {
      await apiFetch(`/teacher/tests/${testId}/close`, { method: 'POST' });
      await loadClassroom();
    } catch (err) {
      setActionError(err.message || 'Unable to close test');
    } finally {
      setBusyTestId('');
    }
  };

  const handleToggleRelease = async (test) => {
    setActionError('');
    setBusyTestId(test.id);
    try {
      await apiFetch(`/teacher/tests/${test.id}/release-policy`, {
        method: 'PATCH',
        body: JSON.stringify({
          answerReleasePolicy: 'manual',
          answersReleased: !test.answersReleased,
        }),
      });
      await loadClassroom();
    } catch (err) {
      setActionError(err.message || 'Unable to update answer release status');
    } finally {
      setBusyTestId('');
    }
  };

  const handleCancelSchedule = async (testId) => {
    setActionError('');
    setBusyTestId(testId);
    try {
      await apiFetch(`/teacher/tests/${testId}/cancel-schedule`, { method: 'POST' });
      await loadClassroom();
    } catch (err) {
      setActionError(err.message || 'Unable to cancel schedule');
    } finally {
      setBusyTestId('');
    }
  };

  const handleCopyCode = async () => {
    if (!classroom?.joinCode) return;
    try {
      await navigator.clipboard.writeText(classroom.joinCode);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenEditClassroom = () => {
    if (!classroom) return;
    setEditClassName(classroom.name || '');
    setEditClassSubject(classroom.subject || '');
    setEditClassError('');
    setShowEditClassroomModal(true);
  };

  const handleSaveClassroom = async (e) => {
    e.preventDefault();
    setEditClassError('');
    setSavingClassroom(true);
    try {
      const res = await apiFetch(`/teacher/classrooms/${classroomId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editClassName,
          subject: editClassSubject,
        }),
      });
      setClassroom((prev) => (prev ? { ...prev, ...res.classroom } : res.classroom));
      setShowEditClassroomModal(false);
      showToast('Classroom updated', { type: 'success' });
    } catch (err) {
      setEditClassError(err.message || 'Unable to update classroom');
    } finally {
      setSavingClassroom(false);
    }
  };

  const handleDeleteClassroom = async () => {
    setActionError('');
    setDeletingClassroom(true);
    try {
      await apiFetch(`/teacher/classrooms/${classroomId}`, { method: 'DELETE' });
      showToast('Classroom deleted', { type: 'success' });
      navigate('/teacher', { replace: true });
    } catch (err) {
      setActionError(err.message || 'Unable to delete classroom');
      setShowDeleteClassroomModal(false);
    } finally {
      setDeletingClassroom(false);
    }
  };

  const handleDeleteTest = async () => {
    if (!deleteTestTarget) return;
    setActionError('');
    setDeletingTest(true);
    try {
      await apiFetch(`/teacher/tests/${deleteTestTarget.id}`, { method: 'DELETE' });
      setDeleteTestTarget(null);
      showToast('Test deleted', { type: 'success' });
      await loadClassroom();
    } catch (err) {
      setActionError(err.message || 'Unable to delete test');
      setDeleteTestTarget(null);
    } finally {
      setDeletingTest(false);
    }
  };

  const handleRemoveStudent = async () => {
    if (!removeStudentTarget) return;
    setActionError('');
    setRemovingStudent(true);
    try {
      await apiFetch(`/teacher/classrooms/${classroomId}/students/${removeStudentTarget.id}`, {
        method: 'DELETE',
      });
      setRemoveStudentTarget(null);
      showToast('Student removed from classroom', { type: 'success' });
      await loadClassroom();
    } catch (err) {
      setActionError(err.message || 'Unable to remove student');
      setRemoveStudentTarget(null);
    } finally {
      setRemovingStudent(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-4xl mx-auto px-page-margin h-16 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/teacher"
              aria-label="Back to teacher dashboard"
              className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                arrow_back
              </span>
            </Link>
            <div className="flex flex-col min-w-0">
              <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
                {classroom?.name || (loading ? 'Loading...' : 'Classroom')}
              </h1>
              {classroom?.subject && (
                <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {classroom.subject}
                </span>
              )}
            </div>
          </div>

          {classroom && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleOpenEditClassroom}
                aria-label="Edit classroom"
                title="Edit classroom"
                className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  edit
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteClassroomModal(true)}
                aria-label="Delete classroom"
                title="Delete classroom"
                className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container transition-colors"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  delete
                </span>
              </button>
              <Link
                to={`/teacher/classrooms/${classroomId}/requests`}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-full shrink-0 ${
                  classroom.pendingRequestCount > 0
                    ? 'bg-warning-container text-on-warning-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  person_add
                </span>
                <span className="font-label text-label-md tabular-nums">
                  {classroom.pendingRequestCount}{' '}
                  <span className="hidden sm:inline">
                    {classroom.pendingRequestCount === 1 ? 'request' : 'requests'}
                  </span>
                </span>
              </Link>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-page-margin py-6 flex flex-col gap-5">
        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
            Loading classroom details...
          </div>
        ) : error || !classroom ? (
          <div
            role="alert"
            className="bg-light-error-container text-light-on-error-container rounded-md p-4 font-body text-body-md"
          >
            {error || 'Classroom details unavailable'}
          </div>
        ) : (
          <>
            <section className="bg-light-primary-tint border border-light-outline-variant rounded-md p-4 flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-md text-light-on-primary-tint">
                  Classroom join code
                </span>
                <span className="font-mono text-mono-lg text-light-primary">
                  {classroom.joinCode}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {copied ? 'check' : 'content_copy'}
                </span>
                <span className="font-label text-label-lg">{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </section>

            <div className="w-full">
              <div
                role="tablist"
                aria-label="Classroom sections"
                className="grid grid-cols-2 p-1 rounded-md bg-light-surface-container border border-light-outline-variant gap-1"
              >
                <button
                  role="tab"
                  type="button"
                  aria-selected={activeTab === 'tests'}
                  onClick={() => setActiveTab('tests')}
                  className={
                    activeTab === 'tests'
                      ? 'min-h-[40px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant transition-colors duration-state-change ease-state-change'
                      : 'min-h-[40px] px-4 py-2 rounded text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change ease-state-change'
                  }
                >
                  <span className="font-label text-label-lg tabular-nums">
                    Tests ({tests.length})
                  </span>
                </button>
                <button
                  role="tab"
                  type="button"
                  aria-selected={activeTab === 'students'}
                  onClick={() => setActiveTab('students')}
                  className={
                    activeTab === 'students'
                      ? 'min-h-[40px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant transition-colors duration-state-change ease-state-change'
                      : 'min-h-[40px] px-4 py-2 rounded text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change ease-state-change'
                  }
                >
                  <span className="font-label text-label-lg tabular-nums">
                    Students ({approvedStudents.length})
                  </span>
                </button>
              </div>
            </div>

            {activeTab === 'tests' ? (
              <section role="tabpanel" className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    MCQ tests
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowCreateModeModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change ease-state-change font-label text-label-lg"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      add
                    </span>
                    <span>Create MCQ test</span>
                  </button>
                </div>

                {actionError && (
                  <div
                    role="alert"
                    className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
                  >
                    {actionError}
                  </div>
                )}

                {tests.length === 0 ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-1">
                    <p className="font-title text-title-md text-light-on-surface">
                      No MCQ tests yet
                    </p>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Create an MCQ test draft, add questions, and publish it when ready.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {tests.map((test) => {
                      const isBusy = busyTestId === test.id;
                      const isPdfTest = test.testType === 'PDF';
                      const editPath = isPdfTest
                        ? `/teacher/tests/${test.id}/edit-pdf`
                        : `/teacher/tests/${test.id}/edit`;
                      return (
                        <article
                          key={test.id}
                          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-3"
                        >
                          <header className="flex items-start justify-between gap-2">
                            <div className="flex flex-col gap-1 min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <h3 className="font-title text-title-lg text-light-on-surface truncate">
                                  {test.title}
                                </h3>
                                {isPdfTest && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-violet-tint text-on-violet-tint font-label text-label-sm shrink-0">
                                    PDF
                                  </span>
                                )}
                              </div>
                              <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                                {test.questionCount}{' '}
                                {test.questionCount === 1 ? 'question' : 'questions'} ·{' '}
                                {test.durationMinutes} mins ·{' '}
                                {test.status === 'draft'
                                  ? 'Editable'
                                  : test.status === 'scheduled'
                                  ? `Publishes ${formatISTDateTime(test.scheduledPublishAt)}`
                                  : `${test.submittedCount} submitted`}
                              </p>
                              <span className="font-body text-body-sm text-light-on-surface-variant">
                                Answer review:{' '}
                                {test.answerReleasePolicy === 'immediate'
                                  ? 'Immediate'
                                  : test.answerReleasePolicy === 'disabled'
                                  ? 'Disabled'
                                  : test.answersReleased
                                  ? 'Released (manual)'
                                  : 'Locked (manual)'}
                              </span>
                            </div>
                            <span
                              role="status"
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full shrink-0 font-label text-label-md capitalize ${
                                test.status === 'published'
                                  ? 'bg-light-primary-tint text-light-on-primary-tint'
                                  : test.status === 'scheduled'
                                  ? 'bg-violet-tint text-on-violet-tint'
                                  : test.status === 'draft'
                                  ? 'bg-warning-container text-on-warning-container'
                                  : 'bg-light-surface-container text-light-on-surface-variant'
                              }`}
                            >
                              {test.status}
                            </span>
                          </header>

                          <footer className="flex flex-wrap items-center gap-2 pt-1">
                            {test.status === 'draft' && (
                              <>
                                <Link
                                  to={editPath}
                                  className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-lg hover:bg-light-primary-tint transition-colors duration-state-change ease-state-change"
                                >
                                  Edit draft
                                </Link>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handlePublishTest(test.id)}
                                  className="flex-1 min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                >
                                  {isBusy ? 'Publishing...' : 'Publish'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setDeleteTestTarget(test)}
                                  aria-label={`Delete ${test.title}`}
                                  title="Delete draft test"
                                  className="min-h-[44px] px-3 py-2 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-md inline-flex items-center justify-center gap-1 disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                >
                                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                    delete
                                  </span>
                                  <span className="hidden sm:inline">Delete</span>
                                </button>
                              </>
                            )}
                            {test.status === 'scheduled' && (
                              <>
                                <Link
                                  to={editPath}
                                  className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-lg hover:bg-light-primary-tint transition-colors duration-state-change ease-state-change"
                                >
                                  Edit / Reschedule
                                </Link>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleCancelSchedule(test.id)}
                                  className="min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                >
                                  Cancel schedule
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handlePublishTest(test.id)}
                                  className="min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                >
                                  {isBusy ? 'Publishing...' : 'Publish now'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setDeleteTestTarget(test)}
                                  aria-label={`Delete ${test.title}`}
                                  title="Delete scheduled test"
                                  className="min-h-[44px] px-3 py-2 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-md inline-flex items-center justify-center gap-1 disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                >
                                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                    delete
                                  </span>
                                  <span className="hidden sm:inline">Delete</span>
                                </button>
                              </>
                            )}
                            {test.status === 'published' && (
                              <>
                                <Link
                                  to={`/teacher/tests/${test.id}/results`}
                                  className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change ease-state-change"
                                >
                                  View results
                                </Link>
                                {test.answerReleasePolicy === 'manual' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleToggleRelease(test)}
                                    className="min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-lg hover:bg-light-primary-tint disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                  >
                                    {test.answersReleased ? 'Lock answers' : 'Release answers'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleCloseTest(test.id)}
                                  className="min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                >
                                  {isBusy ? 'Closing...' : 'Close test'}
                                </button>
                              </>
                            )}
                            {test.status === 'closed' && (
                              <>
                                <Link
                                  to={`/teacher/tests/${test.id}/results`}
                                  className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded bg-light-primary-tint text-light-primary border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
                                >
                                  View results
                                </Link>
                                {test.answerReleasePolicy === 'manual' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleToggleRelease(test)}
                                    className="min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-lg hover:bg-light-primary-tint disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                  >
                                    {test.answersReleased ? 'Lock answers' : 'Release answers'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setDeleteTestTarget(test)}
                                  aria-label={`Delete ${test.title}`}
                                  title="Delete closed test"
                                  className="min-h-[44px] px-3 py-2 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-md inline-flex items-center justify-center gap-1 disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                                >
                                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                    delete
                                  </span>
                                  <span className="hidden sm:inline">Delete</span>
                                </button>
                              </>
                            )}
                          </footer>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <section role="tabpanel" className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    Approved students
                  </h2>
                  <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {approvedStudents.length} enrolled
                  </span>
                </div>

                {approvedStudents.length === 0 ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-2">
                    <p className="font-title text-title-md text-light-on-surface">
                      No approved students yet
                    </p>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Share the join code <span className="font-mono">{classroom.joinCode}</span>{' '}
                      with your students and approve their requests.
                    </p>
                  </div>
                ) : (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md divide-y divide-light-surface-container">
                    {approvedStudents.map((student) => (
                      <div
                        key={student.id}
                        className="p-3.5 flex items-center justify-between gap-2.5"
                      >
                        <Link
                          to={`/teacher/classrooms/${classroomId}/students/${student.id}`}
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 rounded hover:bg-light-surface-container-low p-1 -m-1 transition-colors duration-state-change ease-state-change"
                        >
                          <div className="flex flex-col min-w-0">
                            <span className="font-title text-title-md text-light-on-surface truncate">
                              {student.name}
                            </span>
                            <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                              {student.email}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-label text-label-md text-light-primary hidden sm:inline">
                              Analytics
                            </span>
                            <span
                              className="material-symbols-outlined text-light-primary text-title-md"
                              aria-hidden="true"
                            >
                              chevron_right
                            </span>
                          </div>
                        </Link>
                        <button
                          type="button"
                          onClick={() => setRemoveStudentTarget(student)}
                          aria-label={`Remove ${student.name} from classroom`}
                          title={`Remove ${student.name}`}
                          className="min-h-[38px] px-2.5 py-1.5 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-sm inline-flex items-center gap-1 shrink-0 transition-colors"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            person_remove
                          </span>
                          <span className="hidden sm:inline">Remove</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {showCreateModeModal && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-end sm:items-center justify-center p-0 sm:p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-mode-modal-title"
        >
          <div className="w-full sm:max-w-md bg-light-surface-container-lowest border-t sm:border border-light-outline-variant rounded-t-xl sm:rounded-lg shadow-xl p-5 pb-safe flex flex-col gap-4 animate-enter">
            <div className="w-10 h-1 rounded-full bg-light-outline-variant mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <div className="flex flex-col gap-0.5">
                <h2
                  id="create-mode-modal-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  Choose test creation mode
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Select how you want to set up this MCQ test.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowCreateModeModal(false)}
                className="w-10 h-10 inline-flex items-center justify-center rounded text-light-on-surface-variant hover:bg-light-surface-container-low shrink-0"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowCreateModeModal(false);
                  navigate(`/teacher/classrooms/${classroomId}/tests/new`);
                }}
                className="w-full p-4 rounded-md border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary hover:bg-light-primary-tint/40 text-left flex items-start gap-3 transition-colors duration-state-change ease-state-change"
              >
                <span className="w-10 h-10 rounded-md bg-light-primary-tint text-light-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    edit_note
                  </span>
                </span>
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="font-title text-title-md text-light-on-surface">
                    Create manually
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Type question stems, four options (A–D), and mark the correct answer for each
                    question.
                  </span>
                </div>
                <span
                  className="material-symbols-outlined text-light-primary text-title-md self-center shrink-0"
                  aria-hidden="true"
                >
                  chevron_right
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowCreateModeModal(false);
                  navigate(`/teacher/classrooms/${classroomId}/tests/new-pdf`);
                }}
                className="w-full p-4 rounded-md border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary hover:bg-violet-tint/50 text-left flex items-start gap-3 transition-colors duration-state-change ease-state-change"
              >
                <span className="w-10 h-10 rounded-md bg-violet-tint text-on-violet-tint flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    picture_as_pdf
                  </span>
                </span>
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-title text-title-md text-light-on-surface">
                      Upload Question PDF
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-violet-tint text-on-violet-tint font-label text-label-sm">
                      New
                    </span>
                  </div>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Upload a question paper PDF and configure a quick A–D answer key without
                    retyping questions.
                  </span>
                </div>
                <span
                  className="material-symbols-outlined text-light-primary text-title-md self-center shrink-0"
                  aria-hidden="true"
                >
                  chevron_right
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditClassroomModal && classroom && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-classroom-modal-title"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-lg p-5 flex flex-col gap-4 animate-enter">
            <div className="flex items-center justify-between">
              <h2
                id="edit-classroom-modal-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                Edit classroom
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowEditClassroomModal(false)}
                className="w-10 h-10 inline-flex items-center justify-center rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {editClassError && (
              <div
                role="alert"
                className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
              >
                {editClassError}
              </div>
            )}

            <form className="flex flex-col gap-4" onSubmit={handleSaveClassroom}>
              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">
                  Classroom name
                </span>
                <input
                  type="text"
                  value={editClassName}
                  onChange={(e) => setEditClassName(e.target.value)}
                  minLength={2}
                  maxLength={100}
                  required
                  autoFocus
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                />
              </label>

              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">
                  Subject (optional)
                </span>
                <input
                  type="text"
                  value={editClassSubject}
                  onChange={(e) => setEditClassSubject(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. Physics"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingClassroom}
                  onClick={() => setShowEditClassroomModal(false)}
                  className="min-h-[42px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingClassroom}
                  className="min-h-[42px] px-5 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 font-label text-label-lg"
                >
                  {savingClassroom ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDeleteClassroomModal && classroom && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-classroom-modal-title"
        >
          <div className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-lg p-5 flex flex-col gap-4 animate-enter">
            <div className="flex flex-col gap-1.5">
              <h2
                id="delete-classroom-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Delete classroom?
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Deleting <strong className="font-semibold">{classroom.name}</strong> will permanently
                remove all tests, uploaded PDFs, student memberships, and results inside it.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={deletingClassroom}
                onClick={() => setShowDeleteClassroomModal(false)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingClassroom}
                onClick={handleDeleteClassroom}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg disabled:opacity-60"
              >
                {deletingClassroom ? 'Deleting...' : 'Delete classroom'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTestTarget && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-test-modal-title"
        >
          <div className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-lg p-5 flex flex-col gap-4 animate-enter">
            <div className="flex flex-col gap-1.5">
              <h2
                id="delete-test-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Delete test?
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Are you sure you want to permanently delete{' '}
                <strong className="font-semibold">{deleteTestTarget.title}</strong>?
                {deleteTestTarget.status === 'closed' && deleteTestTarget.submittedCount > 0
                  ? ` All ${deleteTestTarget.submittedCount} submitted result(s) for this test will also be removed.`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={deletingTest}
                onClick={() => setDeleteTestTarget(null)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTest}
                onClick={handleDeleteTest}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg disabled:opacity-60"
              >
                {deletingTest ? 'Deleting...' : 'Delete test'}
              </button>
            </div>
          </div>
        </div>
      )}

      {removeStudentTarget && classroom && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-student-modal-title"
        >
          <div className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-lg p-5 flex flex-col gap-4 animate-enter">
            <div className="flex flex-col gap-1.5">
              <h2
                id="remove-student-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Remove student?
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Remove <strong className="font-semibold">{removeStudentTarget.name}</strong> from{' '}
                <strong className="font-semibold">{classroom.name}</strong>? They will lose access
                to upcoming tests in this classroom unless re-approved.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={removingStudent}
                onClick={() => setRemoveStudentTarget(null)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingStudent}
                onClick={handleRemoveStudent}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg disabled:opacity-60"
              >
                {removingStudent ? 'Removing...' : 'Remove student'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
