import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api/client';

export default function HomePage() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const checkHealth = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/health');
      setHealth(data);
    } catch (err) {
      setHealth(err.data || null);
      setError(err.message || 'Unable to reach ClassTest API');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const isHealthy = health?.status === 'ok';

  return (
    <div className="min-h-screen flex flex-col justify-center px-page-margin py-8 bg-light-background">
      <main className="w-full max-w-md mx-auto flex flex-col gap-6">
        <header className="flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-lg-mobile" aria-hidden="true">
              fact_check
            </span>
          </div>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
            ClassTest
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Online MCQ assessments for school classrooms
          </p>
        </header>

        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              System status
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm ${
                loading
                  ? 'bg-light-surface-container text-light-on-surface-variant'
                  : isHealthy
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-error-container text-light-on-error-container'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  loading ? 'bg-light-outline' : isHealthy ? 'bg-success' : 'bg-light-error'
                }`}
              />
              {loading ? 'Checking' : isHealthy ? 'Connected' : 'Disconnected'}
            </span>
          </div>

          <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-4 flex flex-col gap-2 text-body-md">
            <div className="flex items-center justify-between">
              <span className="text-light-on-surface-variant">API server</span>
              <span className="font-mono text-mono-sm text-light-on-surface">
                {health?.service || (loading ? '...' : 'unavailable')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-light-on-surface-variant">Database</span>
              <span className="font-mono text-mono-sm text-light-on-surface">
                {health?.database?.state || (loading ? '...' : 'disconnected')}
              </span>
            </div>
          </div>

          {error && (
            <p className="text-body-sm text-light-error bg-light-error-container/50 border border-light-error/30 rounded p-3">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={checkHealth}
            disabled={loading}
            className="w-full inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change font-label text-label-lg"
          >
            {loading ? 'Checking connection...' : 'Refresh status'}
          </button>
        </section>
      </main>
    </div>
  );
}
