import {
  getLimitState,
  hasPlanFeature,
  isSubscriptionActive,
  normalizePlanLimits,
  normalizePlanType,
  normalizeUsageMetrics,
} from '../../billing/plan.catalog';

describe('plan catalog', () => {
  it('normalizes legacy plan names', () => {
    expect(normalizePlanType('basic')).toBe('starter');
    expect(normalizePlanType('pro')).toBe('professional');
    expect(normalizePlanType('premium')).toBe('professional');
  });

  it('maps legacy database limits to canonical keys', () => {
    const limits = normalizePlanLimits('starter', {
      conversations: 1000,
      whatsappConnections: 3,
      users: 3,
    });
    expect(limits.messages).toBe(1000);
    expect(limits.channels).toBe(3);
    expect(limits.workflows).toBe(5);
  });

  it('separates plan features from role permissions', () => {
    expect(hasPlanFeature('free', 'ai_assistant')).toBe(false);
    expect(hasPlanFeature('professional', 'advanced_automations')).toBe(true);
  });

  it('expires subscriptions and handles unlimited limits', () => {
    expect(isSubscriptionActive('active', '2020-01-01T00:00:00Z', new Date('2026-01-01'))).toBe(false);
    expect(isSubscriptionActive('active', 'fecha-inválida', new Date('2026-01-01'))).toBe(false);
    expect(isSubscriptionActive('trialing', '2027-01-01', new Date('2026-01-01'), '2025-12-01')).toBe(false);
    expect(isSubscriptionActive('trialing', '2027-01-01', new Date('2026-01-01'), '2026-02-01')).toBe(true);
    expect(getLimitState(999, -1)).toMatchObject({ exceeded: false, unlimited: true });
    expect(getLimitState(11, 10)).toMatchObject({ exceeded: true, percentage: 110 });
  });

  it('normalizes legacy usage metrics without double counting aliases', () => {
    const metrics = normalizeUsageMetrics({
      conversations: 25,
      whatsappConnections: 2,
      storage: 1.5,
      aiTokens: 100,
      messages: 30,
      unknown: 999,
    });
    expect(metrics.messages).toBe(30);
    expect(metrics.channels).toBe(2);
    expect(metrics.storageGb).toBe(1.5);
    expect(metrics.aiTokens).toBe(100);
    expect(metrics).not.toHaveProperty('unknown');
  });

  it('rejects invalid limit values', () => {
    expect(normalizePlanLimits('starter', { users: -2 }).users).toBe(3);
    expect(normalizePlanLimits('starter', { users: Number.NaN }).users).toBe(3);
  });
});
