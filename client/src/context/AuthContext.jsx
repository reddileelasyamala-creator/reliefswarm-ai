import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getAuthToken, setAuthToken } from '../services/apiClient.js';
import { fetchHealthStatus } from '../services/healthService.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [storageMode, setStorageMode] = useState('simulation');
  const [apiStatus, setApiStatus] = useState('checking');
  const [authReady, setAuthReady] = useState(false);

  const initializeAuth = useCallback(async () => {
    try {
      const health = await fetchHealthStatus();
      if (health?.status === 'ok') {
        setApiStatus('ok');
        if (health.storageMode) setStorageMode(health.storageMode);
      }

      const existingToken = getAuthToken();
      if (existingToken) {
        try {
          const me = await apiRequest('/auth/me');
          setUser(me.data?.user || null);
          setAuthReady(true);
          return;
        } catch {
          setAuthToken(null);
        }
      }

      // In simulation mode only, acquire a read-only VIEWER demo session by default.
      // Never auto-authenticates as ADMIN or OPERATOR.
      if (health?.storageMode !== 'firestore') {
        try {
          const demo = await apiRequest('/auth/demo', {
            method: 'POST',
            body: JSON.stringify({ role: 'VIEWER' }),
          });
          if (demo?.data?.token) {
            setAuthToken(demo.data.token);
            setUser(demo.data.user);
          }
        } catch {
          setUser(null);
        }
      }
    } catch {
      setApiStatus('offline');
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  const login = async (email, password) => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  };

  const switchDemoRole = async (role) => {
    const res = await apiRequest('/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    setAuthToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = () => {
    setAuthToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        storageMode,
        apiStatus,
        authReady,
        login,
        switchDemoRole,
        logout,
        refreshAuth: initializeAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
