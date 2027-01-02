import type { Permission } from '../../types/permissions';
import { hasRouteAccess } from '../../modules/auth/constants';
import { sidebarGroups } from './Sidebar';
import type { MenuItem, SidebarGroup } from './Sidebar';

/**
 * H4.5 — Catálogo de navegación para "Personalización del espacio de trabajo".
 *
 * Deriva los módulos del sidebar (fuente única: sidebarGroups) y les asigna
 * categoría y descripción. El id del módulo es su `path` (igual que el
 * catálogo backend en navigationCatalog.ts).
 *
 * Reglas:
 *  - Grupos con restricción de rol (p.ej. Super Admin) no se listan para
 *    otros roles: no son "no autorizados", simplemente no aplican.
 *  - Ítems sin acceso por ruta/permiso se muestran deshabilitados con badge
 *    "Sin acceso": el usuario ve qué existe pero no puede habilitarlo.
 *  - Las preferencias solo ocultan; nunca habilitan (RBAC sigue mandando).
 */

export type NavCategory =
  | 'General' | 'CRM' | 'Comunicación' | 'Productividad'
  | 'Automatización' | 'Administración' | 'Analítica' | 'Ventas';

export const NAV_CATEGORY_ORDER: NavCategory[] = [
  'General', 'Comunicación', 'CRM', 'Ventas', 'Productividad',
  'Automatización', 'Administración', 'Analítica',
];

const CATEGORY_BY_GROUP: Record<string, NavCategory> = {
  home: 'General',
  inbox: 'Comunicación',
  clients: 'CRM',
  sales: 'Ventas',
  work: 'Productividad',
  more: 'General',
  superadmin: 'Administración',
};

// Overrides por ítem cuando su categoría difiere de la de su grupo.
// El grupo "more" mezcla áreas, así que cada módulo declara la suya.
const CATEGORY_OVERRIDES: Record<string, NavCategory> = {
  '/analytics': 'Analítica',
  '/reports': 'Analítica',
  '/surveys': 'Analítica',
  '/connections': 'Comunicación',
  '/agents': 'Comunicación',
  '/flow-manager': 'Automatización',
  '/message-templates': 'Automatización',
  '/whatsapp-templates': 'Automatización',
  '/knowledge-bases': 'Automatización',
  '/business-hours': 'Automatización',
  '/campaigns': 'Ventas',
  '/promotions': 'Ventas',
  '/email': 'Comunicación',
  '/calendar': 'Productividad',
  '/sla': 'Productividad',
  '/assignment-rules': 'Productividad',
  '/webhooks': 'Administración',
};

const MODULE_DESCRIPTIONS: Record<string, string> = {
  '/': 'Vista general del espacio: métricas y accesos rápidos.',
  '/my-day': 'Tu bandeja de trabajo del día: pendientes y seguimiento.',
  '/conversations': 'Bandeja omnicanal de conversaciones con clientes.',
  '/email': 'Bandeja de correo electrónico integrada.',
  '/calendar': 'Citas, eventos y agenda del equipo.',
  '/analytics': 'Reportes y métricas de desempeño.',
  '/reports': 'Informes y reportes exportables.',
  '/crm': 'Resumen general de clientes y actividad comercial.',
  '/pipeline': 'Embudo de ventas y etapas de negociación.',
  '/tasks': 'Tareas y actividades asignadas al equipo.',
  '/leads': 'Listado completo de leads y prospectos.',
  '/clients': 'Directorio de clientes y contactos.',
  '/reminders': 'Recordatorios y seguimientos programados.',
  '/sla': 'Acuerdos de nivel de servicio y cumplimiento.',
  '/surveys': 'Encuestas de satisfacción (CSAT) enviadas.',
  '/catalogs': 'Catálogos de productos y servicios.',
  '/orders': 'Pedidos y órdenes de compra.',
  '/cotizaciones': 'Cotizaciones y propuestas comerciales.',
  '/promotions': 'Promociones y descuentos activos.',
  '/campaigns': 'Campañas de marketing y difusión.',
  '/flow-manager': 'Configura y administra las automatizaciones de tu organización.',
  '/ai/providers': 'Administra las credenciales globales de IA de la plataforma.',
  '/message-templates': 'Plantillas de mensajes reutilizables.',
  '/whatsapp-templates': 'Templates oficiales de WhatsApp (Meta).',
  '/connections': 'Conexiones con canales de mensajería.',
  '/agents': 'Estado, disponibilidad y carga del equipo de atención.',
  '/knowledge-bases': 'Bases de conocimiento para el asistente y RAG.',
  '/business-hours': 'Horarios de atención de los canales.',
  '/assignment-rules': 'Reglas de asignación automática de conversaciones.',
  '/webhooks': 'Webhooks y API para integraciones externas.',
  '/superadmin/companies': 'Consola de empresas de la plataforma.',
  '/admin/staff': 'Usuarios, roles y permisos de la plataforma.',
  '/superadmin/business-metrics': 'Métricas globales del negocio.',
  '/superadmin/system-logs': 'Registros técnicos del sistema.',
};

/** Espejo del catálogo backend: módulos que no pueden ocultarse. */
export const ESSENTIAL_NAV_MODULES = new Set(['/']);

export interface NavCatalogModule {
  id: string;
  path: string;
  label: string;
  icon: MenuItem['icon'];
  description: string;
  category: NavCategory;
  groupId: string;
  authorized: boolean;
  essential: boolean;
}

export interface NavCatalogCategory {
  id: NavCategory;
  modules: NavCatalogModule[];
}

const itemAuthorized = (role: string, item: MenuItem, can: (p: Permission) => boolean): boolean =>
  hasRouteAccess(role, item.path) && (!item.permission || can(item.permission));

/**
 * Construye el catálogo completo (autorizados + no autorizados) agrupado por
 * categoría, respetando la misma lógica de visibilidad del Sidebar.
 */
export const buildNavigationCatalog = (
  groups: SidebarGroup[] = sidebarGroups,
  role: string,
  can: (p: Permission) => boolean
): NavCatalogCategory[] => {
  const byCategory = new Map<NavCategory, NavCatalogModule[]>();

  for (const group of groups) {
    if (group.roles && !group.roles.includes(role)) continue;
    for (const item of group.items) {
      const category = CATEGORY_OVERRIDES[item.path] ?? CATEGORY_BY_GROUP[group.id] ?? 'General';
      const mod: NavCatalogModule = {
        id: item.path,
        path: item.path,
        label: item.label,
        icon: item.icon,
        description: MODULE_DESCRIPTIONS[item.path] ?? '',
        category,
        groupId: group.id,
        authorized: itemAuthorized(role, item, can),
        essential: ESSENTIAL_NAV_MODULES.has(item.path),
      };
      const list = byCategory.get(category) ?? [];
      list.push(mod);
      byCategory.set(category, list);
    }
  }

  return NAV_CATEGORY_ORDER
    .filter((id) => byCategory.has(id))
    .map((id) => ({ id, modules: byCategory.get(id)! }));
};
