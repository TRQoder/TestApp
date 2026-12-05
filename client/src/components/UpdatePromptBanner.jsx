import { usePwa } from '../context/PwaContext';

export default function UpdatePromptBanner() {
  const { shouldShowUpdateBanner, updatingApp, applyUpdateNow, dismissUpdateBanner } = usePwa();

  if (!shouldShowUpdateBanner) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 sm:bottom-5 left-4 right-4 sm:left-auto sm:right-5 sm:w-96 z-40 pb-safe animate-enter"
    >
      <div className="bg-light-inverse-surface text-light-inverse-on-surface rounded-lg shadow-xl border border-light-outline/30 p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="material-symbols-outlined text-light-inverse-primary text-title-lg shrink-0" aria-hidden="true">
            system_update
          </span>
          <div className="flex flex-col min-w-0">
            <span className="font-title text-title-sm">Update available</span>
            <span className="font-body text-body-sm text-light-inverse-on-surface/80">
              A newer version of ClassTest is ready.
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={updatingApp}
            onClick={dismissUpdateBanner}
            className="min-h-[40px] px-2.5 py-1.5 rounded text-light-inverse-on-surface/80 hover:text-light-inverse-on-surface font-label text-label-md"
          >
            Later
          </button>
          <button
            type="button"
            disabled={updatingApp}
            onClick={applyUpdateNow}
            className="min-h-[40px] px-3 py-1.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md disabled:opacity-60"
          >
            {updatingApp ? 'Updating...' : 'Update now'}
          </button>
        </div>
      </div>
    </div>
  );
}
