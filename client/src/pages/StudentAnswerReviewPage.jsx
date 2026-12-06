import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import QuestionWorkspace from '../components/QuestionWorkspace';
import { PageSkeleton } from '../components/SkeletonLoaders';
import { useSocketEvent, useTestSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

const PdfQuestionWorkspace = lazy(() => import('../components/PdfQuestionWorkspace'));

export default function StudentAnswerReviewPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [reviewData, setReviewData] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchReview = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      let redirected = false;
      try {
        const res = await apiFetch(`/student/attempts/${attemptId}/review`);
        if (!res?.test || !res?.attempt) {
          if (!silent) setError('Unable to load complete answer review.');
          return;
        }
        setReviewData(res);
      } catch (err) {
        if (err.status === 409) {
          redirected = true;
          navigate(`/student/attempts/${attemptId}`, { replace: true });
          return;
        }
        if (!silent) {
          setError(err.message || 'Unable to load answer review');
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
    fetchReview();
  }, [fetchReview]);

  const reviewTestId = reviewData?.test?.id || '';
  useTestSocket(reviewTestId);

  useSocketEvent('test:release_updated', (payload) => {
    if (!reviewTestId || payload?.testId !== reviewTestId) return;
    if (payload.answersReleased) {
      showToast('Answers unlocked! Loading review...', { type: 'success' });
    }
    fetchReview({ silent: true });
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background px-page-margin">
        <span className="font-body text-body-md text-light-on-surface-variant">
          Loading answer review...
        </span>
      </div>
    );
  }

  if (error || !reviewData?.test || !reviewData?.attempt) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background px-page-margin">
        <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-3">
          <p className="font-body text-body-md text-light-error">
            {error || 'Answer review unavailable'}
          </p>
          <Link
            to="/student"
            className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (!reviewData.canReview) {
    const isDisabled = reviewData.answerReleasePolicy === 'disabled';
    return (
      <div className="min-h-screen flex flex-col bg-light-background">
        <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
          <div className="max-w-3xl mx-auto px-page-margin py-3 flex items-center gap-2.5">
            <Link
              to={`/student/attempts/${attemptId}/result`}
              aria-label="Back to test result"
              className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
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
            <div className="flex flex-col min-w-0">
              <h1 className="font-title text-title-md text-light-on-surface truncate">
                {reviewData.test.title}
              </h1>
              <span className="font-label text-label-sm text-light-on-surface-variant truncate">
                Read-only answer review
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-xl mx-auto px-page-margin py-8 flex flex-col justify-center animate-enter">
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-sm p-6 flex flex-col items-center text-center gap-4">
            <div className="w-14 h-14 rounded-full bg-light-primary-tint text-light-primary flex items-center justify-center">
              <svg
                className="w-6 h-6"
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
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-primary">
                {reviewData.test.classroomName}
              </span>
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {isDisabled ? 'Answer review disabled' : 'Answers not released yet'}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {isDisabled
                  ? 'Your teacher has disabled detailed answer review for this test. Your score has been recorded.'
                  : `${
                      reviewData.test.teacherName || 'Your teacher'
                    } has not released the answer key for this test yet. Your score is recorded and you can review every question once answers are unlocked.`}
              </p>
            </div>

            <div className="w-full grid grid-cols-2 gap-3 pt-2 border-t border-light-outline-variant">
              <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-0.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Your score
                </span>
                <span className="font-title text-title-md text-light-primary tabular-nums">
                  {reviewData.attempt.score} / {reviewData.attempt.totalQuestions} (
                  {reviewData.attempt.percentage}%)
                </span>
              </div>
              <div className="bg-light-surface-container-low rounded p-3 flex flex-col gap-0.5">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Release status
                </span>
                <span className="font-title text-title-md text-warning">
                  {isDisabled ? 'Disabled' : 'Pending'}
                </span>
              </div>
            </div>

            <Link
              to={`/student/attempts/${attemptId}/result`}
              className="w-full inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary shadow-sm hover:bg-light-primary-container transition duration-state-change ease-state-change font-label text-label-lg"
            >
              Back to result
            </Link>
          </section>
        </main>
      </div>
    );
  }

  const { test, attempt, questions = [] } = reviewData;

  const headerLeft = (
    <div className="flex items-center gap-2.5 min-w-0">
      <Link
        to={`/student/attempts/${attemptId}/result`}
        aria-label="Back to test result"
        className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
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
      <div className="flex flex-col min-w-0">
        <h1 className="font-title text-title-md text-light-on-surface truncate">{test.title}</h1>
        <span className="font-label text-label-sm text-light-on-surface-variant truncate">
          Read-only answer review
        </span>
      </div>
    </div>
  );

  const headerRight = (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0 tabular-nums">
      {attempt.percentage}%
    </span>
  );

  const summaryStrip = (
    <section className="grid grid-cols-4 gap-2" aria-label="Answer review summary">
      <div className="bg-light-primary-tint border border-light-outline-variant rounded-md p-2.5 flex flex-col items-center text-center gap-0.5">
        <span className="font-label text-label-sm text-light-on-primary-tint">Marks</span>
        <span className="font-mono text-mono-md text-light-primary tabular-nums">
          {attempt.score}/{attempt.totalQuestions}
        </span>
      </div>
      <div className="bg-success-container border border-light-outline-variant rounded-md p-2.5 flex flex-col items-center text-center gap-0.5">
        <span className="font-label text-label-sm text-on-success-container">Correct</span>
        <span className="font-mono text-mono-md text-on-success-container tabular-nums">
          {attempt.correctCount}
        </span>
      </div>
      <div className="bg-light-error-container border border-light-outline-variant rounded-md p-2.5 flex flex-col items-center text-center gap-0.5">
        <span className="font-label text-label-sm text-light-on-error-container">Incorrect</span>
        <span className="font-mono text-mono-md text-light-on-error-container tabular-nums">
          {attempt.incorrectCount}
        </span>
      </div>
      <div className="bg-light-surface-container border border-light-outline-variant rounded-md p-2.5 flex flex-col items-center text-center gap-0.5">
        <span className="font-label text-label-sm text-light-on-surface-variant">Skipped</span>
        <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
          {attempt.skippedCount}
        </span>
      </div>
    </section>
  );

  if (test.testType === 'PDF') {
    return (
      <Suspense fallback={<PageSkeleton />}>
        <PdfQuestionWorkspace
          mode="review"
          pdfUrl={`/student/attempts/${attemptId}/pdf`}
          headerLeft={headerLeft}
          headerRight={headerRight}
          summaryStrip={summaryStrip}
          questions={questions}
          currentIndex={currentIndex}
          onSelectQuestion={setCurrentIndex}
          onPrevious={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
          onNext={() => setCurrentIndex((idx) => Math.min(questions.length - 1, idx + 1))}
        />
      </Suspense>
    );
  }

  return (
    <QuestionWorkspace
      mode="review"
      headerLeft={headerLeft}
      headerRight={headerRight}
      summaryStrip={summaryStrip}
      questions={questions}
      currentIndex={currentIndex}
      onSelectQuestion={setCurrentIndex}
      onPrevious={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
      onNext={() => setCurrentIndex((idx) => Math.min(questions.length - 1, idx + 1))}
    />
  );
}
