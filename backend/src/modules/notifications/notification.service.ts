import { supabase } from '../../core/config/supabase';
import { getRolePermissions, hasPermission, normalizeRole } from '../../access/catalog';
import { isMissingRelation } from '../../access/membership';
import { normalizePlanType } from '../../billing/plan.catalog';
import { billingService } from '../billing/billing.service';
import { NotificationAudience, NotificationInput, NotificationRecord, NotificationSeverity, NotificationScope } from './notification.types';

interface Recipient {
  id: string;
  email: string;
  role: string;
}

const VALID_SEVERITIES: NotificationSeverity[] = ['info', 'success', 'warning', 'error'];
const VALID_SCOPES: NotificationScope[] = ['user', 'organization'];

function isExpired(value?: string | null): boolean {
  if (!value) return false;
  const expiry = new Date(value);
  return Number.isNaN(expiry.getTime()) || expiry.getTime() <= Date.now();
}

function mapNotification(row: any): NotificationRecord {
  const metadata = row.metadata || {};
  return {
    id: row.id,
    organizationId: row.organization_id,
    userId: row.user_id,
    category: row.type || metadata.category || 'general',
    severity: VALID_SEVERITIES.includes(metadata.severity) ? metadata.severity : 'info',
    scope: VALID_SCOPES.includes(metadata.scope) ? metadata.scope : 'user',
    title: row.subject || '',
    message: row.content || '',
    timestamp: row.created_at,
    read: Boolean(metadata.readAt),
    readAt: metadata.readAt || null,
    expiresAt: metadata.expiresAt || null,
    dedupeKey: metadata.dedupeKey || null,
    action: metadata.action,
    audience: metadata.audience,
  };
}

async function getRecipients(organizationId: string): Promise<Recipient[]> {
  const { data: members, error: membershipError } = await supabase
    .from('organization_members')
    .select('user_id, role')
    .eq('organization_id', organizationId)
    .eq('status', 'active');

  if (membershipError && !isMissingRelation(membershipError)) throw membershipError;

  if (!membershipError) {
    const userIds = (members || []).map((member: any) => member.user_id).filter(Boolean);
    if (userIds.length === 0) return [];
    const { data: users, error } = await supabase
      .from('users')
      .select('id, email, role')
      .in('id', userIds);
    if (error) throw error;
    const roles = new Map((members || []).map((member: any) => [member.user_id, member.role]));
    return (users || []).map((user: any) => ({ ...user, role: roles.get(user.id) || user.role }));
  }

  const { data: users, error } = await supabase
    .from('users')
    .select('id, email, role')
    .eq('organization_id', organizationId);
  if (error) throw error;
  return users || [];
}

/**
 * H5 — IDs de destinatarios que silenciaron `category` en sus preferencias.
 * Devuelve set vacío si la tabla user_notification_preferences no existe.
 */
async function getMutedRecipientIds(organizationId: string, category: string, userIds: string[]): Promise<Set<string>> {
  const muted = new Set<string>();
  if (!userIds.length) return muted;
  const { data, error } = await supabase
    .from('user_notification_preferences')
    .select('user_id, muted_categories')
    .eq('organization_id', organizationId)
    .in('user_id', userIds);
  if (error) {
    if (isMissingRelation(error)) return muted;
    throw error;
  }
  for (const row of data || []) {
    if (Array.isArray(row.muted_categories) && row.muted_categories.includes(category)) {
      muted.add(row.user_id);
    }
  }
  return muted;
}

function matchesAudience(recipient: Recipient, audience: NotificationAudience): boolean {
  if (audience.userIds && !audience.userIds.includes(recipient.id)) return false;
  if (audience.roles && !audience.roles.some((role) => normalizeRole(role) === normalizeRole(recipient.role))) return false;
  if (audience.permissions && !audience.permissions.some((permission) => hasPermission(recipient.role, permission))) return false;
  return true;
}

export const notificationService = {
  async list(organizationId: string, userId: string, filters: { category?: string; scope?: string; read?: string; limit?: number; offset?: number } = {}) {
    let query = supabase
      .from('notifications')
      .select('*')
      .eq('organization_id', organizationId)
      .or(`user_id.is.null,user_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (filters.category) query = query.eq('type', filters.category);
    if (filters.scope) query = query.eq('metadata->>scope', filters.scope);
    if (filters.read === 'true') query = query.not('metadata->>readAt', 'is', null);
    if (filters.read === 'false') query = query.is('metadata->>readAt', null);

    const limit = Math.min(Math.max(filters.limit || 50, 1), 200);
    const offset = Math.max(filters.offset || 0, 0);
    const { data, error } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return (data || []).map(mapNotification).filter((notification) => !isExpired(notification.expiresAt));
  },

  async publish(organizationId: string, actorUserId: string, input: NotificationInput) {
    const audience = input.audience || {};
    const recipients = (await getRecipients(organizationId)).filter((recipient) => matchesAudience(recipient, audience));

    let entitlement = null;
    if (audience.plans?.length || audience.features?.length) {
      entitlement = await billingService.getOrganizationEntitlement(organizationId);
      const plan = entitlement.planType;
      if (audience.plans?.length && !audience.plans.some((value) => normalizePlanType(value) === plan)) return [];
      if (audience.features?.length && !audience.features.every((feature) => entitlement!.features.includes(feature))) return [];
    }

    if (recipients.length === 0) return [];

    let dedupedRecipients = recipients;
    if (input.dedupeKey) {
      const { data: existing, error } = await supabase
        .from('notifications')
        .select('user_id')
        .eq('organization_id', organizationId)
        .in('user_id', recipients.map((recipient) => recipient.id))
        .eq('metadata->>dedupeKey', input.dedupeKey);
      if (error) throw error;
      const delivered = new Set((existing || []).map((row: any) => row.user_id));
      dedupedRecipients = recipients.filter((recipient) => !delivered.has(recipient.id));
    }
    if (dedupedRecipients.length === 0) return [];

    // H5 — Preferencias por usuario: quien silenció la categoría no la recibe.
    // Si la tabla no existe aún (pre-017) se omite el filtro.
    const mutedIds = await getMutedRecipientIds(organizationId, input.category, dedupedRecipients.map((r) => r.id));
    if (mutedIds.size > 0) {
      dedupedRecipients = dedupedRecipients.filter((r) => !mutedIds.has(r.id));
      if (dedupedRecipients.length === 0) return [];
    }

    const now = new Date().toISOString();
    const metadata = {
      severity: input.severity,
      category: input.category,
      scope: input.scope || 'user',
      action: input.action,
      audience: { ...audience, roles: audience.roles?.map(normalizeRole) },
      targetPermissions: audience.permissions || [],
      expiresAt: input.expiresAt || null,
      dedupeKey: input.dedupeKey || null,
      actorUserId,
      publishedAt: now,
    };

    const { data, error } = await supabase
      .from('notifications')
      .insert(dedupedRecipients.map((recipient) => ({
        organization_id: organizationId,
        user_id: recipient.id,
        channel: 'in_app',
        type: input.category,
        subject: input.title,
        content: input.message,
        recipient: recipient.email,
        metadata: { ...metadata, recipientRole: normalizeRole(recipient.role), recipientPermissions: getRolePermissions(recipient.role) },
        status: 'delivered',
        priority: input.severity === 'error' ? 'urgent' : input.severity === 'warning' ? 'high' : 'normal',
        delivered_at: now,
      })))
      .select();
    if (error) throw error;
    return (data || []).map(mapNotification);
  },

  async setRead(organizationId: string, userId: string, id: string, read: boolean) {
    const { data: notification, error: readError } = await supabase
      .from('notifications')
      .select('*')
      .eq('id', id)
      .eq('organization_id', organizationId)
      .or(`user_id.is.null,user_id.eq.${userId}`)
      .maybeSingle();
    if (readError) throw readError;
    if (!notification) return null;

    const metadata = { ...(notification.metadata || {}), readAt: read ? new Date().toISOString() : null };
    const { data, error } = await supabase
      .from('notifications')
      .update({ metadata, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('organization_id', organizationId)
      .select()
      .single();
    if (error) throw error;
    return mapNotification(data);
  },

  async markAllRead(organizationId: string, userId: string) {
    const { data: rows, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('organization_id', organizationId)
      .or(`user_id.is.null,user_id.eq.${userId}`)
      .is('metadata->>readAt', null)
      .limit(200);
    if (error) throw error;
    if (!rows?.length) return 0;

    const readAt = new Date().toISOString();
    const results = await Promise.all(rows.map((row) => supabase
      .from('notifications')
      .update({ metadata: { ...(row.metadata || {}), readAt }, updated_at: readAt })
      .eq('id', row.id)
      .eq('organization_id', organizationId)));
    const failed = results.find((result) => result.error);
    if (failed?.error) throw failed.error;
    return rows.length;
  },

  async remove(organizationId: string, userId: string, id: string) {
    const { data, error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', id)
      .eq('organization_id', organizationId)
      .or(`user_id.is.null,user_id.eq.${userId}`)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    return Boolean(data);
  },

  async clear(organizationId: string, userId: string) {
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('organization_id', organizationId)
      .or(`user_id.is.null,user_id.eq.${userId}`);
    if (error) throw error;
  },
};
