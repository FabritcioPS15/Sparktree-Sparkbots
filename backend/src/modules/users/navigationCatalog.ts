/**
 * H4.5 — Catálogo oficial de módulos de navegación.
 *
 * Fuente de verdad backend para validar `hidden_modules` en
 * user_navigation_preferences. El id de cada módulo es el `path` de la ruta
 * (único en el sidebar). Debe mantenerse sincronizado con `sidebarGroups` en
 * frontend/src/components/layout/Sidebar.tsx — la UI nunca puede ocultar un
 * ítem que no esté aquí, y el servidor rechaza ids desconocidos.
 *
 * `essential`: el módulo no puede ocultarse (ancla de navegación). Los
 * controles de cuenta (logout, ajustes, ayuda) viven en el footer del sidebar
 * y no forman parte de este catálogo, por lo que nunca son ocultables.
 */
export interface NavigationModule {
  id: string;
  path: string;
  label: string;
  essential?: boolean;
}

export const NAVIGATION_MODULES: NavigationModule[] = [
  { id: '/', path: '/', label: 'Dashboard', essential: true },
  { id: '/my-day', path: '/my-day', label: 'Mi día' },
  { id: '/conversations', path: '/conversations', label: 'Conversaciones' },
  { id: '/email', path: '/email', label: 'Correo' },
  { id: '/calendar', path: '/calendar', label: 'Calendario' },
  { id: '/analytics', path: '/analytics', label: 'Analíticas' },
  { id: '/reports', path: '/reports', label: 'Reportes' },
  { id: '/crm', path: '/crm', label: 'Resumen CRM' },
  { id: '/pipeline', path: '/pipeline', label: 'Embudo de ventas' },
  { id: '/tasks', path: '/tasks', label: 'Tareas' },
  { id: '/leads', path: '/leads', label: 'Todos los leads' },
  { id: '/clients', path: '/clients', label: 'Clientes' },
  { id: '/reminders', path: '/reminders', label: 'Recordatorios' },
  { id: '/sla', path: '/sla', label: 'SLA' },
  { id: '/surveys', path: '/surveys', label: 'Encuestas' },
  { id: '/catalogs', path: '/catalogs', label: 'Catálogos' },
  { id: '/orders', path: '/orders', label: 'Pedidos' },
  { id: '/cotizaciones', path: '/cotizaciones', label: 'Cotizaciones' },
  { id: '/promotions', path: '/promotions', label: 'Promociones' },
  { id: '/campaigns', path: '/campaigns', label: 'Campañas' },
  { id: '/flow-manager', path: '/flow-manager', label: 'Automatizaciones' },
  { id: '/message-templates', path: '/message-templates', label: 'Plantillas de Mensajes' },
  { id: '/whatsapp-templates', path: '/whatsapp-templates', label: 'Templates WhatsApp (Meta)' },
  { id: '/connections', path: '/connections', label: 'Canales' },
  { id: '/agents', path: '/agents', label: 'Agentes' },
  { id: '/knowledge-bases', path: '/knowledge-bases', label: 'Bases de conocimiento' },
  { id: '/business-hours', path: '/business-hours', label: 'Horarios de atención' },
  { id: '/assignment-rules', path: '/assignment-rules', label: 'Asignación' },
  { id: '/ai', path: '/ai', label: 'IA de SparkTree' },
  { id: '/webhooks', path: '/webhooks', label: 'Webhooks / API' },
  { id: '/superadmin/companies', path: '/superadmin/companies', label: 'Todas las Empresas' },
  { id: '/admin/staff', path: '/admin/staff', label: 'Usuarios y Roles' },
  { id: '/superadmin/business-metrics', path: '/superadmin/business-metrics', label: 'Métricas del Negocio' },
  { id: '/superadmin/system-logs', path: '/superadmin/system-logs', label: 'Logs del Sistema' },
  { id: '/ai/providers', path: '/ai/providers', label: 'Proveedores de IA' },
];

const MODULE_IDS = new Set(NAVIGATION_MODULES.map((m) => m.id));
const ESSENTIAL_IDS = new Set(NAVIGATION_MODULES.filter((m) => m.essential).map((m) => m.id));

/** Valida y normaliza la lista de módulos ocultos recibida del cliente. */
export function validateHiddenModules(input: unknown): { hidden: string[] } | { error: string } {
  if (!Array.isArray(input)) return { error: 'hiddenModules debe ser un arreglo' };
  if (input.length > NAVIGATION_MODULES.length) return { error: 'hiddenModules excede el tamaño máximo' };
  const hidden: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string' || !MODULE_IDS.has(raw)) {
      return { error: `Módulo de navegación desconocido: ${String(raw).slice(0, 80)}` };
    }
    if (ESSENTIAL_IDS.has(raw)) {
      return { error: `El módulo ${raw} es esencial y no puede ocultarse` };
    }
    if (!hidden.includes(raw)) hidden.push(raw);
  }
  return { hidden };
}
