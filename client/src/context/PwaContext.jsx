import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { apiFetch } from '../api/client';
import { useToast } from './ToastContext';

const PwaContext = createContext(null);

const DISMISS_KEY = 'classtest_install_dismissed_at';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const ACTIVE_TEST_ROUTE_RE = /^\/student\/attempts\/[^/]+$/;

const detectStandalone = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true
  );
};

const detectIos = () => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAppleMobile = /iPhone|iPad|iPod/i.test(ua);
  const isIpadDesktopMode =
    navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1;
  return isAppleMobile || isIpadDesktopMode;
};

const readDismissedRecently = () => {
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    return Number.isFinite(timestamp) && Date.now() - timestamp < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
};

export function PwaProvider({ children }) {
  const location = useLocation();
  const { showToast } = useToast();

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [isIos] = useState(detectIos);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [dismissedBanner, setDismissedBanner] = useState(readDismissedRecently);
  const [showInstallSheet, setShowInstallSheet] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [updateDeferredForExam, setUpdateDeferredForExam] = useState(false);
  const [examLock, setExamLock] = useState({ active: false, pendingWrites: 0 });

  const registrationRef = useRef(null);
  const channelRef = useRef(null);

  const isExamRoute = ACTIVE_TEST_ROUTE_RE.test(location.pathname);
  const isExamBusy = isExamRoute || examLock.active || examLock.pendingWrites > 0;

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      registrationRef.current = registration || null;
    },
    onNeedRefresh() {
      channelRef.current?.postMessage({ type: 'SW_UPDATE_DETECTED' });
    },
    onRegisterError(error) {
      console.error('[pwa] Service worker registration error:', error);
    },
  });

  // Track standalone display mode changes
  useEffect(() => {
    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const syncStandalone = () => setIsStandalone(detectStandalone());
    syncStandalone();
    mediaQuery?.addEventListener?.('change', syncStandalone);

    const handleInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowInstallSheet(false);
      showToast('ClassTest app installed.', { type: 'success' });
    };
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      mediaQuery?.removeEventListener?.('change', syncStandalone);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [showToast]);

  // Capture Android/Desktop install prompt cleanly
  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  // Track online/offline transitions
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      showToast('Back online.', { type: 'success', duration: 2500 });
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [showToast]);

  // Cross-tab SW coordination & update checks
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('classtest_pwa_sync');
      channelRef.current = channel;
      channel.onmessage = (event) => {
        if (event.data?.type === 'SW_UPDATE_DETECTED') {
          registrationRef.current?.update?.().catch(() => {});
        }
        if (event.data?.type === 'SW_RELOAD_TAB' && !isExamBusy) {
          window.location.reload();
        }
      };
    }

    const checkForUpdates = () => {
      if (!isExamBusy && navigator.onLine) {
        registrationRef.current?.update?.().catch(() => {});
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    };

    const hourly = setInterval(checkForUpdates, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(hourly);
      document.removeEventListener('visibilitychange', handleVisibility);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, [isExamBusy]);

  // Handle lazy chunk load failure on stale deployments gracefully (never mid-exam)
  useEffect(() => {
    const handlePreloadError = (event) => {
      if (isExamBusy) return;
      event.preventDefault();
      if (needRefresh) {
        updateServiceWorker(true).catch(() => window.location.reload());
      } else {
        window.location.reload();
      }
    };
    window.addEventListener('vite:preloadError', handlePreloadError);
    return () => window.removeEventListener('vite:preloadError', handlePreloadError);
  }, [isExamBusy, needRefresh, updateServiceWorker]);

  // Defer update prompt silently while test is active, surface once test ends
  useEffect(() => {
    if (isExamBusy && needRefresh) {
      setUpdateDeferredForExam(true);
    } else if (!isExamBusy && updateDeferredForExam && needRefresh) {
      setUpdateDeferredForExam(false);
    }
  }, [isExamBusy, needRefresh, updateDeferredForExam]);

  const checkConnection = useCallback(async () => {
    setCheckingConnection(true);
    try {
      await apiFetch('/health');
      setIsOnline(true);
      return true;
    } catch (err) {
      if (!navigator.onLine) {
        setIsOnline(false);
        return false;
      }
      // Server responded (even 503) means internet connectivity exists
      if (typeof err.status === 'number') {
        setIsOnline(true);
        return true;
      }
      setIsOnline(false);
      return false;
    } finally {
      setCheckingConnection(false);
    }
  }, []);

  const dismissInstallBanner = useCallback(() => {
    setDismissedBanner(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isStandalone) return 'installed';

    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        setDeferredPrompt(null);
        if (choice?.outcome === 'accepted') {
          setShowInstallSheet(false);
          return 'accepted';
        }
        dismissInstallBanner();
        return 'dismissed';
      } catch {
        return 'unavailable';
      }
    }

    if (isIos) {
      setShowInstallSheet(true);
      return 'ios_guide';
    }

    return 'unavailable';
  }, [deferredPrompt, dismissInstallBanner, isIos, isStandalone]);

  const applyUpdateNow = useCallback(async () => {
    if (isExamBusy) {
      showToast('Update will apply after you finish your active test.', {
        type: 'warning',
      });
      return;
    }
    setUpdatingApp(true);
    try {
      channelRef.current?.postMessage({ type: 'SW_RELOAD_TAB' });
      await updateServiceWorker(true);
    } catch {
      window.location.reload();
    } finally {
      setUpdatingApp(false);
    }
  }, [isExamBusy, showToast, updateServiceWorker]);

  const dismissUpdateBanner = useCallback(() => {
    setNeedRefresh(false);
  }, [setNeedRefresh]);

  const canInstallNative = Boolean(deferredPrompt) && !isStandalone;
  const canShowIosGuide = isIos && !isStandalone;
  const isInstallSupported = canInstallNative || canShowIosGuide;
  const shouldShowInstallBanner =
    isInstallSupported && !dismissedBanner && !isExamBusy && isOnline;
  const shouldShowUpdateBanner = needRefresh && !isExamBusy;

  const value = useMemo(
    () => ({
      isOnline,
      checkingConnection,
      checkConnection,
      isStandalone,
      isIos,
      canInstallNative,
      canShowIosGuide,
      isInstallSupported,
      shouldShowInstallBanner,
      showInstallSheet,
      setShowInstallSheet,
      triggerInstall,
      dismissInstallBanner,
      updateAvailable: needRefresh,
      shouldShowUpdateBanner,
      updatingApp,
      applyUpdateNow,
      dismissUpdateBanner,
      isExamBusy,
      setExamLock,
    }),
    [
      applyUpdateNow,
      canInstallNative,
      canShowIosGuide,
      checkConnection,
      checkingConnection,
      dismissInstallBanner,
      dismissUpdateBanner,
      isExamBusy,
      isInstallSupported,
      isIos,
      isOnline,
      isStandalone,
      needRefresh,
      shouldShowInstallBanner,
      shouldShowUpdateBanner,
      showInstallSheet,
      triggerInstall,
      updatingApp,
    ]
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export const usePwa = () => {
  const ctx = useContext(PwaContext);
  if (!ctx) {
    throw new Error('usePwa must be used inside PwaProvider');
  }
  return ctx;
};
