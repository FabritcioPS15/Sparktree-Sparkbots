import type { ReactNode } from 'react';
import { usePermissions } from '../../hooks/usePermissions';
import type { Permission } from '../../types/permissions';

interface CanProps {
  /** Permiso requerido (catálogo del backend, ver types/permissions.ts). */
  permission?: Permission;
  /** Alternativa: basta con tener uno de estos permisos. */
  anyOf?: Permission[];
  /** Alternativa: se requieren todos estos permisos. */
  allOf?: Permission[];
  /** Contenido alternativo cuando no hay permiso (por defecto no renderiza nada). */
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Renderiza `children` solo si el usuario tiene el permiso indicado.
 * Es solo una ayuda de UX: el backend valida cada operación igualmente.
 */
export const Can = ({ permission, anyOf, allOf, fallback = null, children }: CanProps) => {
  const { can, canAny, canAll } = usePermissions();

  const allowed =
    (permission ? can(permission) : true) &&
    (anyOf ? canAny(anyOf) : true) &&
    (allOf ? canAll(allOf) : true);

  return <>{allowed ? children : fallback}</>;
};
