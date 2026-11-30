export type PlanType = 'free' | 'starter' | 'professional' | 'enterprise';

export type PlanFeature =
  | 'crm'
  | 'omnichannel'
  | 'basic_automations'
  | 'advanced_automations'
  | 'ai_assistant'
  | 'advanced_analytics'
  | 'api_access'
  | 'custom_integrations'
  | 'priority_support'
  | 'sla';

export type LimitKey =
  | 'users'
  | 'channels'
  | 'messages'
  | 'contacts'
  | 'workflows'
  | 'aiTokens'
  | 'apiCalls'
  | 'storageGb';

export type PlanLimits = Record<LimitKey, number>;

export const LIMIT_KEYS: readonly LimitKey[] = ['users', 'channels', 'messages', 'contacts', 'workflows', 'aiTokens', 'apiCalls', 'storageGb'];

export const USAGE_INPUT_KEYS: readonly string[] = [
  ...LIMIT_KEYS,
  'conversations',
  'whatsappConnections',
  'storage',
  'maxMessages',
  'maxChannels',
  'maxUsers',
  'maxContacts',
];

export function normalizeUsageMetrics(raw?: Record<string, unknown> | null): Record<string, number> {
  const metrics = raw || {};
  const aliases: Record<LimitKey, string[]> = {
    users: ['maxUsers'],
    channels: ['whatsappConnections', 'maxChannels'],
    messages: ['conversations', 'maxMessages'],
    contacts: ['maxContacts'],
    workflows: [],
    aiTokens: [],
    apiCalls: [],
    storageGb: ['storage'],
  };
  return Object.fromEntries(LIMIT_KEYS.map((key) => {
    const sourceKey = metrics[key] !== undefined ? key : aliases[key].find((alias) => metrics[alias] !== undefined);
    const value = sourceKey ? Number(metrics[sourceKey]) : 0;
    return [key, Number.isFinite(value) && value >= 0 ? value : 0];
  }));
}

export const PLAN_ENTITLEMENTS: Record<PlanType, readonly PlanFeature[]> = {
  free: ['crm', 'omnichannel'],
  starter: ['crm', 'omnichannel', 'basic_automations', 'ai_assistant'],
  professional: [
    'crm',
    'omnichannel',
    'basic_automations',
    'advanced_automations',
    'ai_assistant',
    'advanced_analytics',
    'api_access',
    'priority_support',
  ],
  enterprise: [
    'crm',
    'omnichannel',
    'basic_automations',
    'advanced_automations',
    'ai_assistant',
    'advanced_analytics',
    'api_access',
    'custom_integrations',
    'priority_support',
    'sla',
  ],
};

export const DEFAULT_PLAN_LIMITS: Record<PlanType, PlanLimits> = {
  free: {
    users: 1,
    channels: 1,
    messages: 100,
    contacts: 500,
    workflows: 0,
    aiTokens: 0,
    apiCalls: 100,
    storageGb: 1,
  },
  starter: {
    users: 3,
    channels: 3,
    messages: 10000,
    contacts: 5000,
    workflows: 5,
    aiTokens: 100000,
    apiCalls: 10000,
    storageGb: 10,
  },
  professional: {
    users: 10,
    channels: 10,
    messages: 100000,
    contacts: 50000,
    workflows: 50,
    aiTokens: 1000000,
    apiCalls: 100000,
    storageGb: 100,
  },
  enterprise: {
    users: -1,
    channels: -1,
    messages: -1,
    contacts: -1,
    workflows: -1,
    aiTokens: -1,
    apiCalls: -1,
    storageGb: -1,
  },
};

const PLAN_ALIASES: Record<string, PlanType> = {
  free: 'free',
  gratis: 'free',
  starter: 'starter',
  basic: 'starter',
  professional: 'professional',
  pro: 'professional',
  premium: 'professional',
  enterprise: 'enterprise',
};

export function normalizePlanType(value?: string | null): PlanType {
  if (!value) return 'free';
  return PLAN_ALIASES[value.toLowerCase()] || 'free';
}

function finiteLimit(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && (parsed === -1 || parsed >= 0) ? Math.trunc(parsed) : fallback;
}

export function normalizePlanLimits(type: PlanType, raw?: Record<string, unknown> | null): PlanLimits {
  const defaults = DEFAULT_PLAN_LIMITS[type];
  const limits = raw || {};
  return {
    users: finiteLimit(limits.users ?? limits.maxUsers, defaults.users),
    channels: finiteLimit(
      limits.channels ?? limits.whatsappConnections ?? limits.maxChannels,
      defaults.channels,
    ),
    messages: finiteLimit(limits.messages ?? limits.conversations ?? limits.maxMessages, defaults.messages),
    contacts: finiteLimit(limits.contacts ?? limits.maxContacts, defaults.contacts),
    workflows: finiteLimit(limits.workflows, defaults.workflows),
    aiTokens: finiteLimit(limits.aiTokens, defaults.aiTokens),
    apiCalls: finiteLimit(limits.apiCalls, defaults.apiCalls),
    storageGb: finiteLimit(limits.storageGb ?? limits.storage, defaults.storageGb),
  };
}

export function hasPlanFeature(type: PlanType, feature: PlanFeature): boolean {
  return PLAN_ENTITLEMENTS[type].includes(feature);
}

export function isSubscriptionActive(status?: string | null, endDate?: string | null, now = new Date(), trialEndsAt?: string | null): boolean {
  if (status !== 'active' && status !== 'trialing') return false;
  if (status === 'trialing') {
    if (!trialEndsAt) return false;
    const trialEnd = new Date(trialEndsAt);
    if (Number.isNaN(trialEnd.getTime()) || trialEnd <= now) return false;
  }
  if (!endDate) return true;
  const end = new Date(endDate);
  return !Number.isNaN(end.getTime()) && end > now;
}

export function getLimitState(current: number, limit: number) {
  if (limit === -1) {
    return { current, limit, percentage: 0, exceeded: false, unlimited: true };
  }
  const safeCurrent = Math.max(0, current);
  return {
    current: safeCurrent,
    limit,
    percentage: limit === 0 ? (safeCurrent > 0 ? 100 : 0) : Math.round((safeCurrent / limit) * 100),
    exceeded: safeCurrent > limit,
    unlimited: false,
  };
}
