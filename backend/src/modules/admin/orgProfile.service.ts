import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';
import { billingService } from '../billing/billing.service';
import { normalizePlanType, PLAN_ENTITLEMENTS, DEFAULT_PLAN_LIMITS, LIMIT_KEYS } from '../../billing/plan.catalog';

interface CountResult {
  count: number;
  error: any;
}

/** count(*) head query tolerante a tablas inexistentes (devuelve 0). */
async function safeCount(table: string, organizationId: string, filter?: (q: any) => any): Promise<number> {
  try {
    let query = supabase.from(table).select('*', { count: 'exact', head: true }).eq('organization_id', organizationId);
    if (filter) query = filter(query);
    const { count, error } = await query;
    if (error) {
      if (isMissingRelation(error)) return 0;
      throw error;
    }
    return count || 0;
  } catch {
    return 0;
  }
}

async function safeGlobalCount(table: string, filter?: (q: any) => any): Promise<number> {
  try {
    let query = supabase.from(table).select('*', { count: 'exact', head: true });
    if (filter) query = filter(query);
    const { count, error } = await query;
    if (error) {
      if (isMissingRelation(error)) return 0;
      throw error;
    }
    return count || 0;
  } catch {
    return 0;
  }
}

export const orgProfileService = {
  /**
   * Perfil 360 de una organización para el superadmin: datos base, plan y
   * entitlements, usuarios por rol, conteos por módulo y actividad reciente.
   */
  async getProfile(organizationId: string) {
    const { data: org, error: orgError } = await supabase
      .from('organizations')
      .select('*')
      .eq('id', organizationId)
      .maybeSingle();
    if (orgError) throw orgError;
    if (!org) return null;

    const [entitlement, membersRes, directUsersRes] = await Promise.all([
      billingService.getOrganizationEntitlement(organizationId).catch(() => null),
      supabase
        .from('organization_members')
        .select('user_id, role, status')
        .eq('organization_id', organizationId),
      supabase
        .from('users')
        .select('id, email, full_name, role, created_at')
        .eq('organization_id', organizationId),
    ]);

    const members = membersRes.error && !isMissingRelation(membersRes.error) ? [] : (membersRes.data || []);
    const directUsers = directUsersRes.error ? [] : (directUsersRes.data || []);

    const memberIds = new Set(members.map((m: any) => m.user_id));
    const memberRoles = new Map(members.map((m: any) => [m.user_id, m.role]));

    let memberUsers: any[] = [];
    const missingMemberIds = [...memberIds].filter((id) => !directUsers.some((u: any) => u.id === id));
    if (missingMemberIds.length) {
      const { data } = await supabase
        .from('users')
        .select('id, email, full_name, role, created_at')
        .in('id', missingMemberIds);
      memberUsers = data || [];
    }

    const usersById = new Map<string, any>();
    for (const u of [...directUsers, ...memberUsers]) usersById.set(u.id, u);
    for (const m of members) {
      const u = usersById.get(m.user_id);
      if (u) {
        u.membership_role = m.role;
        u.membership_status = m.status;
      }
    }
    const users = [...usersById.values()];
    const byRole: Record<string, number> = {};
    for (const u of users) {
      const role = u.membership_role || u.role || 'agent';
      byRole[role] = (byRole[role] || 0) + 1;
    }

    // Conteos por módulo (tolerantes a tablas inexistentes)
    const [
      conversationsTotal, conversationsOpen, messagesTotal, contactsTotal,
      flowsTotal, flowsActive, knowledgeBases, knowledgeDocuments, messageTemplates,
      campaignsTotal, campaignsActive, tasksPending, tasksTotal, csatResponded, csatPending,
      catalogsTotal, catalogItems, quotesTotal, ordersTotal, invoicesTotal,
      promotionsTotal, departments, channelsTotal, whatsappConnections,
      aiProviders, remindersTotal,
    ] = await Promise.all([
      safeCount('conversations', organizationId),
      safeCount('conversations', organizationId, (q) => q.eq('status', 'open')),
      safeCount('messages', organizationId),
      safeCount('contacts', organizationId),
      safeCount('flows', organizationId),
      safeCount('flows', organizationId, (q) => q.eq('is_active', true)),
      safeCount('knowledge_bases', organizationId),
      safeCount('knowledge_documents', organizationId),
      safeCount('message_templates', organizationId),
      safeCount('campaigns', organizationId),
      safeCount('campaigns', organizationId, (q) => q.eq('status', 'active')),
      safeCount('organization_tasks', organizationId, (q) => q.in('status', ['pending', 'in_progress'])),
      safeCount('organization_tasks', organizationId),
      safeCount('csat_surveys', organizationId, (q) => q.eq('status', 'responded')),
      safeCount('csat_surveys', organizationId, (q) => q.eq('status', 'pending')),
      safeCount('catalogs', organizationId),
      safeCount('catalog_items', organizationId),
      safeCount('quotes', organizationId),
      safeCount('orders', organizationId),
      safeCount('invoices', organizationId),
      safeCount('promotions', organizationId),
      safeCount('departments', organizationId),
      safeCount('platform_connections', organizationId),
      safeCount('whatsapp_connections', organizationId),
      safeGlobalCount('platform_ai_provider_configs', (q) => q.eq('is_active', true)),
      safeCount('reminders', organizationId),
    ]);

    // Actividad reciente
    const { data: lastConversation } = await supabase
      .from('conversations')
      .select('updated_at')
      .eq('organization_id', organizationId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const planType = normalizePlanType(org.plan);
    const entitlements = entitlement
      ? {
          planType: entitlement.planType,
          features: entitlement.features,
          limits: entitlement.limits,
          usage: entitlement.usage,
        }
      : {
          planType,
          features: PLAN_ENTITLEMENTS[planType],
          limits: DEFAULT_PLAN_LIMITS[planType],
          usage: null,
        };

    return {
      organization: org,
      users: {
        total: users.length,
        byRole,
        list: users
          .sort((a, b) => String(a.full_name || a.email).localeCompare(String(b.full_name || b.email)))
          .slice(0, 100)
          .map((u) => ({
            id: u.id,
            email: u.email,
            fullName: u.full_name,
            role: u.role,
            membershipRole: u.membership_role || null,
            membershipStatus: u.membership_status || null,
            createdAt: u.created_at,
          })),
      },
      modules: {
        conversations: { total: conversationsTotal, open: conversationsOpen },
        messages: { total: messagesTotal },
        contacts: { total: contactsTotal },
        flows: { total: flowsTotal, active: flowsActive },
        knowledge: { bases: knowledgeBases, documents: knowledgeDocuments },
        messageTemplates: { total: messageTemplates },
        campaigns: { total: campaignsTotal, active: campaignsActive },
        tasks: { total: tasksTotal, pending: tasksPending },
        csat: { responded: csatResponded, pending: csatPending },
        catalogs: { total: catalogsTotal, items: catalogItems },
        quotes: { total: quotesTotal },
        orders: { total: ordersTotal },
        invoices: { total: invoicesTotal },
        promotions: { total: promotionsTotal },
        departments: { total: departments },
        channels: { total: channelsTotal, whatsappConnections },
        ai: { activeProviders: aiProviders },
        reminders: { total: remindersTotal },
      },
      entitlements,
      activity: {
        lastConversationAt: lastConversation?.updated_at || null,
        memberSince: org.created_at || null,
      },
      limitKeys: LIMIT_KEYS,
    };
  },
};
