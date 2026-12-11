import { useCallback, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { Permission } from '../types/permissions';

/**
 * Acceso a permisos del usuario autenticado.
 *
 * `permissions` proviene de `access.permissions` en la sesión (lo deriva el
 * backend a partir del rol). La UI usa esto para ocultar/deshabilitar acciones;
 * nunca como sustituto de la autorización del servidor.
 */
export const usePermissions = () => {
  const { permissions, user } = useAuth();

  const can = useCallback(
    (permission: Permission): boolean => permissions.includes(permission),
    [permissions]
  );

  const canAny = useCallback(
    (list: Permission[]): boolean => list.some((p) => permissions.includes(p)),
    [permissions]
  );

  const canAll = useCallback(
    (list: Permission[]): boolean => list.every((p) => permissions.includes(p)),
    [permissions]
  );

  return useMemo(
    () => ({
      can,
      canAny,
      canAll,
      permissions,
      role: user?.role || null,
      isSuperAdmin: user?.role === 'super_admin',
      // super_admin y admin reciben el catálogo completo desde el backend.
      isAdmin: user?.role === 'admin' || user?.role === 'super_admin' || user?.role === 'empresa' || user?.role === 'owner',
    }),
    [can, canAny, canAll, permissions, user?.role]
  );
};
