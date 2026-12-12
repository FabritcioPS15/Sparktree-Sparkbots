// Jerarquía de roles: un admin de organización (team.manage) no puede
// alterar la membresía de un super_admin. La verificación vive en la
// capa de aplicación porque la RPC de BD no es auditable desde código.

const maybeSingleResults: Array<{ data: any; error: any }> = [];
const rpcMock = jest.fn();

jest.mock('../../../core/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      const result = maybeSingleResults.length
        ? maybeSingleResults.shift()
        : { data: null, error: null };
      const chain: any = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === 'maybeSingle' || prop === 'single') {
              return () => Promise.resolve(result);
            }
            if (prop === 'then') return undefined;
            return () => chain;
          },
        }
      );
      return chain;
    }),
    rpc: (...args: any[]) => rpcMock(...args),
  },
}));

import { organizationService } from '../organization.service';

const ORG = 'org-1';
const TARGET = 'user-target';

describe('organizationService.updateMemberRole — jerarquía', () => {
  beforeEach(() => {
    maybeSingleResults.length = 0;
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({ data: { id: TARGET, role: 'staff' }, error: null });
  });

  it('admin de organización NO puede cambiar el rol de un super_admin', async () => {
    maybeSingleResults.push({ data: { role: 'super_admin' }, error: null }); // getMemberRole

    await expect(
      organizationService.updateMemberRole(ORG, TARGET, 'staff', 'admin')
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it('super_admin SÍ puede cambiar el rol de otro super_admin', async () => {
    maybeSingleResults.push({ data: { role: 'super_admin' }, error: null });

    await expect(
      organizationService.updateMemberRole(ORG, TARGET, 'staff', 'super_admin')
    ).resolves.toEqual({ id: TARGET, role: 'staff' });
    expect(rpcMock).toHaveBeenCalledWith('update_organization_member_role', {
      p_organization_id: ORG,
      p_user_id: TARGET,
      p_role: 'staff',
    });
  });

  it('admin puede cambiar el rol de un miembro admin/staff/agent', async () => {
    maybeSingleResults.push({ data: { role: 'admin' }, error: null });

    await expect(
      organizationService.updateMemberRole(ORG, TARGET, 'agent', 'admin')
    ).resolves.toEqual({ id: TARGET, role: 'staff' });
    expect(rpcMock).toHaveBeenCalled();
  });

  it('miembro inexistente (rol null) llega a la RPC y devuelve su resultado', async () => {
    maybeSingleResults.push({ data: null, error: null }); // sin fila de membresía
    rpcMock.mockResolvedValue({ data: null, error: null });

    await expect(
      organizationService.updateMemberRole(ORG, TARGET, 'staff', 'admin')
    ).resolves.toBeNull();
    expect(rpcMock).toHaveBeenCalled();
  });

  it('rechaza roles fuera de la whitelist antes de consultar', async () => {
    await expect(
      organizationService.updateMemberRole(ORG, TARGET, 'super_admin' as any, 'admin')
    ).rejects.toThrow('Rol inválido');
    expect(maybeSingleResults.length).toBe(0);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it('fallback legacy: sin tabla organization_members usa users.role de la misma org', async () => {
    maybeSingleResults.push({ data: null, error: { code: '42P01', message: 'relation does not exist' } });
    maybeSingleResults.push({ data: { role: 'super_admin' }, error: null }); // users fallback

    await expect(
      organizationService.updateMemberRole(ORG, TARGET, 'staff', 'admin')
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
