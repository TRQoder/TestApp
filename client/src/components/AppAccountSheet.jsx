import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePwa } from '../context/PwaContext';

export default function AppAccountSheet({ open, onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const {
    isOnline,
    isStandalone,
    isInstallSupported,
    canShowIosGuide,
    triggerInstall,
    updateAvailable,
    applyUpdateNow,
    updatingApp,
    isExamBusy,
  } = usePwa();
  const [loggingOut, setLoggingOut] = useState(false);

  if (!open || !user) return null;

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      onClose();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const handleInstallClick = async () => {
    onClose();
    await triggerInstall();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-menu-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm bg-light-surface-container-lowest border-t sm:border border-light-outline-variant rounded-t-xl sm:rounded-lg shadow-xl p-5 pb-safe flex flex-col gap-4 animate-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-light-outline-variant mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-light-primary-tint text-light-primary font-headline text-headline-sm flex items-center justify-center shrink-0">
              {(user.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="flex flex-col min-w-0">
              <h2 id="app-menu-title" className="font-title text-title-md text-light-on-surface truncate">
                {user.name}
              </h2>
              <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                {user.email}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close app menu"
            className="w-11 h-11 -mr-2 -mt-1 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm capitalize">
            Role: {user.role}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm ${
              isOnline
                ? 'bg-success-container text-on-success-container'
                : 'bg-warning-container text-on-warning-container'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-success' : 'bg-warning'}`} />
            {isOnline ? 'Online' : 'Offline'}
          </span>
          {isStandalone && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-primary-tint text-light-primary font-label text-label-sm">
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                verified
              </span>
              Installed App
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2 pt-1 border-t border-light-outline-variant">
          {isInstallSupported && !isStandalone && !isExamBusy && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="w-full min-h-[44px] px-4 py-2.5 rounded bg-light-primary-tint text-light-on-primary-tint hover:bg-light-surface-container font-label text-label-lg inline-flex items-center justify-between gap-2 transition-transform active:scale-[0.98]"
            >
              <span className="inline-flex items-center gap-2">
                <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                  {canShowIosGuide ? 'ios_share' : 'install_mobile'}
                </span>
                <span>{canShowIosGuide ? 'Add to Home Screen' : 'Install ClassTest App'}</span>
              </span>
              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                chevron_right
              </span>
            </button>
          )}

          {updateAvailable && !isExamBusy && (
            <button
              type="button"
              disabled={updatingApp}
              onClick={applyUpdateNow}
              className="w-full min-h-[44px] px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                system_update
              </span>
              <span>{updatingApp ? 'Updating...' : 'Update App Now'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="w-full min-h-[44px] px-4 py-2.5 rounded bg-light-surface-container-low text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-lg inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-transform active:scale-[0.98]"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              logout
            </span>
            <span>{loggingOut ? 'Logging out...' : 'Log out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function useShouldShowBottomNav() {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) return false;
  const path = location.pathname;

  if (
    path === '/login' ||
    path.startsWith('/student/attempts/') ||
    path.includes('/tests/new') ||
    path.includes('/edit') ||
    path.includes('/review') ||
    path.includes('/instructions')
  ) {
    return false;
  }

  return path.startsWith('/student') || path.startsWith('/teacher');
}
