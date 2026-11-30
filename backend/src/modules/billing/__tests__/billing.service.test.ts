const rpc = jest.fn();

jest.mock('../../../core/config/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));

import { DEFAULT_PLAN_LIMITS } from '../../../billing/plan.catalog';
import { billingService, UsageLimitExceededError } from '../billing.service';

describe('billingService.reserveUsage', () => {
  beforeEach(() => rpc.mockReset());

  it('delegates the atomic reservation with tenant, subscription, metrics and limits', async () => {
    const usage = { id: 'usage-1' };
    const metrics = { messages: 1, aiTokens: 20 };
    rpc.mockResolvedValue({ data: usage, error: null });

    await expect(billingService.reserveUsage('store-a', 'subscription-a', metrics, DEFAULT_PLAN_LIMITS.free))
      .resolves.toEqual(usage);
    expect(rpc).toHaveBeenCalledWith('reserve_organization_usage', {
      p_organization_id: 'store-a',
      p_subscription_id: 'subscription-a',
      p_metrics: metrics,
      p_limits: DEFAULT_PLAN_LIMITS.free,
    });
  });

  it('maps a database quota rejection to a domain error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'LIMIT_EXCEEDED:messages' } });

    await expect(billingService.reserveUsage('store-a', 'subscription-a', { messages: 1 }, DEFAULT_PLAN_LIMITS.free))
      .rejects.toEqual(new UsageLimitExceededError('messages'));
  });

  it('preserves unexpected database errors', async () => {
    const error = { code: 'PGRST202', message: 'Function not found' };
    rpc.mockResolvedValue({ data: null, error });

    await expect(billingService.reserveUsage('store-a', 'subscription-a', { messages: 1 }, DEFAULT_PLAN_LIMITS.free))
      .rejects.toBe(error);
  });
});
