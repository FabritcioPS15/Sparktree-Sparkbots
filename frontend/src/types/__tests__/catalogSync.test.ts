import { describe, expect, it } from 'vitest';
// El catálogo backend es TypeScript puro (sin dependencias de runtime),
// por lo que puede importarse directamente para detectar drift.
import {
  PERMISSIONS as BACKEND_PERMISSIONS,
  ROLE_PERMISSIONS,
  getRolePermissions,
  normalizeRole,
} from '../../../../backend/src/access/catalog';
import { PERMISSIONS as FRONTEND_PERMISSIONS } from '../permissions';

describe('Sincronía catálogo frontend ↔ backend', () => {
  it('la lista de permisos del frontend es idéntica a la del backend', () => {
    expect([...FRONTEND_PERMISSIONS].sort()).toEqual([...BACKEND_PERMISSIONS].sort());
  });

  it('platform.manage solo existe para super_admin', () => {
    for (const role of ['admin', 'empresa', 'owner', 'staff', 'agent'] as const) {
      expect(getRolePermissions(role)).not.toContain('platform.manage');
    }
    expect(getRolePermissions('super_admin')).toContain('platform.manage');
  });

  it('admin/empresa/owner comparten el mismo set (admin = todo menos platform.manage)', () => {
    const adminPerms = [...getRolePermissions('admin')].sort();
    expect([...getRolePermissions('empresa')].sort()).toEqual(adminPerms);
    expect([...getRolePermissions('owner')].sort()).toEqual(adminPerms);
    expect(adminPerms).not.toContain('platform.manage');
    expect(adminPerms.length).toBe(BACKEND_PERMISSIONS.length - 1);
  });

  it('agent tiene un set restringido (sin manage de módulos comerciales)', () => {
    const agentPerms = getRolePermissions('agent');
    expect(agentPerms).toContain('conversations.read');
    expect(agentPerms).toContain('conversations.respond');
    for (const forbidden of [
      'campaigns.manage', 'orders.manage', 'quotes.manage', 'catalogs.manage',
      'team.manage', 'billing.manage', 'settings.manage', 'platform.manage',
      'conversations.assign', 'crm.manage',
    ]) {
      expect(agentPerms).not.toContain(forbidden as any);
    }
  });

  it('staff no tiene permisos de gestión de plataforma ni billing', () => {
    const staffPerms = getRolePermissions('staff');
    for (const forbidden of ['platform.manage', 'billing.manage', 'team.manage', 'settings.manage', 'integrations.manage', 'ai.configure']) {
      expect(staffPerms).not.toContain(forbidden as any);
    }
    // staff sí tiene lectura de la mayoría de módulos
    expect(staffPerms).toContain('campaigns.read');
    expect(staffPerms).toContain('integrations.read');
  });

  it('normalizeRole mapea aliases correctamente', () => {
    expect(normalizeRole('empresa')).toBe('admin');
    expect(normalizeRole('owner')).toBe('admin');
    expect(normalizeRole('agente')).toBe('agent');
    expect(normalizeRole('viewer')).toBe('agent');
    expect(normalizeRole('SUPER_ADMIN')).toBe('super_admin');
    expect(normalizeRole(undefined)).toBe('agent');
    expect(normalizeRole('desconocido')).toBe('agent');
  });

  it('todo permiso de ROLE_PERMISSIONS existe en el catálogo', () => {
    const catalog = new Set<string>(BACKEND_PERMISSIONS);
    for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
      for (const p of perms) {
        expect(catalog.has(p), `${role} tiene permiso fuera del catálogo: ${p}`).toBe(true);
      }
    }
  });
});
