import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const channelRef = useRef(null);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch('/auth/me');
      setUser(data.user);
      return data.user;
    } catch (err) {
      if (err.status === 401) {
        setUser(null);
        return null;
      }
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser().catch(() => {
      setUser(null);
      setLoading(false);
    });
  }, [refreshUser]);

  // Keep auth state consistent across open tabs / PWA windows
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const channel = new BroadcastChannel('classtest_auth_sync');
    channelRef.current = channel;

    channel.onmessage = (event) => {
      if (event.data?.type === 'AUTH_LOGOUT') {
        setUser(null);
      } else if (event.data?.type === 'AUTH_CHANGED') {
        refreshUser().catch(() => {});
      }
    };

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [refreshUser]);

  const login = async ({ email, password }) => {
    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setUser(data.user);
    channelRef.current?.postMessage({ type: 'AUTH_CHANGED', userId: data.user?.id });
    return data.user;
  };

  const register = async ({ name, email, password, role, inviteCode }) => {
    const data = await apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, role, inviteCode }),
    });
    setUser(data.user);
    channelRef.current?.postMessage({ type: 'AUTH_CHANGED', userId: data.user?.id });
    return data.user;
  };

  const logout = async () => {
    await apiFetch('/auth/logout', { method: 'POST' });
    setUser(null);
    channelRef.current?.postMessage({ type: 'AUTH_LOGOUT' });
  };

  const updateProfile = async (payload) => {
    const data = await apiFetch('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    setUser(data.user);
    channelRef.current?.postMessage({ type: 'AUTH_CHANGED', userId: data.user?.id });
    return data.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        updateProfile,
        refreshUser,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
