import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import {
  AnswerDistributionChart,
  PerformanceTrendChart,
} from '../components/PerformanceCharts';

const getInitials = (name = '') => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const formatDateShort = (iso) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

export default function TeacherStudentAnalyticsPage() {
  const { classroomId, studentId } = useParams();
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      setError('');
      try {
        const res = await apiFetch(
          `/teacher/classrooms/${classroomId}/students/${studentId}/analytics?page=${targetPage}&limit=8`
        );
        setData(res);
      } catch (err) {
        setError(err.message || 'Unable to load student analytics');
      } finally {
        setLoading(false);
      }
    },
    [classroomId, page, studentId]
  );

  useEffect(() => {
    loadAnalytics(page);
  }, [loadAnalytics, page]);

  const student = data?.student;
  const metrics = data?.metrics;
  const trend = data?.trend || [];
  const subjectPerformance = data?.subjectPerformance || [];
  const history = data?.history;

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-2xl mx-auto px-page-margin h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={`/teacher/classrooms/${classroomId}`}
              aria-label="Back to classroom"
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
              Student performance
            </h1>
          </div>
          {data?.entryClassroom && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-md shrink-0 max-w-[160px] truncate">
              {data.entryClassroom.name}
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-page-margin py-6 flex flex-col gap-5 animate-enter">
        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
            Loading student analytics...
          </div>
        ) : error || !data || !student || !metrics ? (
          <div
            role="alert"
            className="bg-light-error-container text-light-on-error-container rounded-md p-4 font-body text-body-md"
          >
            {error || 'Student analytics unavailable'}
          </div>
        ) : (
          <>
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-4 flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-gradient-to-br from-light-primary to-violet-accent text-light-on-primary flex items-center justify-center font-title text-title-md shrink-0">
                {getInitials(student.name)}
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <h2 className="font-title text-title-lg text-light-on-surface truncate">
                  {student.name}
                </h2>
                <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {student.classrooms.map((c) => c.name).join(' · ')}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {student.email}
                </span>
              </div>
            </section>

            <section className="flex flex-col gap-3" aria-label="Performance summary metrics">
              <div className="bg-gradient-to-br from-light-primary to-violet-accent text-light-on-primary rounded-md shadow-sm p-4 flex items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-primary/90">
                    Overall accuracy
                  </span>
                  <span className="font-headline text-headline-lg-mobile text-light-on-primary tabular-nums">
                    {metrics.overallAccuracy !== null ? `${metrics.overallAccuracy}%` : '—'}
                  </span>
                </div>
                <div className="text-right flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-light-on-primary/90 tabular-nums">
                    {metrics.correctCount} of {metrics.answeredCount} answered
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-primary/90 tabular-nums">
                    {metrics.skippedCount} skipped
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-3.5 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Assigned tests
                  </span>
                  <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {metrics.totalAssignedTests}
                  </span>
                </div>
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-3.5 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Completed
                  </span>
                  <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {metrics.completedTests}
                  </span>
                </div>
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-3.5 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Pending
                  </span>
                  <span className="font-headline text-headline-md text-warning tabular-nums">
                    {metrics.pendingTests}
                  </span>
                </div>
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-3.5 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Average score
                  </span>
                  <span className="font-headline text-headline-md text-light-primary tabular-nums">
                    {metrics.averagePercentage !== null ? `${metrics.averagePercentage}%` : '—'}
                  </span>
                </div>
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-3.5 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Highest score
                  </span>
                  <span className="font-headline text-headline-md text-success tabular-nums">
                    {metrics.highestPercentage !== null ? `${metrics.highestPercentage}%` : '—'}
                  </span>
                </div>
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-3.5 flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Lowest score
                  </span>
                  <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                    {metrics.lowestPercentage !== null ? `${metrics.lowestPercentage}%` : '—'}
                  </span>
                </div>
              </div>
            </section>

            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-light-on-surface">
                  Performance trend
                </h2>
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  {trend.length} {trend.length === 1 ? 'test' : 'tests'}
                </span>
              </div>
              <PerformanceTrendChart trend={trend} />
            </section>

            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-light-on-surface">
                  Answer distribution
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {metrics.totalQuestionsEvaluated} questions
                </span>
              </div>
              <AnswerDistributionChart
                correctCount={metrics.correctCount}
                incorrectCount={metrics.incorrectCount}
                skippedCount={metrics.skippedCount}
                overallAccuracy={metrics.overallAccuracy}
              />
            </section>

            {subjectPerformance.length > 0 && (
              <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-4 flex flex-col gap-3">
                <h2 className="font-title text-title-md text-light-on-surface">
                  Subject performance
                </h2>
                <div className="flex flex-col gap-3">
                  {subjectPerformance.map((subj) => (
                    <div key={subj.subject} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label text-label-md text-light-on-surface">
                          {subj.subject} ({subj.testCount}{' '}
                          {subj.testCount === 1 ? 'test' : 'tests'})
                        </span>
                        <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                          {subj.averagePercentage}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
                        <div
                          className="h-2 rounded-full bg-gradient-to-r from-light-primary to-violet-accent"
                          style={{
                            width: `${Math.min(100, Math.max(0, subj.averagePercentage))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Test history
                </h2>
                <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
                  {metrics.completedTests} of {metrics.totalAssignedTests} completed
                </span>
              </div>

              {!history || history.items.length === 0 ? (
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
                  No assigned tests in authorized classrooms yet.
                </div>
              ) : (
                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm divide-y divide-light-outline-variant">
                  {history.items.map((item) => {
                    const isFinalized = item.status === 'submitted' || item.status === 'expired';
                    return (
                      <article
                        key={item.testId}
                        className="p-4 flex items-center justify-between gap-3"
                      >
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <h3 className="font-title text-title-md text-light-on-surface truncate">
                            {item.title}
                          </h3>
                          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            {item.subject || item.classroomName} ·{' '}
                            {isFinalized
                              ? `${formatDateShort(item.submittedAt)} · ${item.score} / ${
                                  item.totalQuestions
                                } (${item.percentage}%)`
                              : item.status === 'in_progress'
                              ? 'In progress'
                              : 'Not attempted'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isFinalized ? (
                            <>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full font-label text-label-sm ${
                                  item.answersReleased
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-warning-container text-on-warning-container'
                                }`}
                              >
                                {item.answersReleased ? 'Released' : 'Locked'}
                              </span>
                              <Link
                                to={`/teacher/attempts/${item.attemptId}/review`}
                                className="min-h-[36px] px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container inline-flex items-center transition duration-state-change ease-state-change"
                              >
                                Review
                              </Link>
                            </>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                              {item.status === 'in_progress' ? 'Active' : 'Pending'}
                            </span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {history && history.totalPages > 1 && (
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    disabled={history.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="min-h-[40px] px-3.5 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant disabled:opacity-50 font-label text-label-md"
                  >
                    Previous
                  </button>
                  <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    Page {history.page} of {history.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={history.page >= history.totalPages}
                    onClick={() => setPage((p) => Math.min(history.totalPages, p + 1))}
                    className="min-h-[40px] px-3.5 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant disabled:opacity-50 font-label text-label-md"
                  >
                    Next
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
