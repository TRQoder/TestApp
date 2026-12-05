import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idCounterRef = useRef(0);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message, { type = 'info', duration = 4000 } = {}) => {
      if (!message) return null;
      const id = ++idCounterRef.current;
      setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
      if (duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
      return id;
    },
    [dismissToast]
  );

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-20 sm:bottom-5 right-4 left-4 sm:left-auto sm:w-88 z-50 flex flex-col gap-2 pointer-events-none pb-safe"
        >
          {toasts.map((toast) => {
            const toneClass =
              toast.type === 'success'
                ? 'bg-success-container text-on-success-container border-success/30'
                : toast.type === 'error'
                ? 'bg-light-error-container text-light-on-error-container border-light-error/30'
                : toast.type === 'warning'
                ? 'bg-warning-container text-on-warning-container border-warning/30'
                : 'bg-light-inverse-surface text-light-inverse-on-surface border-light-outline/30';

            const iconName =
              toast.type === 'success'
                ? 'check_circle'
                : toast.type === 'error'
                ? 'error'
                : toast.type === 'warning'
                ? 'warning'
                : 'info';

            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto rounded-md border shadow-lg px-3.5 py-2.5 flex items-center justify-between gap-2.5 animate-enter ${toneClass}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                    {iconName}
                  </span>
                  <span className="font-body text-body-md leading-snug">{toast.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="w-8 h-8 rounded inline-flex items-center justify-center opacity-80 hover:opacity-100 shrink-0"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
};
