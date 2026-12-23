import { MessageCircle } from 'lucide-react';
import { cn } from '../../utils/cn';
import type { Permission } from '../../types/permissions';

export const AUTH_YEAR = new Date().getFullYear();

export const AUTH_HOME_BY_ROLE: Record<string, string> = {
  super_admin: '/superadmin/companies',
  admin: '/',
  empresa: '/',
  staff: '/',
  agent: '/conversations',
};

export const ROLE_ALLOWED_PREFIXES: Record<string, string[]> = {
  super_admin: ['*'],
  admin: ['*'],
  empresa: ['*'],
  owner: ['*'],
  staff: [
    '/', '/conversations', '/email', '/calendar', '/clients', '/leads', '/support', '/agents',
    '/knowledge-base', '/knowledge-bases', '/notifications', '/settings',
    // Módulos con permisos de staff en el catálogo RBAC (I1)
    '/catalogs', '/pipeline', '/crm', '/orders', '/promotions', '/campaigns',
    '/tasks',
    '/reminders', '/cotizaciones', '/message-templates', '/whatsapp-templates',
    '/flows', '/flow-manager', '/business-hours', '/assignment-rules',
    '/analytics', '/reports', '/sla', '/my-day', '/surveys',
    '/whatsapp-qr', '/whatsapp', '/whatsapp-api', '/connections',
    '/telegram-config', '/instagram-config', '/facebook-config', '/tiktok-config',
    '/webhooks',
  ],
  agent: ['/conversations', '/my-day', '/clients', '/catalogs', '/message-templates', '/knowledge-base', '/knowledge-bases', '/notifications', '/settings', '/tasks'],
};

export const ROLE_FALLBACK: Record<string, string> = {
  agent: '/conversations',
  staff: '/',
  admin: '/',
  empresa: '/',
  owner: '/',
  super_admin: '/superadmin/companies',
};

/**
 * Permiso de lectura requerido por ruta (prefijo más largo gana).
 * Las rutas no listadas aquí se rigen solo por ROLE_ALLOWED_PREFIXES.
 * El backend sigue siendo la autoridad: esto solo mejora la UX.
 */
export const ROUTE_PERMISSIONS: Array<[string, Permission]> = [
  ['/clients/potentials', 'leads.read'],
  ['/clients', 'contacts.read'],
  ['/conversations', 'conversations.read'],
  ['/catalogs', 'catalogs.read'],
  ['/leads', 'leads.read'],
  ['/flows', 'automations.read'],
  ['/flow-manager', 'automations.read'],
  ['/business-hours', 'automations.read'],
  ['/analytics', 'reports.read'],
  ['/reports', 'reports.read'],
  ['/billing', 'billing.read'],
  ['/crm', 'crm.read'],
  ['/pipeline', 'crm.read'],
  ['/tasks', 'tasks.read'],
  ['/calendar', 'calendar.read'],
  ['/orders', 'orders.read'],
  ['/promotions', 'promotions.read'],
  ['/campaigns', 'campaigns.read'],
  ['/reminders', 'reminders.read'],
  ['/cotizaciones', 'quotes.read'],
  ['/message-templates', 'templates.read'],
  ['/whatsapp-templates', 'integrations.read'],
  ['/whatsapp-qr', 'integrations.read'],
  ['/whatsapp-api', 'integrations.read'],
  ['/whatsapp', 'integrations.read'],
  ['/connections', 'integrations.read'],
  ['/telegram-config', 'integrations.read'],
  ['/instagram-config', 'integrations.read'],
  ['/facebook-config', 'integrations.read'],
  ['/tiktok-config', 'integrations.read'],
  ['/meta/callback', 'integrations.manage'],
  ['/webhooks', 'integrations.read'],
  ['/knowledge-bases', 'knowledge.read'],
  ['/knowledge-base', 'knowledge.read'],
  ['/assignment-rules', 'conversations.assign'],
  ['/sla', 'sla.read'],
  ['/surveys', 'reports.read'],
  ['/my-day', 'conversations.read'],
  ['/agents', 'team.read'],
  ['/support', 'conversations.read'],
  ['/notifications', 'notifications.read'],
  ['/ai/providers', 'ai.use'],
  ['/roles-permissions', 'team.read'],
  ['/audit-logs', 'settings.manage'],
  ['/admin/staff', 'platform.manage'],
  ['/admin/organizations', 'platform.manage'],
  ['/superadmin', 'platform.manage'],
];

/** Devuelve el permiso de lectura requerido para una ruta, o null si no aplica. */
export const getRoutePermission = (pathname: string): Permission | null => {
  let match: [string, Permission] | null = null;
  for (const entry of ROUTE_PERMISSIONS) {
    if (pathname === entry[0] || pathname.startsWith(`${entry[0]}/`)) {
      if (!match || entry[0].length > match[0].length) match = entry;
    }
  }
  return match ? match[1] : null;
};

export const hasRouteAccess = (role: string, pathname: string): boolean => {
  const prefixes = ROLE_ALLOWED_PREFIXES[role] || [];
  if (prefixes.includes('*')) {
    // Solo super_admin accede a la consola de plataforma; el resto de roles
    // con '*' (admin, empresa, owner) se limita a su organización.
    if (pathname.startsWith('/superadmin')) return role === 'super_admin';
    return true;
  }
  if (pathname === '/') return prefixes.includes('/');
  const pathSegments = pathname.split('/').filter(Boolean);
  return prefixes.some((prefix) => {
    const prefixSegments = prefix.split('/').filter(Boolean);
    if (prefixSegments.length === 0) return false;
    return prefixSegments.every((segment, index) => pathSegments[index] === segment);
  });
};

export const REMEMBER_EMAIL_KEY = 'sparkbot:remember-email';

export const AuthLogoMark = ({ className }: { className?: string }) => (
  <div
    className={cn(
      'relative flex h-10 w-10 items-center justify-center rounded-[13px] bg-[linear-gradient(140deg,#3750f0_0%,#5b5bf7_55%,#7c5cff_100%)] text-white',
      'shadow-[0_10px_24px_-10px_rgba(55,80,240,0.9)]',
      className
    )}
  >
    <span aria-hidden className="absolute inset-0 rounded-[13px] ring-1 ring-inset ring-white/25" />
    <MessageCircle className="h-[52%] w-[52%]" />
  </div>
);

export const AuthLogo = ({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) => (
  <div className="flex items-center gap-2.5">
    <AuthLogoMark
      className={compact ? 'h-9 w-9 rounded-[11px] [@media(max-height:700px)]:h-6 [@media(max-height:700px)]:w-6 [@media(max-height:700px)]:rounded-[7px]' : undefined}
    />
    <div className="leading-tight">
      <p
        className={cn(
          'font-semibold tracking-[-0.01em]',
          compact ? 'text-[15px] [@media(max-height:700px)]:text-[13px]' : 'text-[16.5px]',
          dark ? 'text-white' : 'text-slate-900'
        )}
      >
        SparkBot
      </p>
      {!compact && (
        <p className={cn('text-[9px] font-medium uppercase tracking-[0.24em]', dark ? 'text-white/35' : 'text-slate-400')}>
          Suite multicanal
        </p>
      )}
    </div>
  </div>
);
