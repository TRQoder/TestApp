import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client';

export default function JoinClassroomPage() {
  const [joinCode, setJoinCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setConfirmation(null);
    setSubmitting(true);
    try {
      const data = await apiFetch('/student/classrooms/join', {
        method: 'POST',
        body: JSON.stringify({ joinCode }),
      });
      setConfirmation(data.classroom);
      setJoinCode('');
    } catch (err) {
      setError(err.message || 'Unable to send join request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-xl mx-auto px-page-margin h-16 flex items-center gap-3">
          <Link
            to="/student"
            aria-label="Back to student dashboard"
            className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              arrow_back
            </span>
          </Link>
          <h1 className="font-headline text-headline-sm text-light-on-surface">Join classroom</h1>
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-page-margin py-8 flex flex-col gap-6">
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Enter classroom join code
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Ask your teacher for the classroom code. Once you submit a request, your teacher must
              approve it before you can view tests.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm flex items-start gap-2"
            >
              <span
                className="material-symbols-outlined text-title-md shrink-0 mt-0.5"
                aria-hidden="true"
              >
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <label className="flex flex-col gap-1.5 w-full">
              <span className="font-label text-label-md text-light-on-surface">Join code</span>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. PHY-10A-842"
                autoComplete="off"
                autoCapitalize="characters"
                required
                className="w-full min-h-[48px] px-4 py-3 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-mono text-mono-lg uppercase tracking-wider focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
              />
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Enter the code shared by your teacher (not case-sensitive)
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change"
            >
              <span className="font-label text-label-lg">
                {submitting ? 'Sending request...' : 'Request to join'}
              </span>
            </button>
          </form>

          {confirmation && (
            <div
              className="p-4 rounded-md bg-success-container text-on-success-container flex items-start gap-3"
              role="status"
            >
              <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
                check_circle
              </span>
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-sm">Join request sent</span>
                <span className="font-body text-body-sm">
                  Your request for {confirmation.name} is now pending teacher approval.
                </span>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
