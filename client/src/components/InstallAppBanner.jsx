import { usePwa } from '../context/PwaContext';

export default function InstallAppBanner() {
  const {
    shouldShowInstallBanner,
    canShowIosGuide,
    triggerInstall,
    dismissInstallBanner,
    showInstallSheet,
    setShowInstallSheet,
    isStandalone,
  } = usePwa();

  return (
    <>
      {shouldShowInstallBanner && (
        <section
          aria-label="Install ClassTest app"
          className="w-full max-w-4xl mx-auto px-page-margin pt-4"
        >
          <div className="bg-light-surface-container-lowest border border-light-primary/25 rounded-lg shadow-sm p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 animate-enter">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/icons/icon-192x192.png"
                alt=""
                width="44"
                height="44"
                className="w-11 h-11 rounded-md shrink-0 shadow-sm"
              />
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-title text-title-md text-light-on-surface truncate">
                    Install ClassTest app
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-light-primary-tint text-light-primary font-label text-label-sm shrink-0">
                    App
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {canShowIosGuide
                    ? 'Add ClassTest to your iPhone or iPad Home Screen for full-screen access.'
                    : 'Get faster startup and an app-like full-screen classroom experience.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={dismissInstallBanner}
                className="min-h-[44px] px-3.5 py-2 rounded bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container font-label text-label-md transition-transform active:scale-[0.98]"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={triggerInstall}
                className="min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md inline-flex items-center gap-1.5 transition-transform active:scale-[0.98]"
              >
                <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                  {canShowIosGuide ? 'ios_share' : 'install_mobile'}
                </span>
                <span>{canShowIosGuide ? 'How to install' : 'Install app'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {showInstallSheet && !isStandalone && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowInstallSheet(false)}
        >
          <div
            className="w-full sm:max-w-md bg-light-surface-container-lowest border-t sm:border border-light-outline-variant rounded-t-xl sm:rounded-lg shadow-xl p-5 pb-safe flex flex-col gap-4 animate-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-light-outline-variant mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/icons/apple-touch-icon.png"
                  alt=""
                  width="44"
                  height="44"
                  className="w-11 h-11 rounded-md shadow-sm"
                />
                <div className="flex flex-col">
                  <h2 id="ios-install-title" className="font-headline text-headline-sm text-light-on-surface">
                    Add ClassTest to Home Screen
                  </h2>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Safari on iOS &amp; iPadOS
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallSheet(false)}
                aria-label="Close install instructions"
                className="w-11 h-11 -mr-2 -mt-1 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <ol className="flex flex-col gap-3">
              <li className="flex items-center gap-3 p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant">
                <span className="w-9 h-9 rounded-full bg-light-primary-tint text-light-primary inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    ios_share
                  </span>
                </span>
                <div className="flex flex-col">
                  <span className="font-title text-title-sm text-light-on-surface">
                    1. Tap the Share button
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Look for the square-with-arrow icon in Safari&apos;s toolbar.
                  </span>
                </div>
              </li>

              <li className="flex items-center gap-3 p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant">
                <span className="w-9 h-9 rounded-full bg-light-primary-tint text-light-primary inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    add_box
                  </span>
                </span>
                <div className="flex flex-col">
                  <span className="font-title text-title-sm text-light-on-surface">
                    2. Choose &ldquo;Add to Home Screen&rdquo;
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Scroll down in the share sheet and tap Add to Home Screen.
                  </span>
                </div>
              </li>

              <li className="flex items-center gap-3 p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant">
                <span className="w-9 h-9 rounded-full bg-success-container text-on-success-container inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    check_circle
                  </span>
                </span>
                <div className="flex flex-col">
                  <span className="font-title text-title-sm text-light-on-surface">
                    3. Tap &ldquo;Add&rdquo;
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Launch ClassTest anytime directly from your Home Screen.
                  </span>
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowInstallSheet(false)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
