import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { LoadingSpinner } from './EmptyState';
import type { UserRole } from '@/types';

interface ProtectedRouteProps {
  roles?: UserRole[];
  children: React.ReactNode;
}

export function ProtectedRoute({ roles, children }: ProtectedRouteProps) {
  const { user, loading, isAuthenticated, homePathForRole } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingSpinner label="Đang xác thực phiên đăng nhập..." />;

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (roles) {
    const allowed =
      roles.includes(user.role) ||
      (user.role === 'SUPER_ADMIN' && roles.includes('ADMIN')) ||
      (user.role === 'MODERATOR' && (roles.includes('TEACHER') || roles.includes('MODERATOR')));
    if (!allowed) {
      return <Navigate to={homePathForRole(user.role)} replace />;
    }
  }

  return <>{children}</>;
}
