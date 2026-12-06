import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import TopThreeLeaderboard from '../components/TopThreeLeaderboard';
import { useSocketEvent, useTestSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { formatDurationSeconds } from '../utils/time';

const formatTime = (isoString) => {
  if (!isoString) return '—';
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

export default function StudentResultPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchResult = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      let redirected = false;
      try {
        const res = await apiFetch(`/student/attempts/${attemptId}/result`);
        if (!res?.test || !res?.attempt) {
          if (!silent) setError('Unable to load complete test result.');
          return;
        }
        setResult(res);
      } catch (err) {
        if (err.status === 409) {
          redirected = true;
          navigate(`/student/attempts/${attemptId}`, { replace: true });
          return;
        }
        if (!silent) {
          setError(err.message || 'Unable to load test result');
        }
      } finally {
        if (!silent && !redirected) {
          setLoading(false);
        }
      }
    },
    [attemptId, navigate]
  );

  useEffect(() => {
    fetchResult();
  }, [fetchResult]);

  const resultTestId = result?.test?.id || '';
  useTestSocket(resultTestId);

  useSocketEvent('attempt:leaderboard_updated', (payload) => {
    if (resultTestId && payload?.testId === resultTestId) {
      fetchResult({ silent: true });
    }
  });

  useSocketEvent('test:release_updated', (payload) => {
    if (!resultTestId || payload?.testId !== resultTestId) return;
    if (payload.answersReleased) {
      showToast('Answers have been released for review!', { type: 'success' });
    }
    fetchResult({ silent: true });
  });

  useSocketEvent('test:updated', (payload) => {
    if (resultTestId && payload?.testId === resultTestId) {
      fetchResult({ silent: true });
    }
  });

  const statusLabel = result?.attempt?.status === 'expired' ? 'Time expired' : 'Submitted';
  const pct = result?.attempt?.percentage ?? 0;
  const ringCircumference = 2 * Math.PI * 50; // r = 50 -> ~314.16
  const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, pct)) / 100);

  const releaseNoteText = () => {
    if (!result) return '';
    if (result.canReview) {
      return 'Your score is finalized and recorded. Answers have been released for review.';
    }
    if (result.test.answerReleasePolicy === 'disabled') {
      return 'Your score is finalized and recorded. Answer review is disabled for this test.';
    }
    return `${
      result.test.teacherName || 'Your teacher'
    } has not released the answer key yet. Your score is recorded and you can review answers once unlocked.`;
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-xl mx-auto px-page-margin h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/student"
              aria-label="Back to student dashboard"
              className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m12 19-7-7 7-7" />
                <path d="M19 12H5" />
              </svg>
            </Link>
            <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
              Test result
            </h1>
          </div>
          {result && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-label-md shrink-0 ${
                result.attempt.status === 'expired'
                  ? 'bg-warning-container text-on-warning-container'
                  : 'bg-success-container text-on-success-container'
              }`}
            >
              {statusLabel}
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-page-margin py-8 flex flex-col gap-5 animate-enter">
        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 font-body text-body-md text-light-on-surface-variant">
            Loading result...
          </div>
        ) : error || !result?.test || !result?.attempt ? (
          <div
            role="alert"
            className="bg-light-error-container text-light-on-error-container rounded-lg p-5 flex flex-col gap-3 font-body text-body-md"
          >
            <span>{error || 'Test result unavailable'}</span>
            <Link to="/student" className="font-label text-label-md underline">
              Back to dashboard
            </Link>
          </div>
        ) : (
          <>
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-sm p-6 flex flex-col items-center text-center gap-5">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <span className="font-label text-label-md text-light-primary">
                    {result.test.classroomName}
                  </span>
                  {result.test.testType === 'PDF' && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-violet-tint text-on-violet-tint font-label text-label-sm">
                      PDF
                    </span>
                  )}
                </div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {result.test.title}
                </h2>
              </div>

              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg className="w-36 h-36 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
                  <circle cx="60" cy="60" r="50" fill="none" stroke="#EEF2FF" strokeWidth="10" />
                  <circle
                    cx="60"
                    cy="60"
                    r="50"
                    fill="none"
                    stroke="#4338CA"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-surface-enter ease-surface-enter"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-headline text-display-lg-mobile text-light-primary tabular-nums">
                    {pct}%
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {result.attempt.score} / {result.attempt.totalQuestions}
                  </span>
                </div>
              </div>

              <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-light-outline-variant">
                <div className="bg-light-primary-tint rounded p-3 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-primary-tint">
                    Your rank
                  </span>
                  <span className="font-title text-title-md text-light-primary tabular-nums">
                    {result.ranking?.rank ? `#${result.ranking.rank}` : '—'}
                  </span>
                  <span className="font-body text-body-sm text-light-on-primary-tint tabular-nums">
                    {result.ranking?.totalParticipants
                      ? `of ${result.ranking.totalParticipants}`
                      : 'Ranked'}
                  </span>
                </div>
                <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Total marks
                  </span>
                  <span className="font-title text-title-md text-light-on-surface tabular-nums">
                    {result.attempt.score} of {result.attempt.totalQuestions}
                  </span>
                </div>
                <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Time taken
                  </span>
                  <span className="font-title text-title-md text-light-on-surface tabular-nums">
                    {formatDurationSeconds(result.attempt.timeTakenSeconds)}
                  </span>
                </div>
                <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Submitted at
                  </span>
                  <span className="font-title text-title-md text-light-on-surface tabular-nums">
                    {formatTime(result.attempt.submittedAt)}
                  </span>
                </div>
              </div>

              {Number.isInteger(result.attempt.correctCount) && (
                <div className="w-full grid grid-cols-3 gap-2.5 pt-2 border-t border-light-outline-variant">
                  <div className="bg-success-container rounded p-2.5 flex flex-col items-center gap-0.5">
                    <span className="font-label text-label-sm text-on-success-container">
                      Correct
                    </span>
                    <span className="font-mono text-mono-md text-on-success-container tabular-nums">
                      {result.attempt.correctCount}
                    </span>
                  </div>
                  <div className="bg-light-error-container rounded p-2.5 flex flex-col items-center gap-0.5">
                    <span className="font-label text-label-sm text-light-on-error-container">
                      Incorrect
                    </span>
                    <span className="font-mono text-mono-md text-light-on-error-container tabular-nums">
                      {result.attempt.incorrectCount ?? 0}
                    </span>
                  </div>
                  <div className="bg-light-surface-container rounded p-2.5 flex flex-col items-center gap-0.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Unanswered
                    </span>
                    <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
                      {result.attempt.skippedCount ?? 0}
                    </span>
                  </div>
                </div>
              )}
            </section>

            <TopThreeLeaderboard
              topThree={result.ranking?.topThree || []}
              rankingStatus={result.ranking?.rankingStatus || 'provisional'}
              mode="student"
              totalParticipants={result.ranking?.totalParticipants}
            />

            <section className="p-4 rounded-md bg-light-surface-container-low border border-light-outline-variant flex items-start gap-3">
              <svg
                className="w-5 h-5 text-light-primary shrink-0 mt-0.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4" />
                <path d="M12 8h.01" />
              </svg>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {releaseNoteText()}
              </p>
            </section>

            <div className="flex flex-col gap-3">
              {result.canReview ? (
                <Link
                  to={`/student/attempts/${attemptId}/review`}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary shadow-sm hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition duration-state-change ease-state-change font-label text-label-lg"
                >
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span>Review answers</span>
                </Link>
              ) : (
                <Link
                  to={`/student/attempts/${attemptId}/review`}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-high transition duration-state-change ease-state-change font-label text-label-lg"
                >
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <span>
                    {result.test.answerReleasePolicy === 'disabled'
                      ? 'Answer review disabled'
                      : 'Answer review locked'}
                  </span>
                </Link>
              )}

              <Link
                to="/student"
                className="w-full inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition duration-state-change ease-state-change font-label text-label-lg"
              >
                Back to dashboard
              </Link>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
