import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import QuestionWorkspace from '../components/QuestionWorkspace';
import { PageSkeleton } from '../components/SkeletonLoaders';

const PdfQuestionWorkspace = lazy(() => import('../components/PdfQuestionWorkspace'));

export default function TeacherAttemptReviewPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();

  const [reviewData, setReviewData] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    apiFetch(`/teacher/attempts/${attemptId}/review`)
      .then((res) => {
        if (!active) return;
        if (!res?.test || !res?.attempt) {
          setError('Unable to load complete attempt review.');
          return;
        }
        setReviewData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load attempt review');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attemptId]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background px-page-margin">
        <span className="font-body text-body-md text-light-on-surface-variant">
          Loading student attempt review...
        </span>
      </div>
    );
  }

  if (error || !reviewData?.test || !reviewData?.attempt) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background px-page-margin">
        <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-3">
          <p className="font-body text-body-md text-light-error">
            {error || 'Attempt review unavailable'}
          </p>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
          >
            Go back
          </button>
        </div>
      </div>
    );
  }

  const { test, attempt, student, questions = [] } = reviewData;
  const backPath =
    student?.id && test?.classroomId
      ? `/teacher/classrooms/${test.classroomId}/students/${student.id}`
      : `/teacher/tests/${test.id}/results`;

  const headerLeft = (
    <div className="flex items-center gap-2.5 min-w-0">
      <Link
        to={backPath}
        aria-label="Back to student analytics"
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
          {student ? `${student.name} · Teacher review` : 'Teacher attempt review'}
        </span>
      </div>
    </div>
  );

  const headerRight = (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm shrink-0 tabular-nums">
      {attempt.percentage}%
    </span>
  );

  const summaryStrip = (
    <section className="grid grid-cols-4 gap-2" aria-label="Attempt breakdown summary">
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
          pdfUrl={`/teacher/tests/${test.id}/pdf`}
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
