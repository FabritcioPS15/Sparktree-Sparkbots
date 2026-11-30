import { supabase } from '../../core/config/supabase';
import { QuotaExceededError } from '../../billing/quota';
import {
  getLimitState,
  hasPlanFeature,
  isSubscriptionActive,
  LIMIT_KEYS,
  normalizePlanLimits,
  normalizePlanType,
  normalizeUsageMetrics,
  PLAN_ENTITLEMENTS,
  PlanFeature,
  PlanLimits,
  PlanType,
} from '../../billing/plan.catalog';

export interface OrganizationEntitlement {
  planType: PlanType;
  status: string;
  features: PlanFeature[];
  limits: PlanLimits;
  subscriptionId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  usage: Record<string, { current: number; limit: number; percentage: number; exceeded: boolean; unlimited: boolean }>;
}

async function getUsageTotals(
  organizationId: string,
  subscriptionId?: string | null,
  startDate?: string | null,
  endDate?: string | null,
): Promise<Record<string, number>> {
  let query = supabase
    .from('usage')
    .select('metrics, created_at')
    .eq('organization_id', organizationId);
  if (subscriptionId) query = query.eq('subscription_id', subscriptionId);
  if (startDate) query = query.gte('created_at', startDate);
  if (endDate) query = query.lte('created_at', endDate);

  const { data, error } = await query;
  if (error) throw error;

  const totals: Record<string, number> = Object.fromEntries(LIMIT_KEYS.map((key) => [key, 0]));
  for (const row of data || []) {
    const normalized = normalizeUsageMetrics(row.metrics);
    for (const key of LIMIT_KEYS) totals[key] += normalized[key];
  }
  return totals;
}

function buildUsage(limits: PlanLimits, totals: Record<string, number>) {
  return Object.fromEntries(LIMIT_KEYS.map((key) => [key, getLimitState(totals[key], limits[key])]));
}

export { QuotaExceededError as UsageLimitExceededError };

export const billingService = {
  async consumeUsage(organizationId: string, metrics: Record<string, number>) {
    const entitlement = await this.getOrganizationEntitlement(organizationId);
    if (!entitlement.subscriptionId) return null;
    return this.reserveUsage(organizationId, entitlement.subscriptionId, normalizeUsageMetrics(metrics), entitlement.limits);
  },

  async reserveUsage(organizationId: string, subscriptionId: string, metrics: Record<string, number>, limits: PlanLimits) {
    const { data, error } = await supabase.rpc('reserve_organization_usage', {
      p_organization_id: organizationId,
      p_subscription_id: subscriptionId,
      p_metrics: metrics,
      p_limits: limits,
    });
    if (error) {
      const match = error.message?.match(/LIMIT_EXCEEDED:(\w+)/);
      if (match) throw new QuotaExceededError(match[1]);
      throw error;
    }
    return data;
  },

  async getOrganizationEntitlement(organizationId: string): Promise<OrganizationEntitlement> {
    const [{ data: organization, error: organizationError }, { data: subscriptions, error: subscriptionError }] = await Promise.all([
      supabase.from('organizations').select('id, plan').eq('id', organizationId).single(),
      supabase
        .from('subscriptions')
        .select('*, plans(*)')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    if (organizationError) throw organizationError;
    if (subscriptionError) throw subscriptionError;

    const subscription = subscriptions?.find((candidate: any) =>
      isSubscriptionActive(candidate.status, candidate.end_date, new Date(), candidate.trial_ends_at));
    const latestSubscription = subscriptions?.[0];
    const planType = subscription
      ? normalizePlanType(subscription.plans?.type)
      : normalizePlanType(organization?.plan);
    const limits = normalizePlanLimits(planType, subscription?.plans?.limits);
    const totals = subscription
      ? await getUsageTotals(organizationId, subscription.id, subscription.start_date, subscription.end_date)
      : Object.fromEntries(LIMIT_KEYS.map((key) => [key, 0]));

    return {
      planType,
      status: subscription?.status || latestSubscription?.status || (organization?.plan ? 'fallback' : 'none'),
      features: [...PLAN_ENTITLEMENTS[planType]],
      limits,
      subscriptionId: subscription?.id || null,
      currentPeriodStart: subscription?.start_date || null,
      currentPeriodEnd: subscription?.end_date || null,
      usage: buildUsage(limits, totals),
    };
  },

  async getUsageSummary(organizationId: string) {
    const entitlement = await this.getOrganizationEntitlement(organizationId);
    return entitlement.usage;
  },

  hasFeature(entitlement: OrganizationEntitlement, feature: PlanFeature): boolean {
    return hasPlanFeature(entitlement.planType, feature);
  },
};
