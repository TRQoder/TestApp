import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client';
import AppHeader from '../components/AppHeader';
import OfflineScreen from '../components/OfflineScreen';
import { CardListSkeleton } from '../components/SkeletonLoaders';
import { useAuth } from '../context/AuthContext';
import { usePwa } from '../context/PwaContext';
import { useSocketEvent } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

export default function TeacherDashboardPage() {
  const { user } = useAuth();
  const { isOnline } = usePwa();
  const { showToast } = useToast();
  const [classrooms, setClassrooms] = useState([]);
  const [metrics, setMetrics] = useState({
    totalClassrooms: 0,
    pendingRequests: 0,
    publishedTests: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [classroomName, setClassroomName] = useState('');
  const [classroomSubject, setClassroomSubject] = useState('');
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  const fetchClassrooms = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
    }
    setLoadError('');
    try {
      const data = await apiFetch('/teacher/classrooms');
      setClassrooms(data.classrooms || []);
      setMetrics(
        data.metrics || {
          totalClassrooms: 0,
          pendingRequests: 0,
          publishedTests: 0,
        }
      );
    } catch (err) {
      if (!silent) {
        setLoadError(err.message || 'Unable to load classrooms');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchClassrooms();
  }, [fetchClassrooms]);

  const handleRealtimeRefresh = useCallback(() => {
    fetchClassrooms({ silent: true });
  }, [fetchClassrooms]);

  useSocketEvent('classroom:created', handleRealtimeRefresh);
  useSocketEvent('classroom:updated', handleRealtimeRefresh);
  useSocketEvent('classroom:deleted', handleRealtimeRefresh);
  useSocketEvent('classroom:students_changed', handleRealtimeRefresh);
  useSocketEvent('test:updated', handleRealtimeRefresh);
  useSocketEvent('test:published', handleRealtimeRefresh);
  useSocketEvent('test:closed', handleRealtimeRefresh);
  useSocketEvent('test:deleted', handleRealtimeRefresh);
  useSocketEvent('classroom:request_created', (payload) => {
    fetchClassrooms({ silent: true });
    if (payload?.studentName) {
      showToast(`New join request from ${payload.studentName}`, { type: 'info' });
    }
  });

  const handleCreateClassroom = async (e) => {
    e.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const data = await apiFetch('/teacher/classrooms', {
        method: 'POST',
        body: JSON.stringify({ name: classroomName, subject: classroomSubject }),
      });
      setClassrooms((prev) => [data.classroom, ...prev]);
      setMetrics((prev) => ({
        ...prev,
        totalClassrooms: prev.totalClassrooms + 1,
      }));
      setClassroomName('');
      setClassroomSubject('');
      setShowModal(false);
    } catch (err) {
      setCreateError(err.message || 'Unable to create classroom');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-light-background">
      <AppHeader />

      <main className="flex-1 w-full max-w-4xl mx-auto px-page-margin py-6 flex flex-col gap-6 animate-enter">
        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
              Teacher dashboard
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Welcome back, {user?.name}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setShowModal(true);
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change w-full sm:w-auto"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span className="font-label text-label-lg">Create classroom</span>
          </button>
        </section>

        <section aria-label="Overview metrics" className="grid grid-cols-3 gap-3">
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Classrooms
            </span>
            <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
              {metrics.totalClassrooms}
            </span>
          </div>
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Pending</span>
            <span className="font-headline text-headline-md text-light-primary tabular-nums">
              {metrics.pendingRequests}
            </span>
          </div>
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Published
            </span>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                {metrics.publishedTests}
              </span>
              {metrics.scheduledTests > 0 && (
                <span className="font-label text-label-sm text-light-tertiary tabular-nums">
                  {metrics.scheduledTests} scheduled
                </span>
              )}
            </div>
          </div>
        </section>

        {loadError && !isOnline && classrooms.length === 0 ? (
          <OfflineScreen
            title="Unable to load your classrooms offline"
            description="Reconnect to the internet to manage classrooms, tests, and student results."
            onRetry={fetchClassrooms}
          />
        ) : loadError ? (
          <div
            role="alert"
            className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
          >
            {loadError}
          </div>
        ) : null}

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Your classrooms
            </h2>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {classrooms.length} active
            </span>
          </div>

          {loading ? (
            <CardListSkeleton count={3} />
          ) : classrooms.length === 0 ? (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col items-start gap-3">
              <p className="font-title text-title-md text-light-on-surface">No classrooms yet</p>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Create your first classroom to generate a join code and start approving students.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {classrooms.map((classroom) => (
                <Link
                  key={classroom.id}
                  to={`/teacher/classrooms/${classroom.id}`}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-3 hover:border-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change ease-state-change"
                >
                  <header className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-1 min-w-0">
                      <h3 className="font-title text-title-lg text-light-on-surface truncate">
                        {classroom.name}
                      </h3>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-mono-sm text-light-primary bg-light-primary-tint px-2 py-0.5 rounded">
                          {classroom.joinCode}
                        </span>
                        {classroom.subject && (
                          <span className="font-label text-label-sm text-light-on-surface-variant bg-light-surface-container px-2 py-0.5 rounded">
                            {classroom.subject}
                          </span>
                        )}
                      </div>
                    </div>
                    {classroom.pendingRequestCount > 0 && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container shrink-0"
                      >
                        <span className="font-label text-label-md tabular-nums">
                          {classroom.pendingRequestCount}{' '}
                          {classroom.pendingRequestCount === 1 ? 'request' : 'requests'}
                        </span>
                      </span>
                    )}
                  </header>
                  <div className="flex items-center justify-between pt-2 border-t border-light-surface-container">
                    <span className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                      {classroom.studentCount}{' '}
                      {classroom.studentCount === 1 ? 'student' : 'students'} ·{' '}
                      {classroom.testCount} {classroom.testCount === 1 ? 'test' : 'tests'}
                    </span>
                    <span
                      className="material-symbols-outlined text-light-primary text-title-lg"
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-classroom-modal-title"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2
                id="create-classroom-modal-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                Create classroom
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowModal(false)}
                className="w-10 h-10 inline-flex items-center justify-center rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
              >
                {createError}
              </div>
            )}

            <form className="flex flex-col gap-4" onSubmit={handleCreateClassroom}>
              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">
                  Classroom name
                </span>
                <input
                  type="text"
                  value={classroomName}
                  onChange={(e) => setClassroomName(e.target.value)}
                  placeholder="e.g. Class 11A — Chemistry"
                  minLength={2}
                  maxLength={100}
                  required
                  autoFocus
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                />
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  A unique join code will be generated automatically.
                </span>
              </label>

              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">
                  Subject (optional)
                </span>
                <input
                  type="text"
                  value={classroomSubject}
                  onChange={(e) => setClassroomSubject(e.target.value)}
                  placeholder="e.g. Physics"
                  maxLength={60}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                />
              </label>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-[44px] px-5 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 font-label text-label-lg"
                >
                  {creating ? 'Creating...' : 'Create classroom'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
