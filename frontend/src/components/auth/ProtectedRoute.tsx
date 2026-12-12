import { lazy, ReactNode, Suspense } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { getRoutePermission, hasRouteAccess, ROLE_FALLBACK } from '../../modules/auth/constants';
import { PageLoader } from '../layout/PageLoader';
import { AccessDenied } from './AccessDenied';

const ProfileSelectionPage = lazy(() => import('../../modules/auth/pages/ProfileSelection').then(module => ({ default: module.ProfileSelection })));

export const ProtectedRoute = ({ children }: { children: ReactNode }) => {
  const { user, loading, activeProfile } = useAuth();
  const { can, permissions } = usePermissions();
  const location = useLocation();

  if (loading) return <PageLoader sectionName="Panel" isInitial />;
  if (!user) return <Navigate to="/login" />;

  // Bloqueo por rol: si la ruta no está permitida, redirigir a la vista base del rol
  if (!hasRouteAccess(user.role, location.pathname)) {
    return <Navigate to={ROLE_FALLBACK[user.role] || '/'} replace />;
  }

  // Permiso de lectura por ruta (RBAC granular). Solo se evalúa cuando los
  // permisos de la sesión ya están cargados; nunca durante la carga.
  const requiredPermission = getRoutePermission(location.pathname);
  if (requiredPermission && permissions.length > 0 && !can(requiredPermission)) {
    return <AccessDenied />;
  }

  // Si es rol empresa y no ha seleccionado perfil, obligar a seleccionar
  if (user.role === 'empresa' && !activeProfile) {
    return (
      <Suspense fallback={<PageLoader sectionName="Perfil" isInitial />}>
        <ProfileSelectionPage />
      </Suspense>
    );
  }

  return <>{children}</>;
};
