import crypto from 'crypto';
import { supabase } from '../../core/config/supabase';
import { AppRole, normalizeRole } from '../../access/catalog';
import { clearMembershipCache, isMissingRelation } from '../../access/membership';

export interface ProvisionOrganizationInput {
  name: string;
  slug: string;
  ownerName: string;
  ownerEmail: string;
  passwordHash: string;
  planId?: string;
  trialDays?: number;
  logoUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  customDomain?: string;
}

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export const slugify = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 50);

export const normalizeHost = (value?: string | null): string | null => {
  if (!value) return null;
  const host = value.split(',')[0].trim().toLowerCase().split(':')[0];
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host) ? host : null;
};

export const organizationService = {
  async provision(input: ProvisionOrganizationInput) {
    const { data, error } = await supabase.rpc('provision_organization', {
      p_name: input.name,
      p_slug: input.slug,
      p_owner_name: input.ownerName,
      p_owner_email: input.ownerEmail,
      p_password_hash: input.passwordHash,
      p_plan_id: input.planId || null,
      p_trial_days: input.trialDays ?? 14,
      p_logo_url: input.logoUrl || null,
      p_primary_color: input.primaryColor || null,
      p_secondary_color: input.secondaryColor || null,
      p_custom_domain: input.customDomain || null,
    });
    if (error) throw error;
    return data;
  },

  async getCurrent(organizationId: string) {
    const { data, error } = await supabase
      .from('organizations')
      .select('id, name, slug, status, logo_url, primary_color, secondary_color, custom_domain, plan, created_at, updated_at')
      .eq('id', organizationId)
      .single();
    if (error) throw error;
    return data;
  },

  async updateBranding(organizationId: string, input: { name?: string; logoUrl?: string; primaryColor?: string; secondaryColor?: string; customDomain?: string }) {
    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.logoUrl !== undefined) updates.logo_url = input.logoUrl.trim() || null;
    if (input.primaryColor !== undefined) updates.primary_color = input.primaryColor;
    if (input.secondaryColor !== undefined) updates.secondary_color = input.secondaryColor;
    if (input.customDomain !== undefined) updates.custom_domain = input.customDomain ? normalizeHost(input.customDomain) : null;
    const { data, error } = await supabase
      .from('organizations')
      .update(updates)
      .eq('id', organizationId)
      .select('id, name, slug, status, logo_url, primary_color, secondary_color, custom_domain, plan, updated_at')
      .single();
    if (error) throw error;
    return data;
  },

  async getPublicBranding(hostHeader?: string | null) {
    const host = normalizeHost(hostHeader);
    if (!host || host === 'localhost' || /^\d+(?:\.\d+){3}$/.test(host)) return null;

    const { data: customDomain, error: domainError } = await supabase
      .from('organizations')
      .select('id, name, slug, logo_url, primary_color, secondary_color, custom_domain')
      .eq('custom_domain', host)
      .eq('status', 'active')
      .maybeSingle();
    if (domainError) throw domainError;
    if (customDomain) return customDomain;

    const rootDomain = normalizeHost(process.env.PLATFORM_ROOT_DOMAIN);
    if (rootDomain && host === rootDomain) return null;
    const slug = rootDomain
      ? (host.endsWith(`.${rootDomain}`) ? host.slice(0, -(rootDomain.length + 1)) : null)
      : (process.env.NODE_ENV === 'production' ? null : host.split('.')[0]);
    if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;

    const { data, error } = await supabase
      .from('organizations')
      .select('id, name, slug, logo_url, primary_color, secondary_color, custom_domain')
      .eq('slug', slug)
      .eq('status', 'active')
      .maybeSingle();
    if (error) throw error;
    return data || null;
  },

  async listMembers(organizationId: string) {
    const { data: members, error: membershipError } = await supabase
      .from('organization_members')
      .select('user_id, role, status, created_at')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true });
    if (membershipError && !isMissingRelation(membershipError)) throw membershipError;

    if (!membershipError) {
      const userIds = (members || []).map((member: any) => member.user_id).filter(Boolean);
      if (userIds.length === 0) return [];
      const { data: users, error } = await supabase
        .from('users')
        .select('id, email, full_name, name, avatar_url')
        .in('id', userIds);
      if (error) throw error;
      return (users || []).map((user) => {
        const membership = members!.find((member: any) => member.user_id === user.id)!;
        return { ...user, role: membership.role, status: membership.status, createdAt: membership.created_at };
      });
    }

    const { data: users, error } = await supabase
      .from('users')
      .select('id, email, full_name, name, avatar_url, role, created_at')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (users || []).map((user) => ({ ...user, status: 'active' }));
  },

  /**
   * Rol actual del usuario dentro de la organización.
   * Devuelve null si no es miembro. Con la tabla de membresías ausente
   * (migración pendiente) recurre a users.role validando la organización.
   */
  async getMemberRole(organizationId: string, userId: string): Promise<string | null> {
    const { data, error } = await supabase
      .from('organization_members')
      .select('role')
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      if (!isMissingRelation(error)) throw error;
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (userError) throw userError;
      return user?.role ?? null;
    }
    return data?.role ?? null;
  },

  async updateMemberRole(organizationId: string, userId: string, role: AppRole, callerRole?: string | null) {
    if (!['admin', 'staff', 'agent'].includes(role)) throw new Error('Rol inválido');
    // Jerarquía: solo super_admin puede alterar la membresía de otro
    // super_admin. La RPC de BD no es verificable desde código; esta
    // barrera en aplicación cubre el caso independientemente de ella.
    const targetRole = await this.getMemberRole(organizationId, userId);
    if (normalizeRole(targetRole) === 'super_admin' && normalizeRole(callerRole) !== 'super_admin') {
      const forbidden = new Error('No puedes modificar la membresía de un super administrador') as Error & { statusCode?: number };
      forbidden.statusCode = 403;
      throw forbidden;
    }
    const { data, error } = await supabase.rpc('update_organization_member_role', {
      p_organization_id: organizationId,
      p_user_id: userId,
      p_role: role,
    });
    if (error) throw error;
    clearMembershipCache(userId);
    return data;
  },

  async createInvitation(organizationId: string, invitedBy: string, email: string, role: AppRole) {
    if (!['admin', 'staff', 'agent'].includes(role)) throw new Error('Rol inválido');
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('organization_invitations')
      .upsert({
        organization_id: organizationId,
        email: email.toLowerCase(),
        role,
        status: 'pending',
        token_hash: hashToken(token),
        invited_by: invitedBy,
        expires_at: expiresAt,
        accepted_at: null,
      }, { onConflict: 'organization_id,email' })
      .select('id, organization_id, email, role, status, expires_at, created_at')
      .single();
    if (error) throw error;
    return { ...data, token, invitationPath: `/accept-invitation?token=${token}` };
  },

  async listInvitations(organizationId: string) {
    const { data, error } = await supabase
      .from('organization_invitations')
      .select('id, email, role, status, expires_at, accepted_at, created_at')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async revokeInvitation(organizationId: string, id: string) {
    const { data, error } = await supabase
      .from('organization_invitations')
      .update({ status: 'revoked', updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('organization_id', organizationId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    return Boolean(data);
  },

  async previewInvitation(token: string) {
    const { data, error } = await supabase
      .from('organization_invitations')
      .select('email, role, status, expires_at, organizations(name, logo_url, primary_color)')
      .eq('token_hash', hashToken(token))
      .maybeSingle();
    if (error) throw error;
    if (!data || data.status !== 'pending' || new Date(data.expires_at) <= new Date()) return null;
    return data;
  },

  async acceptInvitation(token: string, fullName: string, passwordHash?: string) {
    const { data, error } = await supabase.rpc('accept_organization_invitation', {
      p_token_hash: hashToken(token),
      p_full_name: fullName,
      p_password_hash: passwordHash || null,
    });
    if (error) throw error;
    return data;
  },
};
