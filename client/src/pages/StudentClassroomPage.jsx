import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useClassroomSocket, useSocketEvent } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

export default function StudentClassroomPage() {
  const { classroomId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [classroom, setClassroom] = useState(null);
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const loadClassroom = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      setError('');
      try {
        const data = await apiFetch(`/student/classrooms/${classroomId}`);
        setClassroom(data.classroom);
        setTests(data.tests || []);
      } catch (err) {
        if (!silent) {
          setError(err.message || 'Unable to access classroom');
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
      showToast('This classroom was deleted by the teacher', { type: 'warning' });
      navigate('/student', { replace: true });
    }
  });
  useSocketEvent('membership:removed', (payload) => {
    if (payload?.classroomId === classroomId) {
      showToast('You were removed from this classroom', { type: 'warning' });
      navigate('/student', { replace: true });
    }
  });
  useSocketEvent('test:published', handleClassroomRefresh);
  useSocketEvent('test:updated', handleClassroomRefresh);
  useSocketEvent('test:closed', handleClassroomRefresh);
  useSocketEvent('test:deleted', handleClassroomRefresh);
  useSocketEvent('test:release_updated', handleClassroomRefresh);
  useSocketEvent('attempt:finalized', handleClassroomRefresh);

  const handleLeaveClassroom = async () => {
    setLeaving(true);
    try {
      await apiFetch(`/student/classrooms/${classroomId}`, { method: 'DELETE' });
      showToast('Left classroom', { type: 'success' });
      navigate('/student', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to leave classroom');
      setShowLeaveModal(false);
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-4xl mx-auto px-page-margin h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/student"
              aria-label="Back to student dashboard"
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
              {classroom?.teacherName && (
                <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {classroom.teacherName}
                </span>
              )}
            </div>
          </div>

          {classroom && (
            <button
              type="button"
              onClick={() => setShowLeaveModal(true)}
              aria-label="Leave classroom"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-md shrink-0 transition-colors"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                exit_to_app
              </span>
              <span className="hidden sm:inline">Leave</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-page-margin py-6 flex flex-col gap-5">
        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
            Loading classroom...
          </div>
        ) : error ? (
          <div
            role="alert"
            className="bg-light-error-container text-light-on-error-container rounded-md p-4 font-body text-body-md"
          >
            {error}
          </div>
        ) : (
          <section className="flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Available tests
            </h2>
            {tests.length === 0 ? (
              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-1">
                <p className="font-title text-title-md text-light-on-surface">
                  No published tests yet
                </p>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Tests published by your teacher will appear here.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {tests.map((test) => {
                  const isCompleted =
                    test.attemptStatus === 'submitted' || test.attemptStatus === 'expired';
                  const isInProgress = test.attemptStatus === 'in_progress';
                  const canEnter = isCompleted || isInProgress || test.status === 'published';

                  const badgeLabel = isCompleted
                    ? 'Completed'
                    : isInProgress
                    ? 'In progress'
                    : test.status === 'published'
                    ? 'Open'
                    : 'Closed';

                  const badgeStyle = isCompleted
                    ? 'bg-success-container text-on-success-container'
                    : isInProgress
                    ? 'bg-warning-container text-on-warning-container'
                    : test.status === 'published'
                    ? 'bg-light-primary-tint text-light-on-primary-tint'
                    : 'bg-light-surface-container text-light-on-surface-variant';

                  const targetPath = isCompleted
                    ? test.canReview
                      ? `/student/attempts/${test.attemptId}/review`
                      : `/student/attempts/${test.attemptId}/result`
                    : isInProgress
                    ? `/student/attempts/${test.attemptId}`
                    : `/student/tests/${test.id}/instructions`;

                  const actionLabel = isCompleted
                    ? test.canReview
                      ? 'Review answers'
                      : 'View result'
                    : isInProgress
                    ? 'Resume'
                    : 'Start';

                  const content = (
                    <>
                      <header className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <h3 className="font-title text-title-lg text-light-on-surface truncate">
                              {test.title}
                            </h3>
                            {test.testType === 'PDF' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-violet-tint text-on-violet-tint font-label text-label-sm shrink-0">
                                PDF
                              </span>
                            )}
                          </div>
                          <span className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                            {test.questionCount}{' '}
                            {test.questionCount === 1 ? 'question' : 'questions'} ·{' '}
                            {test.durationMinutes} mins
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full font-label text-label-md shrink-0 ${badgeStyle}`}
                        >
                          {badgeLabel}
                        </span>
                      </header>
                      {canEnter && (
                        <div className="flex items-center justify-end pt-2 border-t border-light-surface-container">
                          <span className="inline-flex items-center gap-1 font-label text-label-lg text-light-primary">
                            {actionLabel}
                            <span
                              className="material-symbols-outlined text-title-md"
                              aria-hidden="true"
                            >
                              chevron_right
                            </span>
                          </span>
                        </div>
                      )}
                    </>
                  );

                  return canEnter ? (
                    <Link
                      key={test.id}
                      to={targetPath}
                      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-2.5 hover:border-light-primary transition-colors duration-state-change ease-state-change"
                    >
                      {content}
                    </Link>
                  ) : (
                    <article
                      key={test.id}
                      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-2.5 opacity-80"
                    >
                      {content}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {showLeaveModal && classroom && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-classroom-modal-title"
        >
          <div className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-lg p-5 flex flex-col gap-4 animate-enter">
            <div className="flex flex-col gap-1.5">
              <h2
                id="leave-classroom-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Leave classroom?
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                You will be removed from <strong className="font-semibold">{classroom.name}</strong>{' '}
                and will need teacher approval again to rejoin.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={leaving}
                onClick={() => setShowLeaveModal(false)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={leaving}
                onClick={handleLeaveClassroom}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg disabled:opacity-60"
              >
                {leaving ? 'Leaving...' : 'Leave'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
