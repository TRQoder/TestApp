import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useSocketEvent, useTestSocket } from '../context/SocketContext';

export default function TestInstructionsPage() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const [test, setTest] = useState(null);
  const [existingAttempt, setExistingAttempt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const loadInstructions = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      setError('');
      try {
        const data = await apiFetch(`/student/tests/${testId}`);
        setTest(data.test);
        setExistingAttempt(data.attempt || null);
      } catch (err) {
        if (!silent) {
          setError(err.message || 'Unable to load test instructions');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [testId]
  );

  useEffect(() => {
    loadInstructions();
  }, [loadInstructions]);

  useTestSocket(testId);

  const handleTestRefresh = useCallback(
    (payload) => {
      if (payload?.testId && payload.testId !== testId) return;
      loadInstructions({ silent: true });
    },
    [loadInstructions, testId]
  );

  useSocketEvent('test:updated', handleTestRefresh);
  useSocketEvent('test:deleted', (payload) => {
    if (payload?.testId === testId) {
      setError('This test has been deleted by your teacher.');
      setTest(null);
    }
  });

  const handleStartTest = async () => {
    if (existingAttempt && existingAttempt.status !== 'in_progress') {
      navigate(`/student/attempts/${existingAttempt.id}/result`);
      return;
    }

    setError('');
    setStarting(true);
    try {
      const data = await apiFetch(`/student/tests/${testId}/attempts/start`, {
        method: 'POST',
      });
      if (data.attempt.status !== 'in_progress') {
        navigate(`/student/attempts/${data.attempt.id}/result`, { replace: true });
      } else {
        navigate(`/student/attempts/${data.attempt.id}`);
      }
    } catch (err) {
      setError(err.message || 'Unable to start test');
      setStarting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col pb-24 bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-2xl mx-auto px-page-margin h-16 flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/student')}
            aria-label="Back to student dashboard"
            className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="flex flex-col min-w-0">
            <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
              Test instructions
            </h1>
            <span className="font-body text-body-sm text-light-on-surface-variant truncate">
              {test?.classroomName || (loading ? 'Loading...' : 'Classroom')}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-page-margin py-6 flex flex-col gap-5">
        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
            Loading test instructions...
          </div>
        ) : error || !test ? (
          <div
            role="alert"
            className="bg-light-error-container text-light-on-error-container rounded-md p-4 flex flex-col gap-2 font-body text-body-md"
          >
            <span>{error || 'Test instructions unavailable'}</span>
            <Link to="/student" className="font-label text-label-md underline">
              Return to student dashboard
            </Link>
          </div>
        ) : (
          <>
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-label text-label-md text-light-primary">
                    {test.classroomName}
                  </span>
                  {test.testType === 'PDF' && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-violet-tint text-on-violet-tint font-label text-label-sm">
                      Question Paper PDF
                    </span>
                  )}
                </div>
                <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
                  {test.title}
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-light-surface-container">
                <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Duration
                  </span>
                  <span className="font-title text-title-md text-light-on-surface tabular-nums">
                    {test.durationMinutes} mins
                  </span>
                </div>
                <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Questions
                  </span>
                  <span className="font-title text-title-md text-light-on-surface tabular-nums">
                    {test.questionCount} MCQs
                  </span>
                </div>
                <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Marks
                  </span>
                  <span className="font-title text-title-md text-light-on-surface tabular-nums">
                    {test.questionCount} total
                  </span>
                </div>
              </div>
            </section>

            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                Before you begin
              </h3>
              <ul className="flex flex-col gap-3.5">
                <li className="flex items-start gap-3">
                  <span
                    className="material-symbols-outlined text-light-primary text-title-lg shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    timer
                  </span>
                  <p className="font-body text-body-md text-light-on-surface">
                    The {test.durationMinutes}-minute countdown starts immediately when you tap
                    Start test and cannot be paused, even if you refresh.
                  </p>
                </li>
                <li className="flex items-start gap-3">
                  <span
                    className="material-symbols-outlined text-light-primary text-title-lg shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    check_circle
                  </span>
                  <p className="font-body text-body-md text-light-on-surface">
                    Each question carries 1 mark for a correct answer. There is no negative marking
                    for wrong or unanswered questions.
                  </p>
                </li>
                <li className="flex items-start gap-3">
                  <span
                    className="material-symbols-outlined text-light-primary text-title-lg shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    cloud_done
                  </span>
                  <p className="font-body text-body-md text-light-on-surface">
                    Your selected answers are saved automatically as you move between questions. You
                    can change any answer before submitting.
                  </p>
                </li>
                <li className="flex items-start gap-3">
                  <span
                    className="material-symbols-outlined text-light-primary text-title-lg shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    lock_clock
                  </span>
                  <p className="font-body text-body-md text-light-on-surface">
                    Only one attempt is allowed. If time expires, your saved answers are submitted
                    automatically.
                  </p>
                </li>
                {test.testType === 'PDF' && (
                  <li className="flex items-start gap-3">
                    <span
                      className="material-symbols-outlined text-light-primary text-title-lg shrink-0 mt-0.5"
                      aria-hidden="true"
                    >
                      picture_as_pdf
                    </span>
                    <p className="font-body text-body-md text-light-on-surface">
                      This test uses a question paper PDF. Scroll, zoom, and resize the PDF viewer
                      independently while marking options A–D on the answer panel.
                    </p>
                  </li>
                )}
              </ul>
            </section>
          </>
        )}
      </main>

      {!loading && test && (
        <footer className="fixed bottom-0 inset-x-0 z-20 bg-light-surface/95 backdrop-blur border-t border-light-outline-variant pb-safe">
          <div className="max-w-2xl mx-auto px-page-margin py-3">
            <button
              type="button"
              disabled={starting || (!existingAttempt && test.status === 'closed')}
              onClick={handleStartTest}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              <span>
                {starting
                  ? 'Starting...'
                  : existingAttempt?.status === 'in_progress'
                  ? 'Resume test'
                  : existingAttempt
                  ? 'View result'
                  : test.status === 'closed'
                  ? 'Test closed'
                  : 'Start test'}
              </span>
              {(existingAttempt || test.status !== 'closed') && (
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_forward
                </span>
              )}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
