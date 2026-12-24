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
import {
  clearGuestLocalStores,
  getGuestSessionId,
  getLocalLearningPaths,
  getLocalSubmissions,
} from '@/lib/indexedDb';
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
  guestSessionId: string;
  login: (identifier: string, password: string) => Promise<User>;
  requestOtp: (email: string, purpose: OtpPurpose) => Promise<RequestOtpResponse>;
  register: (payload: RegisterV2Payload) => Promise<User>;
  resetPassword: (payload: ResetPasswordPayload) => Promise<{ ok: boolean; message: string }>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<User>;
  logout: () => void;
  refreshMe: () => Promise<User | null>;
  syncGuestData: () => Promise<{ synced_paths: number; synced_submissions: number }>;
  homePathForRole: (role?: User['role']) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function homePathForRole(role?: User['role']): string {
  switch (role) {
    case 'ADMIN':
      return '/admin';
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
  const guestSessionId = getGuestSessionId();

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
      setUser(normalized);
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
    setUser(updated);
    return updated;
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setTokenState(null);
    setUser(null);
  }, []);

  const syncGuestData = useCallback(async () => {
    const [paths, submissions] = await Promise.all([getLocalLearningPaths(), getLocalSubmissions()]);
    const safeSubmissions = submissions.map((s) => ({
      ...s,
      exam_id: s.exam_id || '',
      answers: Array.isArray(s.answers) ? s.answers : [],
      score: s.score ?? 0,
      correct_count: s.correct_count ?? 0,
      total_questions: s.total_questions ?? 0,
      time_spent_seconds: s.time_spent_seconds ?? 0,
      tab_switch_count: s.tab_switch_count ?? 0,
      submitted_at: s.submitted_at || new Date().toISOString(),
    }));
    const res = await api.post<{ synced_paths?: number; synced_submissions?: number }>('/api/auth/sync-guest', {
      guest_session_id: getGuestSessionId(),
      learning_paths: paths,
      local_submissions: safeSubmissions,
    });
    await clearGuestLocalStores();
    return {
      synced_paths: res?.synced_paths ?? paths.length,
      synced_submissions: res?.synced_submissions ?? safeSubmissions.length,
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(user && token),
        guestSessionId,
        login,
        requestOtp,
        register,
        resetPassword,
        updateProfile,
        logout,
        refreshMe,
        syncGuestData,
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
