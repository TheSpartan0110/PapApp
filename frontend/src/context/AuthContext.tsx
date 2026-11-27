import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../api/client';
import { Usuario } from '../types/api';

interface AuthContextValue {
  usuario: Usuario | null;
  cargando: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  recargarUsuario: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState<boolean>(true);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUsuario(null);
  }, []);

  const recargarUsuario = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUsuario(null);
      setCargando(false);
      return;
    }

    try {
      const res = await apiRequest<{ usuario: Usuario }>('/api/auth/me');
      setUsuario(res.usuario);
    } catch {
      logout();
    } finally {
      setCargando(false);
    }
  }, [logout]);

  useEffect(() => {
    void recargarUsuario();
    const onUnauth = () => logout();
    window.addEventListener('papapp:unauthorized', onUnauth);
    return () => window.removeEventListener('papapp:unauthorized', onUnauth);
  }, [recargarUsuario, logout]);

  const login = async (username: string, password: string) => {
    const res = await apiRequest<{ token: string; usuario: Usuario }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setStoredToken(res.token);
    setUsuario(res.usuario);
  };

  return (
    <AuthContext.Provider value={{ usuario, cargando, login, logout, recargarUsuario }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  }
  return ctx;
}
