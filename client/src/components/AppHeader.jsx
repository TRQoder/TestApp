import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePwa } from '../context/PwaContext';
import AppAccountSheet from './AppAccountSheet';

export default function AppHeader() {
  const { user, logout } = useAuth();
  const { isInstallSupported, isStandalone, canShowIosGuide, triggerInstall } = usePwa();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const homePath = user?.role === 'teacher' ? '/teacher' : '/student';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      <header className="sticky top-0 z-20 bg-light-surface/95 backdrop-blur border-b border-light-outline-variant pt-safe">
        <div className="max-w-4xl mx-auto px-page-margin h-16 flex items-center justify-between gap-3">
          <Link
            to={homePath}
            className="flex items-center gap-2.5 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                fact_check
              </span>
            </div>
            <span className="font-headline text-headline-sm text-light-on-surface">
              ClassTest
            </span>
          </Link>

          {user && (
            <div className="flex items-center gap-2 sm:gap-3">
              {isInstallSupported && !isStandalone && (
                <button
                  type="button"
                  onClick={triggerInstall}
                  className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded bg-light-primary-tint text-light-primary hover:bg-light-surface-container font-label text-label-md transition-transform active:scale-[0.98]"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                    {canShowIosGuide ? 'ios_share' : 'install_mobile'}
                  </span>
                  <span>Install App</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded hover:bg-light-surface-container-low transition-colors"
                aria-label="Open account and app menu"
                title="Profile & account settings"
              >
                <span className="material-symbols-outlined text-title-lg text-light-primary" aria-hidden="true">
                  account_circle
                </span>
                <span className="hidden sm:inline font-label text-label-md text-light-on-surface-variant">
                  {user.name}
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm capitalize">
                  {user.role}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                title="Log out"
                className="inline-flex items-center justify-center w-11 h-11 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors duration-state-change ease-state-change active:scale-[0.97]"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  logout
                </span>
              </button>
            </div>
          )}
        </div>
      </header>

      <AppAccountSheet open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
