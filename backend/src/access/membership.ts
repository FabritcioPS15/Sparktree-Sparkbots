import { supabase } from '../core/config/supabase';
import { AuthUser } from './access.types';

export interface OrganizationMembership {
  organizationId: string;
  role: string;
  status: 'active' | 'invited' | 'suspended';
  organization?: {
    id: string;
    name: string;
    plan?: string | null;
  } | null;
}

const MEMBERSHIP_CACHE_TTL_MS = 60 * 1000;
const membershipCache = new Map<string, { memberships: OrganizationMembership[]; expiresAt: number }>();

export function isMissingRelation(error: any): boolean {
  return error?.code === '42P01'
    || error?.code === 'PGRST205'
    || /schema cache|does not exist|Could not find the table/i.test(error?.message || '');
}

function legacyMembership(user: AuthUser): OrganizationMembership[] {
  if (!user.organization_id) return [];
  return [{
    organizationId: user.organization_id,
    role: user.role,
    status: 'active',
  }];
}

export async function getUserMemberships(user: AuthUser): Promise<OrganizationMembership[]> {
  const cached = membershipCache.get(user.id);
  if (cached && cached.expiresAt > Date.now()) return cached.memberships;

  const { data, error } = await supabase
    .from('organization_members')
    .select('organization_id, role, status, organizations(id, name, plan)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .order('created_at', { ascending: true });

  if (error) {
    if (!isMissingRelation(error)) throw error;
    const memberships = legacyMembership(user);
    membershipCache.set(user.id, { memberships, expiresAt: Date.now() + MEMBERSHIP_CACHE_TTL_MS });
    return memberships;
  }

  const memberships: OrganizationMembership[] = (data || []).map((row: any) => ({
    organizationId: row.organization_id,
    role: row.role,
    status: row.status,
    organization: row.organizations || null,
  }));
  membershipCache.set(user.id, { memberships, expiresAt: Date.now() + MEMBERSHIP_CACHE_TTL_MS });
  return memberships;
}

export function selectMembership(
  memberships: OrganizationMembership[],
  requestedOrganizationId?: string,
): OrganizationMembership | null {
  if (requestedOrganizationId) {
    return memberships.find((membership) => membership.organizationId === requestedOrganizationId) || null;
  }
  return memberships[0] || null;
}

/**
 * Verifica que un usuario sea miembro activo de la organización.
 * Usa organization_members cuando existe; si la relación no está
 * migrada (PGRST205/42P01), cae a users.organization_id — el mismo
 * criterio que getUserMemberships. Otros errores se propagan.
 */
export async function isActiveOrgMember(organizationId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('organization_members')
    .select('user_id')
    .eq('organization_id', organizationId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  if (error) {
    if (!isMissingRelation(error)) throw error;
    const { data: user, error: userError } = await supabase
      .from('users')
      .select('id')
      .eq('id', userId)
      .eq('organization_id', organizationId)
      .maybeSingle();
    if (userError) throw userError;
    return Boolean(user);
  }
  return Boolean(data);
}

export async function organizationExists(organizationId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('organizations')
    .select('id')
    .eq('id', organizationId)
    .single();
  return !error && Boolean(data);
}

export function clearMembershipCache(userId?: string): void {
  if (userId) membershipCache.delete(userId);
  else membershipCache.clear();
}
