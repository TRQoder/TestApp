import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePwa } from '../context/PwaContext';
import AppAccountSheet, { useShouldShowBottomNav } from './AppAccountSheet';

export default function MobileBottomNav() {
  const { user } = useAuth();
  const { updateAvailable, isInstallSupported, isStandalone } = usePwa();
  const location = useLocation();
  const visible = useShouldShowBottomNav();
  const [sheetOpen, setSheetOpen] = useState(false);

  if (!visible || !user) return null;

  const isTeacher = user.role === 'teacher';
  const homePath = isTeacher ? '/teacher' : '/student';
  const path = location.pathname;

  const items = isTeacher
    ? [
        {
          label: 'Classrooms',
          to: '/teacher',
          icon: 'school',
          active: path === '/teacher' || path.startsWith('/teacher/'),
        },
      ]
    : [
        {
          label: 'Dashboard',
          to: '/student',
          icon: 'home',
          active: path === '/student' || path.startsWith('/student/classrooms'),
        },
        {
          label: 'Join Class',
          to: '/student/join',
          icon: 'add_circle',
          active: path === '/student/join',
        },
      ];

  const hasAppBadge = updateAvailable || (isInstallSupported && !isStandalone);

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-light-surface/95 backdrop-blur border-t border-light-outline-variant pb-safe"
      >
        <div className="flex items-center justify-around h-16 px-2">
          {items.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              aria-current={item.active ? 'page' : undefined}
              className={`min-w-[76px] min-h-[48px] px-3 py-1 rounded-md flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-[0.97] ${
                item.active
                  ? 'text-light-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <span
                className={`px-3 py-0.5 rounded-full inline-flex items-center justify-center ${
                  item.active ? 'bg-light-primary-tint' : ''
                }`}
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {item.icon}
                </span>
              </span>
              <span className="font-label text-label-sm">{item.label}</span>
            </Link>
          ))}

          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-label="Account and app options"
            className="relative min-w-[76px] min-h-[48px] px-3 py-1 rounded-md flex flex-col items-center justify-center gap-0.5 text-light-on-surface-variant hover:text-light-on-surface transition-colors active:scale-[0.97]"
          >
            <span className="relative px-3 py-0.5 rounded-full inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                account_circle
              </span>
              {hasAppBadge && (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 right-2 w-2 h-2 rounded-full bg-light-primary"
                />
              )}
            </span>
            <span className="font-label text-label-sm">
              {user.role === 'teacher' ? 'Account' : 'Menu'}
            </span>
          </button>
        </div>
      </nav>

      <AppAccountSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  );
}
