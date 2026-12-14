export type AppRole = 'super_admin' | 'admin' | 'staff' | 'agent';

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

const STAFF_PERMISSIONS: Permission[] = [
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
  'automations.execute',
  'ai.use',
  'integrations.read',
  'knowledge.read',
  'knowledge.manage',
  'team.read',
  'settings.read',
  'settings.profile.read',
  'settings.profile.update',
  'notifications.read',
  'reports.read',
  'sla.read',
];

const AGENT_PERMISSIONS: Permission[] = [
  'dashboard.read',
  'conversations.read',
  'conversations.respond',
  'contacts.read',
  'contacts.update',
  'knowledge.read',
  // integrations.read: el inbox necesita el estado de conexiones
  // (ConnectionsContext consulta /platform/connections y /qr/status).
  'integrations.read',
  'catalogs.read',
  'templates.read',
  'tasks.read',
  'tasks.manage',
  'settings.profile.read',
  'settings.profile.update',
  'notifications.read',
];

// admin/empresa/owner administran su organización pero no la plataforma:
// 'platform.manage' queda reservado a super_admin.
const ADMIN_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter(
  (permission) => permission !== 'platform.manage'
);

export const ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  super_admin: PERMISSIONS,
  admin: ADMIN_PERMISSIONS,
  staff: STAFF_PERMISSIONS,
  agent: AGENT_PERMISSIONS,
};

const ROLE_ALIASES: Record<string, AppRole> = {
  super_admin: 'super_admin',
  admin: 'admin',
  owner: 'admin',
  empresa: 'admin',
  staff: 'staff',
  agent: 'agent',
  agente: 'agent',
  viewer: 'agent',
};

export function normalizeRole(role?: string | null): AppRole {
  if (!role) return 'agent';
  return ROLE_ALIASES[role.toLowerCase()] || 'agent';
}

export function getRolePermissions(role?: string | null): Permission[] {
  return [...ROLE_PERMISSIONS[normalizeRole(role)]];
}

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  return getRolePermissions(role).includes(permission);
}
