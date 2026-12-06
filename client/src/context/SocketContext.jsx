import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext({
  socket: null,
  connected: false,
});

const resolveSocketUrl = () => {
  const raw = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (!raw || raw.startsWith('/')) return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.origin;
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

    const sock = io(resolveSocketUrl(), {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
    });

    const handleConnect = () => setConnected(true);
    const handleDisconnect = () => setConnected(false);
    const handleProfileUpdated = (payload) => {
      if (payload?.user) {
        setUser(payload.user);
      }
    };

    sock.on('connect', handleConnect);
    sock.on('disconnect', handleDisconnect);
    sock.on('profile:updated', handleProfileUpdated);
    setSocket(sock);

    return () => {
      sock.off('connect', handleConnect);
      sock.off('disconnect', handleDisconnect);
      sock.off('profile:updated', handleProfileUpdated);
      sock.disconnect();
      setSocket(null);
      setConnected(false);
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
