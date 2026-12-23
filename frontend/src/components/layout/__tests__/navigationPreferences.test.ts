import { describe, expect, it, vi } from 'vitest';
import { applyHiddenModules, type SidebarMenuGroup } from '../sidebarVisibility';
import type { Permission } from '../../../types/permissions';

// Sidebar.tsx se mockea para no arrastrar todo el árbol de UI al test;
// buildNavigationCatalog acepta `groups` explícito de todas formas.
vi.mock('../Sidebar', () => ({ sidebarGroups: [] }));

import { buildNavigationCatalog, ESSENTIAL_NAV_MODULES } from '../navigationCatalog';

const GROUPS: SidebarMenuGroup[] = [
  {
    id: 'principal',
    items: [
      { path: '/', permission: 'dashboard.read' },
      { path: '/conversations', permission: 'conversations.read' },
      { path: '/analytics', permission: 'reports.read' },
    ],
  },
  {
    id: 'crm',
    items: [
      { path: '/clients', permission: 'contacts.read' },
      { path: '/tasks', permission: 'tasks.read' },
    ],
  },
  {
    id: 'superadmin',
    roles: ['super_admin'],
    items: [{ path: '/superadmin/companies', permission: 'platform.manage' }],
  },
];

// Los ítems del test no tienen icon/label reales; el catálogo solo los propaga.
const GROUPS_WITH_META = GROUPS.map((g) => ({
  ...g,
  name: g.id,
  icon: () => null,
  items: g.items.map((i) => ({ ...i, icon: () => null, label: i.path })),
}));

const canWith = (perms: Permission[]) => (p: Permission) => perms.includes(p);
const ALL_PERMS = [
  'dashboard.read', 'conversations.read', 'reports.read',
  'contacts.read', 'tasks.read', 'platform.manage',
] as Permission[];

describe('applyHiddenModules (H4.5)', () => {
  const groups = [
    { id: 'a', items: [{ path: '/x' }, { path: '/y' }] },
    { id: 'b', items: [{ path: '/z' }] },
  ];

  it('oculta ítems por path y elimina grupos vacíos', () => {
    const result = applyHiddenModules(groups, new Set(['/y', '/z']));
    expect(result).toHaveLength(1);
    expect(result[0].items.map((i) => i.path)).toEqual(['/x']);
  });

  it('no modifica grupos cuando el set está vacío', () => {
    const result = applyHiddenModules(groups, new Set());
    expect(result.flatMap((g) => g.items.map((i) => i.path))).toEqual(['/x', '/y', '/z']);
  });

  it('nunca re-habilita ítems: solo filtra', () => {
    const result = applyHiddenModules(groups, new Set(['/no-existe']));
    expect(result).toHaveLength(2);
  });
});

describe('buildNavigationCatalog (H4.5)', () => {
  it('agrupa por categoría y marca Dashboard como esencial', () => {
    const catalog = buildNavigationCatalog(GROUPS_WITH_META as any, 'admin', canWith(ALL_PERMS));
    const all = catalog.flatMap((c) => c.modules);
    const dashboard = all.find((m) => m.id === '/');
    expect(dashboard?.essential).toBe(true);
    expect(ESSENTIAL_NAV_MODULES.has('/')).toBe(true);
    const analytics = all.find((m) => m.id === '/analytics');
    expect(analytics?.category).toBe('Analítica'); // override por ítem
  });

  it('marca como no autorizados los ítems sin permiso, sin ocultarlos del catálogo', () => {
    const catalog = buildNavigationCatalog(GROUPS_WITH_META as any, 'admin', canWith(['dashboard.read' as Permission]));
    const all = catalog.flatMap((c) => c.modules);
    expect(all.find((m) => m.id === '/conversations')?.authorized).toBe(false);
    expect(all.find((m) => m.id === '/')?.authorized).toBe(true);
  });

  it('excluye grupos con restricción de rol para otros roles', () => {
    const agentCatalog = buildNavigationCatalog(GROUPS_WITH_META as any, 'agent', canWith(ALL_PERMS));
    const ids = agentCatalog.flatMap((c) => c.modules.map((m) => m.id));
    expect(ids).not.toContain('/superadmin/companies');
    const adminCatalog = buildNavigationCatalog(GROUPS_WITH_META as any, 'super_admin', canWith(ALL_PERMS));
    expect(adminCatalog.flatMap((c) => c.modules.map((m) => m.id))).toContain('/superadmin/companies');
  });

  it('cada módulo del catálogo usa su path como id (igual que el backend)', () => {
    const catalog = buildNavigationCatalog(GROUPS_WITH_META as any, 'admin', canWith(ALL_PERMS));
    for (const mod of catalog.flatMap((c) => c.modules)) {
      expect(mod.id).toBe(mod.path);
      expect(mod.id.startsWith('/')).toBe(true);
    }
  });
});
