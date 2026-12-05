import { usePwa } from '../context/PwaContext';

export default function NetworkStatusBanner() {
  const { isOnline, isExamBusy, checkingConnection, checkConnection } = usePwa();

  if (isOnline || isExamBusy) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-warning-container text-on-warning-container border-b border-warning/25 px-page-margin py-2"
    >
      <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
            wifi_off
          </span>
          <span className="font-body text-body-sm sm:text-body-md truncate">
            You&apos;re offline. Live classroom data, tests, and results require an internet connection.
          </span>
        </div>

        <button
          type="button"
          disabled={checkingConnection}
          onClick={checkConnection}
          className="min-h-[36px] px-3 py-1 rounded bg-light-surface text-on-warning-container border border-warning/30 font-label text-label-md shrink-0 disabled:opacity-60"
        >
          {checkingConnection ? 'Checking...' : 'Retry'}
        </button>
      </div>
    </div>
  );
}
