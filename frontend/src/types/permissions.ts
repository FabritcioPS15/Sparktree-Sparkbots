// Espejo del catálogo de permisos del backend (backend/src/access/catalog.ts).
// Mantener sincronizado: el backend deriva `access.permissions` del rol en
// cada login / cambio de organización, y la UI solo debe ocultar/mostrar
// acciones — la autorización real siempre ocurre en el servidor.

export type Permission =
  | 'dashboard.read'
  | 'conversations.read'
  | 'conversations.respond'
  | 'conversations.assign'
  | 'conversations.transfer'
  | 'contacts.read'
  | 'contacts.create'
  | 'contacts.update'
  | 'contacts.delete'
  | 'leads.read'
  | 'leads.update'
  | 'leads.assign'
  | 'crm.read'
  | 'crm.manage'
  | 'tasks.read'
  | 'tasks.manage'
  | 'tasks.assign'
  | 'catalogs.read'
  | 'catalogs.manage'
  | 'orders.read'
  | 'orders.manage'
  | 'quotes.read'
  | 'quotes.manage'
  | 'promotions.read'
  | 'promotions.manage'
  | 'campaigns.read'
  | 'campaigns.manage'
  | 'reminders.read'
  | 'reminders.manage'
  | 'templates.read'
  | 'templates.manage'
  | 'calendar.read'
  | 'calendar.manage'
  | 'pipelines.read'
  | 'pipelines.manage'
  | 'automations.read'
  | 'automations.create'
  | 'automations.update'
  | 'automations.delete'
  | 'automations.execute'
  | 'ai.use'
  | 'ai.configure'
  | 'integrations.read'
  | 'integrations.manage'
  | 'knowledge.read'
  | 'knowledge.manage'
  | 'team.read'
  | 'team.manage'
  | 'billing.read'
  | 'billing.manage'
  | 'settings.read'
  | 'settings.profile.read'
  | 'settings.profile.update'
  | 'settings.manage'
  | 'notifications.read'
  | 'notifications.manage'
  | 'reports.read'
  | 'reports.advanced'
  | 'sla.read'
  | 'sla.manage'
  | 'platform.manage';

export const PERMISSIONS: readonly Permission[] = [
  'dashboard.read',
  'conversations.read',
  'conversations.respond',
  'conversations.assign',
  'conversations.transfer',
  'contacts.read',
  'contacts.create',
  'contacts.update',
  'contacts.delete',
  'leads.read',
  'leads.update',
  'leads.assign',
  'crm.read',
  'crm.manage',
  'tasks.read',
  'tasks.manage',
  'tasks.assign',
  'catalogs.read',
  'catalogs.manage',
  'orders.read',
  'orders.manage',
  'quotes.read',
  'quotes.manage',
  'promotions.read',
  'promotions.manage',
  'campaigns.read',
  'campaigns.manage',
  'reminders.read',
  'reminders.manage',
  'templates.read',
  'templates.manage',
  'calendar.read',
  'calendar.manage',
  'pipelines.read',
  'pipelines.manage',
  'automations.read',
  'automations.create',
  'automations.update',
  'automations.delete',
  'automations.execute',
  'ai.use',
  'ai.configure',
  'integrations.read',
  'integrations.manage',
  'knowledge.read',
  'knowledge.manage',
  'team.read',
  'team.manage',
  'billing.read',
  'billing.manage',
  'settings.read',
  'settings.profile.read',
  'settings.profile.update',
  'settings.manage',
  'notifications.read',
  'notifications.manage',
  'reports.read',
  'reports.advanced',
  'sla.read',
  'sla.manage',
  'platform.manage',
];

// Mapeo orientativo permiso → módulo de UI, para aplicar <Can>/can() de forma
// consistente. El backend sigue siendo la autoridad final.
export const PERMISSION_MODULES = {
  crm: ['crm.read', 'crm.manage'],
  tasks: ['tasks.read', 'tasks.manage', 'tasks.assign'],
  catalogs: ['catalogs.read', 'catalogs.manage'],
  orders: ['orders.read', 'orders.manage'],
  quotes: ['quotes.read', 'quotes.manage'],
  promotions: ['promotions.read', 'promotions.manage'],
  campaigns: ['campaigns.read', 'campaigns.manage'],
  reminders: ['reminders.read', 'reminders.manage'],
  templates: ['templates.read', 'templates.manage'],
  calendar: ['calendar.read', 'calendar.manage'],
  pipelines: ['pipelines.read', 'pipelines.manage'],
  contacts: ['contacts.read', 'contacts.create', 'contacts.update', 'contacts.delete'],
  leads: ['leads.read', 'leads.update', 'leads.assign'],
  conversations: ['conversations.read', 'conversations.respond', 'conversations.assign', 'conversations.transfer'],
  automations: ['automations.read', 'automations.create', 'automations.update', 'automations.delete', 'automations.execute'],
  knowledge: ['knowledge.read', 'knowledge.manage'],
  ai: ['ai.use', 'ai.configure'],
  integrations: ['integrations.read', 'integrations.manage'],
  team: ['team.read', 'team.manage'],
  billing: ['billing.read', 'billing.manage'],
  settings: ['settings.read', 'settings.manage'],
  notifications: ['notifications.read', 'notifications.manage'],
  reports: ['reports.read', 'reports.advanced'],
  sla: ['sla.read', 'sla.manage'],
  platform: ['platform.manage'],
} as const;
