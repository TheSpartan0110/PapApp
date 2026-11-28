import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getToken, setToken, todayBogotaISO } from '../api/client';

export interface UserInfo {
  id: number;
  username: string;
  nombre: string;
  rol: 'ADMINISTRADOR';
}

interface AuthContextType {
  user: UserInfo | null;
  loading: boolean;
  fechaOperativa: string;
  setFechaOperativa: (f: string) => void;
  modoMiles: boolean;
  setModoMiles: (m: boolean) => void;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [fechaOperativa, setFechaOperativa] = useState<string>(todayBogotaISO());
  const [modoMiles, setModoMiles] = useState<boolean>(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch<{ user: UserInfo }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (username: string, password: string) => {
    const res = await apiFetch<{ token: string; user: UserInfo }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setToken(res.token);
    setUser(res.user);
  };

  const logout = () => {
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        fechaOperativa,
        setFechaOperativa,
        modoMiles,
        setModoMiles,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
