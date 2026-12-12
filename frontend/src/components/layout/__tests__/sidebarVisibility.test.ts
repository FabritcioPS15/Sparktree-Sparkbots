import { describe, expect, it } from 'vitest';
import { filterSidebarGroups, type SidebarMenuGroup } from '../sidebarVisibility';
import type { Permission } from '../../../types/permissions';

// Réplica de las rutas/permisos reales del Sidebar (componentes omitidos).
const GROUPS: SidebarMenuGroup[] = [
  {
    id: 'principal',
    items: [
      { path: '/', permission: 'dashboard.read' },
      { path: '/conversations', permission: 'conversations.read' },
      { path: '/email', permission: 'settings.read' },
      { path: '/calendar', permission: 'calendar.read' },
      { path: '/analytics', permission: 'reports.read' },
    ],
  },
  {
    id: 'crm',
    items: [
      { path: '/clients', permission: 'contacts.read' },
      { path: '/clients/potentials', permission: 'leads.read' },
      { path: '/reminders', permission: 'reminders.read' },
    ],
  },
  {
    id: 'sales',
    items: [
      { path: '/catalogs', permission: 'catalogs.read' },
      { path: '/orders', permission: 'orders.read' },
      { path: '/campaigns', permission: 'campaigns.read' },
    ],
  },
  {
    id: 'automation',
    items: [
      { path: '/flow-manager', permission: 'automations.read' },
      { path: '/message-templates', permission: 'templates.read' },
      { path: '/whatsapp-templates', permission: 'integrations.read' },
    ],
  },
  {
    id: 'channels',
    items: [
      { path: '/connections', permission: 'integrations.read' },
      { path: '/webhooks', permission: 'integrations.read' },
    ],
  },
  {
    id: 'superadmin',
    roles: ['super_admin'],
    items: [
      { path: '/superadmin/companies', permission: 'platform.manage' },
    ],
  },
];

const canWith = (perms: Permission[]) => (p: Permission) => perms.includes(p);
const pathsOf = (groups: SidebarMenuGroup[]) => groups.flatMap((g) => g.items.map((i) => i.path));

describe('filterSidebarGroups', () => {
  it('super_admin ve todos los grupos e ítems', () => {
    const perms = [
      'dashboard.read', 'conversations.read', 'settings.read', 'calendar.read', 'reports.read',
      'contacts.read', 'leads.read', 'reminders.read', 'catalogs.read', 'orders.read',
      'campaigns.read', 'automations.read', 'templates.read', 'integrations.read',
      'platform.manage',
    ] as Permission[];
    const result = filterSidebarGroups(GROUPS, 'super_admin', canWith(perms));
    expect(result.map((g) => g.id)).toContain('superadmin');
    expect(pathsOf(result)).toContain('/superadmin/companies');
    expect(pathsOf(result)).toHaveLength(17);
  });

  it('admin de organización no ve el grupo Super Admin', () => {
    const perms = [
      'dashboard.read', 'conversations.read', 'settings.read', 'calendar.read', 'reports.read',
      'contacts.read', 'leads.read', 'reminders.read', 'catalogs.read', 'orders.read',
      'campaigns.read', 'automations.read', 'templates.read', 'integrations.read',
      'platform.manage', // ni siquiera con el permiso, el grupo es roles:['super_admin']
    ] as Permission[];
    const result = filterSidebarGroups(GROUPS, 'admin', canWith(perms));
    expect(result.map((g) => g.id)).not.toContain('superadmin');
    expect(pathsOf(result)).not.toContain('/superadmin/companies');
  });

  it('agent ve solo inbox, clientes, catálogos, plantillas y knowledge', () => {
    // agent tiene integrations.read/dashboard.read en catálogo pero NO
    // acceso de ruta a esas secciones: el filtro por prefijo las oculta.
    const perms = [
      'dashboard.read', 'conversations.read', 'contacts.read', 'catalogs.read',
      'templates.read', 'integrations.read', 'notifications.read',
    ] as Permission[];
    const result = filterSidebarGroups(GROUPS, 'agent', canWith(perms));
    const paths = pathsOf(result);
    expect(paths).toContain('/conversations');
    expect(paths).toContain('/clients');
    expect(paths).toContain('/catalogs');
    expect(paths).toContain('/message-templates');
    // Sin acceso de ruta pese a tener el permiso:
    expect(paths).not.toContain('/');
    expect(paths).not.toContain('/email');
    expect(paths).not.toContain('/analytics');
    expect(paths).not.toContain('/whatsapp-templates');
    expect(paths).not.toContain('/connections');
    expect(paths).not.toContain('/webhooks');
    expect(paths).not.toContain('/campaigns');
    expect(paths).not.toContain('/flow-manager');
  });

  it('staff ve módulos operativos pero no plataforma', () => {
    const perms = [
      'dashboard.read', 'conversations.read', 'settings.read', 'calendar.read', 'reports.read',
      'contacts.read', 'leads.read', 'reminders.read', 'catalogs.read', 'orders.read',
      'campaigns.read', 'automations.read', 'templates.read', 'integrations.read',
    ] as Permission[];
    const result = filterSidebarGroups(GROUPS, 'staff', canWith(perms));
    const paths = pathsOf(result);
    expect(paths).toContain('/campaigns');
    expect(paths).toContain('/connections');
    expect(paths).toContain('/flow-manager');
    expect(paths).not.toContain('/superadmin/companies');
  });

  it('sin permisos no hay items (default-deny)', () => {
    const result = filterSidebarGroups(GROUPS, 'admin', canWith([]));
    expect(result).toHaveLength(0);
  });

  it('grupos que quedan vacíos se eliminan', () => {
    const result = filterSidebarGroups(GROUPS, 'agent', canWith(['conversations.read' as Permission]));
    // agent con solo conversations.read: principal muestra solo /conversations;
    // el resto de grupos queda vacío y desaparece.
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('principal');
    expect(result[0].items.map((i) => i.path)).toEqual(['/conversations']);
  });
});
