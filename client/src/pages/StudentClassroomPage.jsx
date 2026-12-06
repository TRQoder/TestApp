import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';

export default function StudentClassroomPage() {
  const { classroomId } = useParams();
  const [classroom, setClassroom] = useState(null);
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadClassroom = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(`/student/classrooms/${classroomId}`);
      setClassroom(data.classroom);
      setTests(data.tests || []);
    } catch (err) {
      setError(err.message || 'Unable to access classroom');
    } finally {
      setLoading(false);
    }
  }, [classroomId]);

  useEffect(() => {
    loadClassroom();
  }, [loadClassroom]);

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-4xl mx-auto px-page-margin h-16 flex items-center gap-3">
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
    </div>
  );
}
