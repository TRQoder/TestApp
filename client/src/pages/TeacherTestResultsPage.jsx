import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch, downloadFile } from '../api/client';
import TopThreeLeaderboard from '../components/TopThreeLeaderboard';
import { useSocketEvent, useTestSocket } from '../context/SocketContext';
import { formatDurationSeconds } from '../utils/time';

const formatRemaining = (seconds) => {
  if (!Number.isFinite(seconds)) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} left`;
};

export default function TeacherTestResultsPage() {
  const { testId } = useParams();
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [downloadingKey, setDownloadingKey] = useState('');
  const [updatingPolicy, setUpdatingPolicy] = useState(false);

  const loadResults = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      setError('');
      try {
        const res = await apiFetch(`/teacher/tests/${testId}/results`);
        setData(res);
      } catch (err) {
        if (!silent) {
          setError(err.message || 'Unable to load test results');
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
    loadResults();
  }, [loadResults]);

  useTestSocket(testId);

  const handleResultsRefresh = useCallback(
    (payload) => {
      if (payload?.testId && payload.testId !== testId) return;
      loadResults({ silent: true });
    },
    [loadResults, testId]
  );

  useSocketEvent('attempt:started', handleResultsRefresh);
  useSocketEvent('attempt:finalized', handleResultsRefresh);
  useSocketEvent('test:updated', handleResultsRefresh);
  useSocketEvent('test:release_updated', handleResultsRefresh);

  const handleReleaseUpdate = async (payload) => {
    setUpdatingPolicy(true);
    setActionError('');
    setActionSuccess('');
    try {
      const res = await apiFetch(`/teacher/tests/${testId}/release-policy`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              test: {
                ...prev.test,
                answerReleasePolicy: res.test.answerReleasePolicy,
                answersReleased: res.test.answersReleased,
                answersReleasedAt: res.test.answersReleasedAt,
              },
            }
          : prev
      );
    } catch (err) {
      setActionError(err.message || 'Unable to update answer release policy');
    } finally {
      setUpdatingPolicy(false);
    }
  };

  const handleDownload = async (key, endpoint, fallbackName, label) => {
    if (downloadingKey) return;
    setDownloadingKey(key);
    setActionError('');
    setActionSuccess('');
    try {
      const savedName = await downloadFile(endpoint, fallbackName);
      setActionSuccess(`${label} downloaded (${savedName}).`);
    } catch (err) {
      setActionError(err.message || `Unable to download ${label.toLowerCase()}.`);
    } finally {
      setDownloadingKey('');
    }
  };

  const classroom = data?.classroom;
  const test = data?.test;
  const summary = data?.summary;
  const rows = data?.results || [];

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredRows = rows.filter((row) => {
    if (filter !== 'all' && row.status !== filter) return false;
    if (!normalizedSearch) return true;
    return (
      (row.name || '').toLowerCase().includes(normalizedSearch) ||
      (row.email || '').toLowerCase().includes(normalizedSearch)
    );
  });

  const backPath = classroom?.id ? `/teacher/classrooms/${classroom.id}` : '/teacher';

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-4xl mx-auto px-page-margin h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={backPath}
              aria-label="Back to classroom"
              className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                arrow_back
              </span>
            </Link>
            <div className="flex flex-col min-w-0">
              <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
                {test?.title || (loading ? 'Loading...' : 'Test results')}
              </h1>
              <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                {classroom ? `${classroom.name} · Results` : 'Results'}
              </span>
            </div>
          </div>

          {test && (
            <div className="flex items-center gap-2 shrink-0">
              {test.testType === 'PDF' && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-violet-tint text-on-violet-tint font-label text-label-md">
                  PDF
                </span>
              )}
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-full font-label text-label-md capitalize ${
                  test.status === 'published'
                    ? 'bg-light-primary-tint text-light-on-primary-tint'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {test.status}
              </span>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-page-margin py-6 flex flex-col gap-5">
        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
            Loading test results...
          </div>
        ) : error || !data || !test || !summary ? (
          <div
            role="alert"
            className="bg-light-error-container text-light-on-error-container rounded-md p-4 font-body text-body-md"
          >
            {error || 'Test results unavailable'}
          </div>
        ) : (
          <>
            {actionError && (
              <div
                role="alert"
                className="bg-light-error-container text-light-on-error-container rounded-md px-4 py-3 font-body text-body-md flex items-center justify-between gap-3"
              >
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError('')}
                  className="font-label text-label-md underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {actionSuccess && (
              <div
                role="status"
                className="bg-success-container text-on-success-container rounded-md px-4 py-3 font-body text-body-md flex items-center justify-between gap-3"
              >
                <span>{actionSuccess}</span>
                <button
                  type="button"
                  onClick={() => setActionSuccess('')}
                  className="font-label text-label-md underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <section
              aria-label="Export results and reports"
              className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Exports &amp; reports
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Download print-ready rank tables or spreadsheet reports.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(downloadingKey)}
                  onClick={() =>
                    handleDownload(
                      'pdf',
                      `/teacher/tests/${testId}/export/pdf`,
                      'test-results.pdf',
                      'Results PDF'
                    )
                  }
                  className="min-h-[40px] px-3.5 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:bg-light-surface-container-low disabled:opacity-60 disabled:cursor-not-allowed font-label text-label-md inline-flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                    picture_as_pdf
                  </span>
                  {downloadingKey === 'pdf' ? 'Generating PDF...' : 'Download Results PDF'}
                </button>

                <button
                  type="button"
                  disabled={Boolean(downloadingKey)}
                  onClick={() =>
                    handleDownload(
                      'xlsx',
                      `/teacher/tests/${testId}/export/xlsx`,
                      'test-results.xlsx',
                      'Results Excel'
                    )
                  }
                  className="min-h-[40px] px-3.5 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:bg-light-surface-container-low disabled:opacity-60 disabled:cursor-not-allowed font-label text-label-md inline-flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                    table_view
                  </span>
                  {downloadingKey === 'xlsx' ? 'Generating Excel...' : 'Download Results Excel'}
                </button>

                <button
                  type="button"
                  disabled={
                    Boolean(downloadingKey) ||
                    (test.status !== 'published' && test.status !== 'closed')
                  }
                  onClick={() =>
                    handleDownload(
                      'answer-key',
                      `/teacher/tests/${testId}/export/answer-key`,
                      'answer-key.pdf',
                      'Answer Key PDF'
                    )
                  }
                  className="min-h-[40px] px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 disabled:cursor-not-allowed font-label text-label-md inline-flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                    key
                  </span>
                  {downloadingKey === 'answer-key'
                    ? 'Generating Key...'
                    : 'Download Answer Key'}
                </button>
              </div>
            </section>

            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Student answer review control
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {test.answerReleasePolicy === 'immediate'
                    ? 'Students can review answers immediately after submission.'
                    : test.answerReleasePolicy === 'disabled'
                    ? 'Answer review is disabled for students.'
                    : test.answersReleased
                    ? 'Answers are currently released for student review.'
                    : 'Answers are locked until you release them.'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Answer release policy"
                  disabled={updatingPolicy}
                  value={test.answerReleasePolicy}
                  onChange={(e) => handleReleaseUpdate({ answerReleasePolicy: e.target.value })}
                  className="min-h-[40px] px-3 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-md focus:outline-none focus:border-light-primary"
                >
                  <option value="manual">Manual release</option>
                  <option value="immediate">Immediate</option>
                  <option value="disabled">Disabled</option>
                </select>

                {test.answerReleasePolicy === 'manual' && (
                  <button
                    type="button"
                    disabled={updatingPolicy}
                    onClick={() =>
                      handleReleaseUpdate({
                        answerReleasePolicy: 'manual',
                        answersReleased: !test.answersReleased,
                      })
                    }
                    className={`min-h-[40px] px-4 py-1.5 rounded font-label text-label-md transition-colors duration-state-change ease-state-change ${
                      test.answersReleased
                        ? 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low'
                        : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                    }`}
                  >
                    {test.answersReleased ? 'Lock answers' : 'Release answers'}
                  </button>
                )}
              </div>
            </section>

            <section aria-label="Test summary" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-light-primary-tint border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-primary-tint">
                  Class average
                </span>
                <span className="font-headline text-headline-md text-light-primary tabular-nums">
                  {summary.averageScore !== null
                    ? `${summary.averageScore} / ${test.questionCount}`
                    : '—'}
                </span>
                <span className="font-body text-body-sm text-light-on-primary-tint tabular-nums">
                  {summary.averagePercentage !== null
                    ? `${summary.averagePercentage}% finalized`
                    : 'No submissions yet'}
                </span>
              </div>

              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Submitted
                </span>
                <span className="font-headline text-headline-md text-success tabular-nums">
                  {summary.submittedCount}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  of {summary.totalStudents}{' '}
                  {summary.totalStudents === 1 ? 'student' : 'students'}
                </span>
              </div>

              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  In progress
                </span>
                <span className="font-headline text-headline-md text-warning tabular-nums">
                  {summary.inProgressCount}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Active timers
                </span>
              </div>

              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Not attempted
                </span>
                <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  {summary.notAttemptedCount}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Pending
                </span>
              </div>
            </section>

            <section className="flex flex-col gap-3" aria-label="Filter and search student results">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { key: 'all', label: `All (${summary.totalStudents})` },
                    { key: 'submitted', label: `Submitted (${summary.submittedCount})` },
                    { key: 'in_progress', label: `In progress (${summary.inProgressCount})` },
                    { key: 'not_attempted', label: `Not attempted (${summary.notAttemptedCount})` },
                  ].map((chip) => {
                    const active = filter === chip.key;
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => setFilter(chip.key)}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-full font-label text-label-md transition-colors duration-state-change ease-state-change ${
                          active
                            ? 'bg-light-primary text-light-on-primary'
                            : 'bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:border-light-primary'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full sm:w-64">
                  <span
                    className="material-symbols-outlined text-body-lg text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search student..."
                    aria-label="Search students"
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary"
                  />
                </div>
              </div>
            </section>

            <TopThreeLeaderboard
              topThree={data?.topThree || []}
              rankingStatus={data?.rankingStatus || 'provisional'}
              mode="teacher"
              classroomId={classroom?.id || ''}
              totalParticipants={summary.submittedCount}
            />

            {filteredRows.length === 0 ? (
              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
                {normalizedSearch
                  ? 'No students match your search query.'
                  : 'No students match this filter.'}
              </div>
            ) : (
              <section
                aria-label="Rank-wise student results"
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
              >
                {/* Desktop & Tablet table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-md text-light-on-surface-variant">
                        <th className="py-3 px-4">Rank</th>
                        <th className="py-3 px-4">Student</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Marks</th>
                        <th className="py-3 px-4 text-right">%</th>
                        <th className="py-3 px-4 text-right">Correct</th>
                        <th className="py-3 px-4 text-right">Incorrect</th>
                        <th className="py-3 px-4 text-right">Time taken</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-surface-container font-body text-body-md">
                      {filteredRows.map((row) => (
                        <tr key={row.studentId} className="hover:bg-light-surface-container-low/50">
                          <td className="py-3 px-4 font-mono text-mono-md tabular-nums">
                            {row.status === 'submitted' && Number.isFinite(row.rank) ? (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full font-label text-label-md ${
                                  row.rank <= 3
                                    ? 'bg-light-primary-tint text-light-primary font-semibold'
                                    : 'bg-light-surface-container text-light-on-surface'
                                }`}
                              >
                                #{row.rank}
                              </span>
                            ) : (
                              <span className="text-light-on-surface-variant">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 min-w-[160px]">
                            <Link
                              to={`/teacher/classrooms/${classroom.id}/students/${row.studentId}`}
                              className="font-title text-title-sm text-light-on-surface hover:text-light-primary block"
                            >
                              {row.name}
                            </Link>
                          </td>
                          <td className="py-3 px-4">
                            {row.status === 'submitted' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-md">
                                {row.rawStatus === 'expired' ? 'Submitted (expired)' : 'Submitted'}
                              </span>
                            ) : row.status === 'in_progress' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-md">
                                In progress
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-md">
                                Not attempted
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-mono-md text-light-on-surface tabular-nums">
                            {row.status === 'submitted'
                              ? `${row.score} / ${row.totalMarks ?? row.totalQuestions}`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-mono-md text-light-primary tabular-nums">
                            {row.status === 'submitted' ? `${row.percentage}%` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-mono-md text-success tabular-nums">
                            {row.status === 'submitted' ? (row.correctCount ?? 0) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-mono-md text-light-error tabular-nums">
                            {row.status === 'submitted' ? (row.incorrectCount ?? 0) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            {row.status === 'submitted'
                              ? formatDurationSeconds(row.timeTakenSeconds)
                              : row.status === 'in_progress'
                                ? formatRemaining(row.remainingSeconds)
                                : '—'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.status === 'submitted' && row.attemptId ? (
                              <Link
                                to={`/teacher/attempts/${row.attemptId}/review`}
                                className="min-h-[34px] px-3 py-1 rounded bg-light-primary-tint text-light-primary hover:bg-light-surface-container font-label text-label-md inline-flex items-center"
                              >
                                Review
                              </Link>
                            ) : (
                              <span className="text-light-on-surface-variant">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-light-surface-container">
                  {filteredRows.map((row) => (
                    <div key={row.studentId} className="p-4 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {row.status === 'submitted' && Number.isFinite(row.rank) && (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full font-label text-label-md shrink-0 tabular-nums ${
                                row.rank <= 3
                                  ? 'bg-light-primary-tint text-light-primary font-semibold'
                                  : 'bg-light-surface-container text-light-on-surface'
                              }`}
                            >
                              #{row.rank}
                            </span>
                          )}
                          <Link
                            to={`/teacher/classrooms/${classroom.id}/students/${row.studentId}`}
                            className="font-title text-title-md text-light-on-surface hover:text-light-primary truncate"
                          >
                            {row.name}
                          </Link>
                        </div>

                        {row.status === 'submitted' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-md shrink-0">
                            {row.rawStatus === 'expired' ? 'Expired' : 'Submitted'}
                          </span>
                        ) : row.status === 'in_progress' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-md shrink-0">
                            In progress
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-md shrink-0">
                            Not attempted
                          </span>
                        )}
                      </div>

                      {row.status === 'submitted' ? (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            <span className="font-mono text-mono-md text-light-on-surface">
                              {row.score} / {row.totalMarks ?? row.totalQuestions} ({row.percentage}%)
                            </span>
                            <span className="text-success">✓ {row.correctCount ?? 0}</span>
                            <span className="text-light-error">✕ {row.incorrectCount ?? 0}</span>
                            <span>{formatDurationSeconds(row.timeTakenSeconds)}</span>
                          </div>
                          {row.attemptId && (
                            <Link
                              to={`/teacher/attempts/${row.attemptId}/review`}
                              className="min-h-[34px] px-3 py-1 rounded bg-light-primary-tint text-light-primary hover:bg-light-surface-container font-label text-label-md inline-flex items-center shrink-0"
                            >
                              Review
                            </Link>
                          )}
                        </div>
                      ) : row.status === 'in_progress' ? (
                        <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {formatRemaining(row.remainingSeconds)}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
