import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useClassroomSocket, useSocketEvent } from '../context/SocketContext';
import { formatRelativeTime } from '../utils/time';

export default function TeacherJoinRequestsPage() {
  const { classroomId } = useParams();
  const [classroom, setClassroom] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState('');

  const loadRequests = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      setError('');
      try {
        const data = await apiFetch(`/teacher/classrooms/${classroomId}/requests`);
        setClassroom(data.classroom);
        setRequests(data.requests || []);
      } catch (err) {
        if (!silent) {
          setError(err.message || 'Unable to load join requests');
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
    loadRequests();
  }, [loadRequests]);

  useClassroomSocket(classroomId);

  const handleRequestsRefresh = useCallback(
    (payload) => {
      if (payload?.classroomId && payload.classroomId !== classroomId) return;
      loadRequests({ silent: true });
    },
    [classroomId, loadRequests]
  );

  useSocketEvent('classroom:request_created', handleRequestsRefresh);
  useSocketEvent('classroom:students_changed', handleRequestsRefresh);

  const handleReview = async (membershipId, status) => {
    setUpdatingId(membershipId);
    setError('');
    try {
      await apiFetch(`/teacher/classrooms/${classroomId}/requests/${membershipId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setRequests((prev) =>
        prev.map((item) => (item.id === membershipId ? { ...item, status } : item))
      );
    } catch (err) {
      setError(err.message || 'Unable to update request');
    } finally {
      setUpdatingId('');
    }
  };

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-3xl mx-auto px-page-margin h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={`/teacher/classrooms/${classroomId}`}
              aria-label="Back to classroom"
              className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                arrow_back
              </span>
            </Link>
            <div className="flex flex-col min-w-0">
              <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
                Join requests
              </h1>
              <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                {classroom?.name || (loading ? 'Loading...' : 'Classroom')}
              </span>
            </div>
          </div>

          <span
            role="status"
            className="inline-flex items-center justify-center min-w-[28px] h-7 px-2.5 rounded-full bg-light-primary text-light-on-primary shrink-0"
          >
            <span className="font-label text-label-md tabular-nums">{pendingCount}</span>
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-page-margin py-6 flex flex-col gap-5">
        <p className="font-body text-body-md text-light-on-surface-variant">
          Approve students to grant access to published tests in this classroom.
        </p>

        {error && (
          <div
            role="alert"
            className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
            Loading join requests...
          </div>
        ) : requests.length === 0 ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-1">
            <p className="font-title text-title-md text-light-on-surface">
              No pending join requests
            </p>
            <p className="font-body text-body-md text-light-on-surface-variant">
              New requests from students using code{' '}
              <span className="font-mono">{classroom?.joinCode}</span> will appear here.
            </p>
          </div>
        ) : (
          <section className="flex flex-col gap-3">
            {requests.map((request) => {
              const isBusy = updatingId === request.id;
              return (
                <article
                  key={request.id}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-3"
                >
                  <header className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <h2 className="font-title text-title-lg text-light-on-surface truncate">
                        {request.student.name}
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                        {request.student.email}
                      </p>
                    </div>
                    <span className="font-body text-body-sm text-light-on-surface-variant shrink-0">
                      {formatRelativeTime(request.requestedAt)}
                    </span>
                  </header>

                  <footer className="flex items-center gap-2 pt-1">
                    {request.status === 'pending' ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReview(request.id, 'approved')}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            check
                          </span>
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReview(request.id, 'rejected')}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant font-label text-label-lg hover:bg-light-error-container disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            close
                          </span>
                          <span>Reject</span>
                        </button>
                      </>
                    ) : request.status === 'approved' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-success-container text-on-success-container font-label text-label-md">
                        Approved
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-md">
                        Rejected
                      </span>
                    )}
                  </footer>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
