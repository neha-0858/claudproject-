import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getStoredToken, setStoredToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [tenant, setTenant] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSettings = useCallback(async () => {
    try {
      const data = await api.getSettings();
      setSettings(data);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setTenant(null);
      setSettings(null);
      setLoading(false);
      return;
    }

    try {
      const data = await api.me();
      setUser(data.user);
      setTenant(data.tenant || null);
      await loadSettings();
    } catch {
      setStoredToken(null);
      setUser(null);
      setTenant(null);
      setSettings(null);
    } finally {
      setLoading(false);
    }
  }, [loadSettings]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = async (email, password) => {
    const data = await api.login({ email, password });
    setStoredToken(data.token);
    setUser(data.user);
    setTenant(data.tenant || null);
    await loadSettings();
    return data;
  };

  const register = async (payload) => {
    const data = await api.register(payload);
    setStoredToken(data.token);
    setUser(data.user);
    setTenant(data.tenant || null);
    await loadSettings();
    return data;
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
    setTenant(null);
    setSettings(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        tenant,
        settings,
        isAdmin: user?.role === 'admin',
        loading,
        login,
        register,
        logout,
        refreshSettings: loadSettings,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
