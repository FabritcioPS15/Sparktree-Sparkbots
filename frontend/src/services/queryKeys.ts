// Query Keys centralizadas por dominio.
// TODA clave incluye el organizationId activo (tenant) como segundo segmento:
//   ['tenant', <orgId>, <dominio>, ...params]
// Así dos organizaciones nunca comparten caché y un cambio de tenant separa
// los datos automáticamente. Además, AuthContext limpia la caché completa al
// cambiar de organización como segunda barrera.

export type OrgId = string | null | undefined;

export const tenantKey = (orgId: OrgId, ...parts: readonly unknown[]) =>
  ['tenant', orgId ?? 'anonymous', ...parts] as const;

export const queryKeys = {
  dashboard: {
    analytics: (orgId: OrgId, range: string) => tenantKey(orgId, 'dashboard', 'analytics', range),
    legacy: (orgId: OrgId) => tenantKey(orgId, 'dashboard', 'legacy'),
    crm: (orgId: OrgId) => tenantKey(orgId, 'dashboard', 'crm'),
    orders: (orgId: OrgId) => tenantKey(orgId, 'dashboard', 'orders'),
    quotes: (orgId: OrgId) => tenantKey(orgId, 'dashboard', 'quotes'),
    promotions: (orgId: OrgId) => tenantKey(orgId, 'dashboard', 'promotions'),
    calendar: (orgId: OrgId) => tenantKey(orgId, 'dashboard', 'calendar'),
    reminders: (orgId: OrgId) => tenantKey(orgId, 'dashboard', 'reminders'),
    modules: (orgId: OrgId) => tenantKey(orgId, 'dashboard', 'modules'),
  },
  analytics: {
    full: (orgId: OrgId, channel?: string) => tenantKey(orgId, 'analytics', 'full', channel ?? 'all'),
  },
  reports: {
    data: (orgId: OrgId, type: string, from: string, to: string) => tenantKey(orgId, 'reports', type, from, to),
  },
  crm: {
    clients: (orgId: OrgId) => tenantKey(orgId, 'crm', 'clients'),
    // V6 — página server-side del directorio (sin filtros cliente).
    clientsPage: (orgId: OrgId, params?: unknown) => tenantKey(orgId, 'crm', 'clients-page', params ?? null),
    leads: (orgId: OrgId) => tenantKey(orgId, 'crm', 'leads'),
    leadSummary: (orgId: OrgId) => tenantKey(orgId, 'crm', 'lead-summary'),
    deals: (orgId: OrgId) => tenantKey(orgId, 'crm', 'deals'),
    pipeline: (orgId: OrgId) => tenantKey(orgId, 'crm', 'pipeline'),
  },
  orders: {
    list: (orgId: OrgId) => tenantKey(orgId, 'orders', 'list'),
  },
  calendar: {
    events: (orgId: OrgId) => tenantKey(orgId, 'calendar', 'events'),
  },
  promotions: {
    list: (orgId: OrgId) => tenantKey(orgId, 'promotions', 'list'),
  },
  businessHours: {
    list: (orgId: OrgId) => tenantKey(orgId, 'businessHours', 'list'),
  },
  assignment: {
    agents: (orgId: OrgId) => tenantKey(orgId, 'assignment', 'agents'),
    rules: (orgId: OrgId) => tenantKey(orgId, 'assignment', 'rules'),
    departments: (orgId: OrgId) => tenantKey(orgId, 'assignment', 'departments'),
    history: (orgId: OrgId, params?: unknown) => tenantKey(orgId, 'assignment', 'history', params ?? null),
  },
  sla: {
    policies: (orgId: OrgId, includeInactive?: boolean) => tenantKey(orgId, 'sla', 'policies', includeInactive ?? false),
    states: (orgId: OrgId, ids?: string[]) => tenantKey(orgId, 'sla', 'states', ids ?? 'all'),
    summary: (orgId: OrgId, filters?: unknown) => tenantKey(orgId, 'sla', 'summary', filters ?? null),
    compliance: (orgId: OrgId, days?: number, filters?: unknown) => tenantKey(orgId, 'sla', 'compliance', days ?? 30, filters ?? null),
    breakdown: (orgId: OrgId, groupBy?: string, filters?: unknown) => tenantKey(orgId, 'sla', 'breakdown', groupBy ?? 'agent', filters ?? null),
    attention: (orgId: OrgId, filters?: unknown) => tenantKey(orgId, 'sla', 'attention', filters ?? null),
    intervals: (orgId: OrgId) => tenantKey(orgId, 'sla', 'intervals'),
    exceptions: (orgId: OrgId) => tenantKey(orgId, 'sla', 'exceptions'),
    schedule: (orgId: OrgId) => tenantKey(orgId, 'sla', 'schedule'),
  },
  workQueue: {
    mine: (orgId: OrgId) => tenantKey(orgId, 'workQueue', 'mine'),
  },
  surveys: {
    list: (orgId: OrgId, params?: unknown) => tenantKey(orgId, 'surveys', 'list', params ?? null),
    stats: (orgId: OrgId, days?: number) => tenantKey(orgId, 'surveys', 'stats', days ?? 30),
  },
  aiAssistant: {
    status: (orgId: OrgId) => tenantKey(orgId, 'aiAssistant', 'status'),
    autoReply: (orgId: OrgId, conversationId: string) => tenantKey(orgId, 'aiAssistant', 'autoReply', conversationId),
    prompt: (orgId: OrgId) => tenantKey(orgId, 'aiAssistant', 'prompt'),
  },
  conversations: {
    list: (orgId: OrgId, params?: unknown) => tenantKey(orgId, 'conversations', 'list', params ?? null),
    detail: (orgId: OrgId, id: string) => tenantKey(orgId, 'conversations', 'detail', id),
    contacts: (orgId: OrgId, search?: string) => tenantKey(orgId, 'conversations', 'contacts', search ?? ''),
    messages: (orgId: OrgId, id: string) => tenantKey(orgId, 'conversations', 'messages', id),
    searchContacts: (orgId: OrgId, q: string) => tenantKey(orgId, 'conversations', 'search-contacts', q),
    searchAll: (orgId: OrgId, q: string) => tenantKey(orgId, 'conversations', 'search-all', q),
    searchGlobal: (orgId: OrgId, q: string) => tenantKey(orgId, 'conversations', 'search-global', q),
    pendingCount: (orgId: OrgId) => tenantKey(orgId, 'conversations', 'pending-count'),
  },
  templates: {
    list: (orgId: OrgId, category?: string) => tenantKey(orgId, 'templates', 'list', category ?? 'all'),
    stats: (orgId: OrgId) => tenantKey(orgId, 'templates', 'stats'),
  },
  knowledge: {
    bases: (orgId: OrgId) => tenantKey(orgId, 'knowledge', 'bases'),
    documents: (orgId: OrgId, baseId: string) => tenantKey(orgId, 'knowledge', 'documents', baseId),
  },
  catalogs: {
    list: (orgId: OrgId) => tenantKey(orgId, 'catalogs', 'list'),
  },
  quotes: {
    list: (orgId: OrgId) => tenantKey(orgId, 'quotes', 'list'),
  },
  reminders: {
    list: (orgId: OrgId) => tenantKey(orgId, 'reminders', 'list'),
  },
  tasks: {
    list: (orgId: OrgId, filters?: unknown) => tenantKey(orgId, 'tasks', 'list', filters ?? null),
    mine: (orgId: OrgId, filters?: unknown) => tenantKey(orgId, 'tasks', 'mine', filters ?? null),
    detail: (orgId: OrgId, id: string) => tenantKey(orgId, 'tasks', 'detail', id),
  },
  activities: {
    list: (orgId: OrgId, filters?: unknown) => tenantKey(orgId, 'activities', 'list', filters ?? null),
  },
  internalNotes: {
    list: (orgId: OrgId, entityType: string, entityId: string) =>
      tenantKey(orgId, 'internal-notes', 'list', entityType, entityId),
    members: (orgId: OrgId) => tenantKey(orgId, 'internal-notes', 'members'),
  },
  campaigns: {
    list: (orgId: OrgId) => tenantKey(orgId, 'campaigns', 'list'),
  },
  billing: {
    plans: (orgId: OrgId) => tenantKey(orgId, 'billing', 'plans'),
    subscription: (orgId: OrgId, tenantId: string) => tenantKey(orgId, 'billing', 'subscription', tenantId),
    invoices: (orgId: OrgId, tenantId: string) => tenantKey(orgId, 'billing', 'invoices', tenantId),
    usage: (orgId: OrgId, tenantId: string) => tenantKey(orgId, 'billing', 'usage', tenantId),
    paymentMethods: (orgId: OrgId, tenantId: string) => tenantKey(orgId, 'billing', 'payment-methods', tenantId),
  },
  notifications: {
    list: (orgId: OrgId, filters?: unknown) => tenantKey(orgId, 'notifications', 'list', filters ?? null),
    preferences: (orgId: OrgId) => tenantKey(orgId, 'notifications', 'preferences'),
  },
  navigationPreferences: {
    // V5: la caché se separa por organización Y usuario (mismo user.id en
    // dos empresas no comparte preferencias).
    get: (orgId: OrgId, userId?: string | null) => tenantKey(orgId, 'navigation-preferences', userId ?? 'anonymous'),
  },
  announcements: {
    current: (orgId: OrgId) => tenantKey(orgId, 'announcements', 'current'),
  },
  flows: {
    list: (orgId: OrgId) => tenantKey(orgId, 'flows', 'list'),
    workflows: (orgId: OrgId) => tenantKey(orgId, 'flows', 'workflows'),
  },
  whatsapp: {
    lines: (orgId: OrgId) => tenantKey(orgId, 'whatsapp', 'lines'),
  },
  channels: {
    qrStatus: (orgId: OrgId) => tenantKey(orgId, 'channels', 'qr-status'),
    platformConnections: (orgId: OrgId) => tenantKey(orgId, 'channels', 'platform-connections'),
    whatsappCloud: (orgId: OrgId) => tenantKey(orgId, 'channels', 'whatsapp-cloud'),
    waTemplates: (orgId: OrgId, connectionId: string) => tenantKey(orgId, 'channels', 'wa-templates', connectionId),
  },
  users: {
    team: (orgId: OrgId) => tenantKey(orgId, 'users', 'team'),
    auditLogs: (orgId: OrgId, params?: unknown) => tenantKey(orgId, 'users', 'audit-logs', params ?? null),
  },
  ai: {
    providers: () => ['platform', 'ai', 'providers'] as const,
  },
  settings: {
    org: (orgId: OrgId) => tenantKey(orgId, 'settings', 'organization'),
    branding: (orgId: OrgId) => tenantKey(orgId, 'settings', 'branding'),
    members: (orgId: OrgId) => tenantKey(orgId, 'settings', 'members'),
  },
  organizations: {
    list: (orgId: OrgId) => tenantKey(orgId, 'organizations', 'list'),
    admin: (orgId: OrgId) => tenantKey(orgId, 'organizations', 'admin'),
    adminProfile: (orgId: OrgId, companyId: string) => tenantKey(orgId, 'organizations', 'admin-profile', companyId),
    businessProfile: (orgId: OrgId) => tenantKey(orgId, 'organizations', 'business-profile'),
  },
} as const;
