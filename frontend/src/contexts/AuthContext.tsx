import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  api,
  getAuthToken,
  registerWithOtp,
  requestOtp as apiRequestOtp,
  resetPasswordWithOtp,
  setAuthToken,
  updateProfile as apiUpdateProfile,
} from '@/lib/api';
import { realtimeWs } from '@/lib/ws';
import type {
  AuthResponse,
  OtpPurpose,
  RegisterV2Payload,
  RequestOtpResponse,
  ResetPasswordPayload,
  UpdateProfilePayload,
  User,
} from '@/types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  requestOtp: (email: string, purpose: OtpPurpose) => Promise<RequestOtpResponse>;
  register: (payload: RegisterV2Payload) => Promise<User>;
  resetPassword: (payload: ResetPasswordPayload) => Promise<{ ok: boolean; message: string }>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<User>;
  patchUser: (partial: Partial<User>) => void;
  logout: () => void;
  refreshMe: () => Promise<User | null>;
  homePathForRole: (role?: User['role']) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function homePathForRole(role?: User['role']): string {
  switch (role) {
    case 'SUPER_ADMIN':
    case 'ADMIN':
      return '/admin';
    case 'MODERATOR':
    case 'TEACHER':
      return '/teacher';
    case 'STUDENT':
      return '/dashboard';
    default:
      return '/learn';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setTokenState] = useState<string | null>(() => getAuthToken());
  const [loading, setLoading] = useState<boolean>(true);

  const refreshMe = useCallback(async (): Promise<User | null> => {
    const existing = getAuthToken();
    if (!existing) {
      setUser(null);
      setTokenState(null);
      setLoading(false);
      return null;
    }
    try {
      const me = await api.get<User & { user?: User }>('/api/auth/me');
      const normalized = me.user || me;
      setUser((prev) => (prev && prev.id === normalized.id ? { ...prev, ...normalized } : normalized));
      setTokenState(existing);
      return normalized;
    } catch {
      setAuthToken(null);
      setUser(null);
      setTokenState(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = useCallback(async (identifier: string, password: string): Promise<User> => {
    const cleaned = identifier.trim();
    const res = await api.post<AuthResponse>(
      '/api/auth/login',
      { username: cleaned, email: cleaned, identifier: cleaned, password },
      { skipAuth: true }
    );
    setAuthToken(res.token);
    setTokenState(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const requestOtp = useCallback(async (email: string, purpose: OtpPurpose): Promise<RequestOtpResponse> => {
    return apiRequestOtp({ email: email.trim(), purpose });
  }, []);

  const register = useCallback(async (payload: RegisterV2Payload): Promise<User> => {
    const res = await registerWithOtp({
      ...payload,
      username: payload.username.trim(),
      email: payload.email.trim(),
      full_name: payload.full_name.trim(),
      role: payload.role || 'STUDENT',
    });
    setAuthToken(res.token);
    setTokenState(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const resetPassword = useCallback(async (payload: ResetPasswordPayload) => {
    return resetPasswordWithOtp({
      email: payload.email.trim(),
      otp_code: payload.otp_code.trim(),
      new_password: payload.new_password,
    });
  }, []);

  const updateProfile = useCallback(async (payload: UpdateProfilePayload): Promise<User> => {
    const updated = await apiUpdateProfile(payload);
    // Safe partial merge: NEVER overwrite role/account fields if a response omits any field
    setUser((prev) => (prev ? { ...prev, ...updated } : updated));
    return updated;
  }, []);

  const patchUser = useCallback((partial: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...partial } : prev));
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setTokenState(null);
    setUser(null);
  }, []);

  useEffect(() => {
    const unsub = realtimeWs.on('auth:session_revoked', () => {
      logout();
    });
    return unsub;
  }, [logout]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(user && token),
        login,
        requestOtp,
        register,
        resetPassword,
        updateProfile,
        patchUser,
        logout,
        refreshMe,
        homePathForRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
