import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client';
import AppHeader from '../components/AppHeader';
import OfflineScreen from '../components/OfflineScreen';
import { CardListSkeleton } from '../components/SkeletonLoaders';
import { useAuth } from '../context/AuthContext';
import { usePwa } from '../context/PwaContext';
import { useToast } from '../context/ToastContext';

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const { isOnline } = usePwa();
  const { showToast } = useToast();
  const [approvedClassrooms, setApprovedClassrooms] = useState([]);
  const [availableTests, setAvailableTests] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [rejectedRequests, setRejectedRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchClassrooms = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/student/classrooms');
      setApprovedClassrooms(data.approvedClassrooms || []);
      setAvailableTests(data.availableTests || []);
      setPendingRequests(data.pendingRequests || []);
      setRejectedRequests(data.rejectedRequests || []);
    } catch (err) {
      setError(err.message || 'Unable to load classrooms');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClassrooms();
  }, [fetchClassrooms]);

  const handleRequestAgain = async (joinCode) => {
    setError('');
    try {
      await apiFetch('/student/classrooms/join', {
        method: 'POST',
        body: JSON.stringify({ joinCode }),
      });
      await fetchClassrooms();
    } catch (err) {
      setError(err.message || 'Unable to re-submit join request');
    }
  };

  const handleRemoveMembership = async (classroomId, label = 'Request removed') => {
    setError('');
    try {
      await apiFetch(`/student/classrooms/${classroomId}`, { method: 'DELETE' });
      showToast(label, { type: 'success' });
      await fetchClassrooms();
    } catch (err) {
      setError(err.message || 'Unable to remove request');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-light-background">
      <AppHeader />

      <main className="flex-1 w-full max-w-4xl mx-auto px-page-margin py-6 flex flex-col gap-6 animate-enter">
        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
              Student dashboard
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Welcome back, {user?.name}
            </p>
          </div>
          <Link
            to="/student/join"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change w-full sm:w-auto"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span className="font-label text-label-lg">Join classroom</span>
          </Link>
        </section>

        {error && !isOnline && approvedClassrooms.length === 0 ? (
          <OfflineScreen
            title="Unable to load your classrooms offline"
            description="Connect to the internet to see open tests, timers, and joined classrooms."
            onRetry={fetchClassrooms}
          />
        ) : error ? (
          <div
            role="alert"
            className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
          >
            {error}
          </div>
        ) : null}

        {availableTests.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Available tests
            </h2>
            <div className="flex flex-col gap-3">
              {availableTests.map((test) => (
                <Link
                  key={test.id}
                  to={`/student/tests/${test.id}/instructions`}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-2.5 hover:border-light-primary transition-colors duration-state-change ease-state-change"
                >
                  <header className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-label text-label-md text-light-primary truncate">
                        {test.classroomName}
                      </span>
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
                    </div>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-md shrink-0">
                      Open
                    </span>
                  </header>
                  <div className="flex items-center justify-between pt-2 border-t border-light-surface-container">
                    <span className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                      {test.questionCount} {test.questionCount === 1 ? 'question' : 'questions'} ·{' '}
                      {test.durationMinutes} mins
                    </span>
                    <span className="inline-flex items-center gap-1 font-label text-label-lg text-light-primary">
                      {test.attemptStatus === 'in_progress' ? 'Resume' : 'Start'}
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        chevron_right
                      </span>
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Joined classrooms
            </h2>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {approvedClassrooms.length} approved
            </span>
          </div>

          {loading ? (
            <CardListSkeleton count={2} />
          ) : approvedClassrooms.length === 0 ? (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-2">
              <p className="font-title text-title-md text-light-on-surface">
                No joined classrooms yet
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Use a classroom join code from your teacher to request access.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {approvedClassrooms.map((classroom) => (
                <Link
                  key={classroom.id}
                  to={`/student/classrooms/${classroom.id}`}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-2 hover:border-light-primary transition-colors duration-state-change ease-state-change"
                >
                  <header className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <h3 className="font-title text-title-lg text-light-on-surface truncate">
                        {classroom.name}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                        {classroom.teacherName}
                      </p>
                    </div>
                    <span
                      className="material-symbols-outlined text-light-primary text-title-lg shrink-0"
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                  </header>
                  <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                    {classroom.availableTestCount > 0
                      ? `${classroom.availableTestCount} open`
                      : 'No open tests'}{' '}
                    · {classroom.completedTestCount} completed
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>

        {pendingRequests.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Pending requests
            </h2>
            <div className="flex flex-col gap-2.5">
              {pendingRequests.map((req) => (
                <div
                  key={req.membershipId}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h3 className="font-title text-title-md text-light-on-surface truncate">
                      {req.name}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      Code: <span className="font-mono">{req.joinCode}</span> · Awaiting teacher
                      approval
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      role="status"
                      className="inline-flex items-center px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-md"
                    >
                      Pending
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMembership(req.id, 'Join request cancelled')}
                      aria-label={`Cancel join request for ${req.name}`}
                      className="min-h-[38px] px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-md"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {rejectedRequests.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Declined requests
            </h2>
            <div className="flex flex-col gap-2.5">
              {rejectedRequests.map((req) => (
                <div
                  key={req.membershipId}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h3 className="font-title text-title-md text-light-on-surface truncate">
                      {req.name}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      Code: <span className="font-mono">{req.joinCode}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRequestAgain(req.joinCode)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-primary-tint font-label text-label-md"
                    >
                      Request again
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveMembership(req.id, 'Declined request removed')}
                      aria-label={`Remove declined request for ${req.name}`}
                      className="w-10 h-10 inline-flex items-center justify-center rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        delete
                      </span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
