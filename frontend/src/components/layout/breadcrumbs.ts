export interface BreadcrumbItem {
  label: string;
  path: string;
}

const startsWith = (prefix: string) => (p: string) => p === prefix || p.startsWith(prefix + '/');

/**
 * Rutas conocidas ordenadas de más específica a menos específica.
 * El breadcrumb se construye encontrando la cadena de prefijos que aplican.
 */
const KNOWN_ROUTES: { path: string; label: string; parent?: string }[] = [
  // Raíz
  { path: '/', label: 'Resumen' },
  { path: '/my-day', label: 'Mi día' },

  // Clientes
  { path: '/clients/potentials', label: 'Clientes potenciales', parent: '/clients' },
  { path: '/clients', label: 'Clientes' },

  // Principal
  { path: '/conversations', label: 'Conversaciones' },
  { path: '/email', label: 'Correo' },
  { path: '/calendar', label: 'Calendario' },
  { path: '/analytics', label: 'Analíticas' },
  { path: '/reports', label: 'Reportes' },

  { path: '/tasks', label: 'Tareas' },
  { path: '/reminders', label: 'Recordatorios' },

  // Pipelines
  { path: '/pipeline', label: 'Embudo de ventas' },
  { path: '/leads', label: 'Leads' },

  // CRM
  { path: '/crm', label: 'CRM' },
  { path: '/sla', label: 'SLA' },
  { path: '/surveys', label: 'Encuestas' },

  // Ventas & Comercial
  { path: '/catalogs', label: 'Catálogos' },
  { path: '/orders', label: 'Pedidos' },
  { path: '/cotizaciones', label: 'Cotizaciones' },
  { path: '/promotions', label: 'Promociones' },
  { path: '/campaigns', label: 'Campañas' },

  // IA & Automatización
  { path: '/flow-manager', label: 'Constructor de Bots' },
  { path: '/flows', label: 'Constructor de Bots' },
  { path: '/message-templates', label: 'Plantillas de Mensajes' },
  { path: '/whatsapp-templates', label: 'Templates WhatsApp (Meta)' },

  // Canales & Integraciones
  { path: '/connections', label: 'Conexiones' },
  { path: '/whatsapp', label: 'WhatsApp', parent: '/connections' },
  { path: '/whatsapp-api', label: 'Cloud API', parent: '/whatsapp' },
  { path: '/whatsapp-qr', label: 'Código QR', parent: '/whatsapp' },
  { path: '/instagram-config', label: 'Instagram', parent: '/connections' },
  { path: '/tiktok-config', label: 'TikTok', parent: '/connections' },
  { path: '/telegram-config', label: 'Telegram', parent: '/connections' },
  { path: '/facebook-config', label: 'Messenger', parent: '/connections' },
  { path: '/meta/callback', label: 'Autorización de Meta', parent: '/connections' },
  { path: '/webhooks', label: 'Webhooks / API' },

  // Facturación
  { path: '/billing/plans', label: 'Planes', parent: '/billing' },
  { path: '/billing/payments', label: 'Pagos', parent: '/billing' },
  { path: '/billing/usage', label: 'Uso', parent: '/billing' },
  { path: '/billing', label: 'Facturación' },

  // Configuración / Soporte
  { path: '/settings', label: 'Ajustes' },
  { path: '/support', label: 'Atención' },
  { path: '/business-hours', label: 'Horarios de Atención' },
  { path: '/knowledge-bases', label: 'Bases de conocimiento' },
  { path: '/agents', label: 'Agentes' },
  { path: '/notifications', label: 'Notificaciones' },
  { path: '/roles-permissions', label: 'Roles y Permisos' },
  { path: '/audit-logs', label: 'Auditoría' },
  { path: '/assignment-rules', label: 'Reglas de Asignación' },

  // Admin
  { path: '/admin/organizations', label: 'Organizaciones', parent: '/admin' },
  { path: '/admin/staff', label: 'Personal', parent: '/admin' },
  { path: '/admin', label: 'Administración' },

  // Super Admin
  { path: '/superadmin/companies', label: 'Empresas', parent: '/superadmin' },
  { path: '/superadmin/business-metrics', label: 'Métricas del Negocio', parent: '/superadmin' },
  { path: '/superadmin/system-logs', label: 'Logs del Sistema', parent: '/superadmin' },
  { path: '/superadmin', label: 'Super Admin' },

  // IA
  { path: '/ai/providers', label: 'Proveedores LLM' },
];

const findEntry = (pathname: string) =>
  KNOWN_ROUTES.find((r) => r.path === '/' ? pathname === '/' : startsWith(r.path)(pathname));

const findEntryByPath = (path: string) =>
  KNOWN_ROUTES.find((r) => r.path === path);

/** Tabs de /settings (sección `?tab=`) → etiqueta visible. Mantener en sync con NAV_GROUPS en Settings.tsx */
const SETTINGS_TABS: Record<string, string> = {
  profile: 'Configuración del perfil',
  workspace: 'Configuración del espacio',
  chat: 'Configuración de chat',
  email: 'Configuración de correo',
  'business-hours': 'Horarios de atención',
  billing: 'Facturación',
  users: 'Gestión de usuarios',
  'security-profile': 'Seguridad del perfil',
  'security-workspace': 'Seguridad del espacio',
  ai: 'Configuraciones de IA',
  knowledge: 'Fuentes de conocimiento',
  integrations: 'Centro de integraciones',
  organizations: 'Organizaciones',
  'roles-permissions': 'Roles y Permisos',
  'audit-logs': 'Auditoría',
};

/**
 * Devuelve la cadena de breadcrumbs para una ruta.
 * El último elemento es la página actual (no navegable si path === pathname actual,
 * aunque se devuelve con su path para consistencia).
 */
export const getBreadcrumbs = (pathname: string, search = ''): BreadcrumbItem[] => {
  const crumbs: BreadcrumbItem[] = [];
  const seen = new Set<string>();

  const current = findEntry(pathname);
  if (!current) {
    // Ruta desconocida: intentar con el primer segmento capitalizado
    const segment = pathname.split('/').filter(Boolean)[0];
    if (!segment) return [];
    return [{ label: segment.charAt(0).toUpperCase() + segment.slice(1), path: pathname }];
  }

  // Subir por la cadena de padres
  let node: { path: string; label: string; parent?: string } | undefined = current;
  const chain: typeof KNOWN_ROUTES = [];
  while (node) {
    chain.unshift(node);
    if (!node.parent) break;
    const parentEntry = findEntryByPath(node.parent);
    if (!parentEntry || seen.has(parentEntry.path)) break;
    seen.add(parentEntry.path);
    node = parentEntry;
  }

  chain.forEach((entry) => {
    crumbs.push({ label: entry.label, path: entry.path });
  });

  // Secciones de Ajustes vía ?tab= (p.ej. /settings?tab=chat)
  if (current.path === '/settings' && search) {
    const tab = new URLSearchParams(search).get('tab');
    const tabLabel = tab ? SETTINGS_TABS[tab] : undefined;
    if (tabLabel) {
      crumbs.push({ label: tabLabel, path: pathname + search });
    }
  }

  return crumbs;
};
