import { useEffect } from 'react';
import { usePwa } from '../context/PwaContext';

export default function OfflineScreen({
  title = 'You are offline',
  description = 'ClassTest requires an active internet connection to load live classrooms, tests, timers, and results safely.',
  onRetry,
}) {
  const { isOnline, checkingConnection, checkConnection } = usePwa();

  useEffect(() => {
    if (isOnline && typeof onRetry === 'function') {
      onRetry();
    }
  }, [isOnline, onRetry]);

  const handleRetryClick = async () => {
    const recovered = await checkConnection();
    if (recovered && typeof onRetry === 'function') {
      onRetry();
    }
  };

  return (
    <section
      aria-label="Offline status"
      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 sm:p-8 flex flex-col items-center text-center gap-4 animate-enter"
    >
      <div className="w-14 h-14 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center">
        <span className="material-symbols-outlined text-headline-lg-mobile" aria-hidden="true">
          wifi_off
        </span>
      </div>

      <div className="flex flex-col gap-1.5 max-w-md">
        <span className="inline-flex items-center self-center gap-1.5 px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
          <span className="w-2 h-2 rounded-full bg-warning" />
          Connection offline
        </span>
        <h2 className="font-headline text-headline-md text-light-on-surface mt-1">{title}</h2>
        <p className="font-body text-body-md text-light-on-surface-variant">{description}</p>
      </div>

      <button
        type="button"
        disabled={checkingConnection}
        onClick={handleRetryClick}
        className="min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg inline-flex items-center gap-2 disabled:opacity-60 transition-transform active:scale-[0.98]"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          refresh
        </span>
        <span>{checkingConnection ? 'Reconnecting...' : 'Retry connection'}</span>
      </button>
    </section>
  );
}
