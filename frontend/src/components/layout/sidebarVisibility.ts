import { hasRouteAccess } from '../../modules/auth/constants';
import type { Permission } from '../../types/permissions';

export interface SidebarMenuItem {
  path: string;
  permission?: Permission;
  subItems?: SidebarMenuItem[];
}

export interface SidebarMenuGroup {
  id: string;
  roles?: string[];
  items: SidebarMenuItem[];
}

/**
 * Filtrado de visibilidad del menú lateral (solo UX).
 * Un item se muestra si:
 *  1. El rol puede abrir su ruta (prefijos de ROLE_ALLOWED_PREFIXES), y
 *  2. Tiene el permiso efectivo del módulo en la organización activa
 *     (`access.permissions` del backend) cuando el item lo declara.
 * La autorización real de cada operación sigue en el servidor.
 */
export const filterSidebarGroups = <T extends SidebarMenuGroup>(
  groups: T[],
  role: string,
  can: (permission: Permission) => boolean
): T[] =>
  groups
    .filter((group) => !group.roles || group.roles.includes(role))
    .map((group) => ({
      ...group,
      items: group.items.flatMap((item) => {
        const subItems = item.subItems?.filter(
          (sub) => hasRouteAccess(role, sub.path) && (!sub.permission || can(sub.permission))
        );
        if (!hasRouteAccess(role, item.path) || (item.permission && !can(item.permission))) return [];
        return [item.subItems ? { ...item, subItems } : item];
      }),
    }))
    .filter((group) => group.items.length > 0);

/**
 * H4.5 — Preferencias personales de navegación (solo UX).
 * Oculta ítems de nivel superior ya autorizados; NUNCA habilita acceso.
 * Los subItems heredan la visibilidad de su ítem padre. Grupos que quedan
 * vacíos se eliminan para mantener el menú coherente.
 */
export const applyHiddenModules = <T extends SidebarMenuGroup>(
  groups: T[],
  hidden: ReadonlySet<string>
): T[] =>
  groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !hidden.has(item.path)),
    }))
    .filter((group) => group.items.length > 0);

/** Módulos compartidos habilitados por la organización; null conserva compatibilidad con organizaciones sin perfil. */
export const applyOrganizationModules = <T extends SidebarMenuGroup>(
  groups: T[],
  enabled: ReadonlySet<string> | null
): T[] => enabled === null ? groups : groups
  .map((group) => ({ ...group, items: group.items.filter((item) => item.path === '/' || enabled.has(item.path)) }))
  .filter((group) => group.items.length > 0);
