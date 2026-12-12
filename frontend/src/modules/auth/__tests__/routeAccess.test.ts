import { describe, expect, it } from 'vitest';
import { getRoutePermission, hasRouteAccess } from '../constants';

describe('hasRouteAccess', () => {
  it('super_admin accede a todas las rutas, incluidas las de plataforma', () => {
    expect(hasRouteAccess('super_admin', '/superadmin/companies')).toBe(true);
    expect(hasRouteAccess('super_admin', '/admin/staff')).toBe(true);
    expect(hasRouteAccess('super_admin', '/campaigns')).toBe(true);
  });

  it('admin/empresa/owner no pueden entrar a /superadmin por prefijo "*"', () => {
    for (const role of ['admin', 'empresa', 'owner']) {
      expect(hasRouteAccess(role, '/campaigns')).toBe(true);
      expect(hasRouteAccess(role, '/admin/staff')).toBe(true); // luego lo bloquea el permiso platform.manage
      expect(hasRouteAccess(role, '/superadmin/companies')).toBe(false);
      expect(hasRouteAccess(role, '/superadmin')).toBe(false);
    }
  });

  it('staff solo accede a sus prefijos', () => {
    expect(hasRouteAccess('staff', '/conversations')).toBe(true);
    expect(hasRouteAccess('staff', '/campaigns')).toBe(true);
    expect(hasRouteAccess('staff', '/catalogs')).toBe(true);
    expect(hasRouteAccess('staff', '/admin/staff')).toBe(false);
    expect(hasRouteAccess('staff', '/superadmin/companies')).toBe(false);
    expect(hasRouteAccess('staff', '/billing')).toBe(false);
  });

  it('agent solo accede a inbox, clientes, catálogos, plantillas, knowledge, notificaciones y settings', () => {
    expect(hasRouteAccess('agent', '/conversations')).toBe(true);
    expect(hasRouteAccess('agent', '/clients')).toBe(true);
    expect(hasRouteAccess('agent', '/catalogs')).toBe(true);
    expect(hasRouteAccess('agent', '/message-templates')).toBe(true);
    expect(hasRouteAccess('agent', '/knowledge-base')).toBe(true);
    expect(hasRouteAccess('agent', '/notifications')).toBe(true);
    expect(hasRouteAccess('agent', '/settings')).toBe(true);
    // Rutas fuera de sus prefijos
    expect(hasRouteAccess('agent', '/')).toBe(false);
    expect(hasRouteAccess('agent', '/campaigns')).toBe(false);
    expect(hasRouteAccess('agent', '/connections')).toBe(false);
    expect(hasRouteAccess('agent', '/admin/staff')).toBe(false);
    expect(hasRouteAccess('agent', '/superadmin/companies')).toBe(false);
  });

  it('rol desconocido no tiene acceso', () => {
    expect(hasRouteAccess('invitado', '/conversations')).toBe(false);
  });
});

describe('getRoutePermission', () => {
  it('devuelve el permiso de lectura del módulo', () => {
    expect(getRoutePermission('/conversations')).toBe('conversations.read');
    expect(getRoutePermission('/campaigns')).toBe('campaigns.read');
    expect(getRoutePermission('/cotizaciones')).toBe('quotes.read');
    expect(getRoutePermission('/orders')).toBe('orders.read');
    expect(getRoutePermission('/catalogs')).toBe('catalogs.read');
    expect(getRoutePermission('/calendar')).toBe('calendar.read');
    expect(getRoutePermission('/connections')).toBe('integrations.read');
    expect(getRoutePermission('/billing')).toBe('billing.read');
    expect(getRoutePermission('/pipeline')).toBe('crm.read');
  });

  it('usa el prefijo más largo (subrutas específicas ganan)', () => {
    expect(getRoutePermission('/clients/potentials')).toBe('leads.read');
    expect(getRoutePermission('/clients')).toBe('contacts.read');
    expect(getRoutePermission('/clients/abc123')).toBe('contacts.read');
    expect(getRoutePermission('/admin/staff')).toBe('platform.manage');
    expect(getRoutePermission('/admin/organizations')).toBe('platform.manage');
    expect(getRoutePermission('/superadmin/companies')).toBe('platform.manage');
    expect(getRoutePermission('/meta/callback')).toBe('integrations.manage');
  });

  it('devuelve null para rutas sin permiso granular', () => {
    expect(getRoutePermission('/')).toBeNull();
    expect(getRoutePermission('/settings')).toBeNull();
    expect(getRoutePermission('/email')).toBeNull();
    expect(getRoutePermission('/ruta-inexistente')).toBeNull();
  });
});
