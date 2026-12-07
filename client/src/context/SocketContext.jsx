import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch } from '../api/client';
import { useAuth } from './AuthContext';

const SocketContext = createContext({
  socket: null,
  connected: false,
});

const resolveConfiguredSocketUrl = () => {
  const explicitSocketUrl = String(import.meta.env.VITE_SOCKET_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (explicitSocketUrl) {
    try {
      return new URL(explicitSocketUrl).origin;
    } catch {
      // Fall through to VITE_API_URL
    }
  }

  const rawApiUrl = String(import.meta.env.VITE_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (!rawApiUrl || rawApiUrl.startsWith('/')) return undefined;
  try {
    return new URL(rawApiUrl).origin;
  } catch {
    return undefined;
  }
};

export function SocketProvider({ children }) {
  const { user, setUser } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  const userId = user?.id || '';

  useEffect(() => {
    if (!userId) {
      setSocket(null);
      setConnected(false);
      return undefined;
    }

    let cancelled = false;
    let activeSocket = null;
    let retryTimer = null;
    let handleConnect = null;
    let handleDisconnect = null;
    let handleProfileUpdated = null;

    const cleanupSocket = () => {
      if (retryTimer) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (activeSocket) {
        if (handleConnect) activeSocket.off('connect', handleConnect);
        if (handleDisconnect) activeSocket.off('disconnect', handleDisconnect);
        if (handleProfileUpdated) activeSocket.off('profile:updated', handleProfileUpdated);
        activeSocket.disconnect();
        activeSocket = null;
      }
      setSocket(null);
      setConnected(false);
    };

    const connectRealtime = async (attempt = 0) => {
      if (cancelled) return;

      const configuredUrl = resolveConfiguredSocketUrl();
      let initialToken = '';
      let discoveredSocketUrl;

      try {
        const session = await apiFetch('/auth/socket-token');
        if (cancelled) return;
        initialToken = session?.token || '';
        discoveredSocketUrl = session?.socketUrl || undefined;
      } catch (err) {
        if (cancelled) return;
        if (err?.status === 401) {
          return;
        }
        // Retry before falling back to same-origin when no explicit socket URL is configured
        if (!configuredUrl && err?.status !== 404) {
          const delayMs = Math.min(8000, 1500 * Math.pow(2, attempt));
          retryTimer = window.setTimeout(() => {
            connectRealtime(attempt + 1);
          }, delayMs);
          return;
        }
      }

      if (cancelled) return;

      const targetUrl = configuredUrl || discoveredSocketUrl || undefined;
      const isCrossOrigin =
        Boolean(targetUrl) &&
        typeof window !== 'undefined' &&
        targetUrl !== window.location.origin;

      let cachedToken = initialToken;
      let cachedAt = initialToken ? Date.now() : 0;

      const sock = io(targetUrl, {
        withCredentials: !isCrossOrigin,
        transports: ['websocket', 'polling'],
        autoConnect: true,
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 8000,
        timeout: 20000,
        auth: async (cb) => {
          if (cachedToken && Date.now() - cachedAt < 120_000) {
            const tokenToUse = cachedToken;
            cachedToken = '';
            cb({ token: tokenToUse });
            return;
          }
          try {
            const refreshed = await apiFetch('/auth/socket-token');
            if (refreshed?.token) {
              cb({ token: refreshed.token });
              return;
            }
          } catch {
            // Same-origin sessions can still fall back to httpOnly cookie auth
          }
          cb({});
        },
      });

      handleConnect = () => setConnected(true);
      handleDisconnect = () => setConnected(false);
      handleProfileUpdated = (payload) => {
        if (payload?.user) {
          setUser(payload.user);
        }
      };

      sock.on('connect', handleConnect);
      sock.on('disconnect', handleDisconnect);
      sock.on('profile:updated', handleProfileUpdated);

      activeSocket = sock;
      setSocket(sock);
    };

    const handleOnline = () => {
      if (!cancelled && !activeSocket) {
        if (retryTimer) {
          window.clearTimeout(retryTimer);
          retryTimer = null;
        }
        connectRealtime(0);
      }
    };

    window.addEventListener('online', handleOnline);
    connectRealtime(0);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      cleanupSocket();
    };
  }, [setUser, userId]);

  const value = useMemo(() => ({ socket, connected }), [socket, connected]);

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);

export const useSocketEvent = (event, handler) => {
  const { socket } = useSocket();
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!socket || !event) return undefined;
    const listener = (...args) => {
      handlerRef.current?.(...args);
    };
    socket.on(event, listener);
    return () => {
      socket.off(event, listener);
    };
  }, [event, socket]);
};

export const useClassroomSocket = (classroomId) => {
  const { socket } = useSocket();

  useEffect(() => {
    if (!socket || !classroomId) return undefined;

    const joinRoom = () => {
      socket.emit('classroom:join', classroomId);
    };

    if (socket.connected) {
      joinRoom();
    }
    socket.on('connect', joinRoom);

    return () => {
      socket.off('connect', joinRoom);
      socket.emit('classroom:leave', classroomId);
    };
  }, [classroomId, socket]);
};

export const useTestSocket = (testId) => {
  const { socket } = useSocket();

  useEffect(() => {
    if (!socket || !testId) return undefined;

    const joinRoom = () => {
      socket.emit('test:join', testId);
    };

    if (socket.connected) {
      joinRoom();
    }
    socket.on('connect', joinRoom);

    return () => {
      socket.off('connect', joinRoom);
      socket.emit('test:leave', testId);
    };
  }, [socket, testId]);
};
