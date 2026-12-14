import { Router, Request, Response, NextFunction } from 'express';
import { supabase } from '../../core/config/supabase';
import { requirePermission } from '../../access/access.middleware';
import { normalizePlanLimits, normalizePlanType, normalizeUsageMetrics, PLAN_ENTITLEMENTS, USAGE_INPUT_KEYS } from '../../billing/plan.catalog';
import { billingService, UsageLimitExceededError } from './billing.service';

const router = Router();

router.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  return requirePermission('billing.manage')(req, res, next);
});

const getOrgId = (req: Request): string | null => req.organizationId || null;
const getOrgIdFromPath = (req: Request): string | null => req.organizationId || null;

const mapPlan = (plan: any): any => {
  const type = normalizePlanType(plan.type);
  const limits = normalizePlanLimits(type, plan.limits);
  return {
    id: plan.id,
    name: plan.name,
    type,
    price: Number(plan.price) || 0,
    currency: 'PEN', // el sistema opera solo en soles
    interval: plan.cycle || 'monthly',
    features: plan.features || [],
    entitlements: PLAN_ENTITLEMENTS[type],
    limits,
    highlighted: type === 'professional',
    popular: type === 'professional',
    maxMessages: limits.messages,
    maxChannels: limits.channels,
    maxContacts: limits.contacts,
    isActive: plan.is_active,
    createdAt: plan.created_at,
    updatedAt: plan.updated_at,
  };
};

const mapSubscription = (sub: any): any => ({
  id: sub.id,
  organizationId: sub.organization_id,
  planId: sub.plan_id,
  status: sub.status,
  cycle: sub.cycle,
  currentPeriodStart: sub.start_date,
  currentPeriodEnd: sub.end_date,
  cancelAtPeriodEnd: sub.cancel_at_period_end,
  trialEndsAt: sub.trial_ends_at,
  plan: sub.plan ? mapPlan(sub.plan) : null,
  createdAt: sub.created_at,
  updatedAt: sub.updated_at,
});

// GET /api/billing/plans
router.get('/plans', async (_req: Request, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('plans')
      .select('*')
      .eq('is_active', true)
      .order('price', { ascending: true });

    if (error) {
      console.error('Error fetching plans:', error);
      return res.status(500).json({ error: 'Failed to fetch plans' });
    }

    res.json((data || []).map(mapPlan));
  } catch (err) {
    console.error('Error fetching plans:', err);
    res.status(500).json({ error: 'Failed to fetch plans' });
  }
});

// GET /api/billing/plans/:id
router.get('/plans/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from('plans')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Plan no encontrado' });
    }

    res.json(mapPlan(data));
  } catch (err) {
    console.error('Error fetching plan:', err);
    res.status(500).json({ error: 'Failed to fetch plan' });
  }
});

// POST /api/billing/subscriptions
router.post('/subscriptions', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { planId, cycle = 'monthly', trialDays } = req.body || {};
    if (!planId) {
      return res.status(400).json({ error: 'planId es requerido' });
    }
    if (cycle !== 'monthly' && cycle !== 'yearly') {
      return res.status(400).json({ error: 'Ciclo inválido' });
    }
    if (trialDays !== undefined && (!Number.isInteger(Number(trialDays)) || Number(trialDays) < 0 || Number(trialDays) > 14)) {
      return res.status(400).json({ error: 'Período de prueba inválido' });
    }

    const { data: plan, error: planError } = await supabase
      .from('plans')
      .select('*')
      .eq('id', planId)
      .eq('is_active', true)
      .single();

    if (planError || !plan) {
      return res.status(404).json({ error: 'Plan no encontrado' });
    }

    const { data, error } = await supabase.rpc('create_organization_subscription', {
      p_organization_id: orgId,
      p_plan_id: planId,
      p_cycle: cycle,
      p_trial_days: trialDays === undefined ? 0 : Number(trialDays),
    });

    if (error) {
      if (error.code === 'PGRST202') return res.status(503).json({ error: 'La migración de límites aún no está aplicada' });
      console.error('Error creating subscription:', error);
      return res.status(500).json({ error: 'Failed to create subscription' });
    }

    res.status(201).json(mapSubscription({ ...data, plan }));
  } catch (err) {
    console.error('Error creating subscription:', err);
    res.status(500).json({ error: 'Failed to create subscription' });
  }
});

// GET /api/billing/subscriptions/:tenantId
router.get('/subscriptions/:tenantId', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgIdFromPath(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { data, error } = await supabase
      .from('subscriptions')
      .select('*, plans(*)')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return res.status(404).json({ error: 'No subscription found' });
      }
      console.error('Error fetching subscription:', error);
      return res.status(500).json({ error: 'Failed to fetch subscription' });
    }

    res.json(mapSubscription({ ...data, plan: data.plans }));
  } catch (err) {
    console.error('Error fetching subscription:', err);
    res.status(500).json({ error: 'Failed to fetch subscription' });
  }
});

// PUT /api/billing/subscriptions/:id
router.put('/subscriptions/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const orgId = getOrgId(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });
    const { planId, cycle, status, cancelAtPeriodEnd } = req.body || {};
    if (cycle !== undefined && cycle !== 'monthly' && cycle !== 'yearly') {
      return res.status(400).json({ error: 'Ciclo inválido' });
    }

    const updates: any = {};
    if (planId) updates.plan_id = planId;
    if (cycle) updates.cycle = cycle;
    if (status) updates.status = status;
    if (typeof cancelAtPeriodEnd === 'boolean') updates.cancel_at_period_end = cancelAtPeriodEnd;

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Sin campos para actualizar' });
    }

    const { data, error } = await supabase
      .from('subscriptions')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select()
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Suscripción no encontrada' });
    }

    res.json(mapSubscription(data));
  } catch (err) {
    console.error('Error updating subscription:', err);
    res.status(500).json({ error: 'Failed to update subscription' });
  }
});

// POST /api/billing/subscriptions/:id/cancel
router.post('/subscriptions/:id/cancel', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const orgId = getOrgId(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });
    const { cancelAtPeriodEnd = true } = req.body || {};
    if (typeof cancelAtPeriodEnd !== 'boolean') {
      return res.status(400).json({ error: 'cancelAtPeriodEnd debe ser booleano' });
    }

    const { data, error } = await supabase
      .from('subscriptions')
      .update({ cancel_at_period_end: cancelAtPeriodEnd })
      .eq('id', id)
      .eq('organization_id', orgId)
      .select()
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Suscripción no encontrada' });
    }

    res.json(mapSubscription(data));
  } catch (err) {
    console.error('Error cancelling subscription:', err);
    res.status(500).json({ error: 'Failed to cancel subscription' });
  }
});

// GET /api/billing/invoices/:tenantId
router.get('/invoices/:tenantId', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgIdFromPath(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { data, error } = await supabase
      .from('invoices')
      .select('*, invoice_items(*)')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching invoices:', error);
      return res.status(500).json({ error: 'Failed to fetch invoices' });
    }

    res.json(data || []);
  } catch (err) {
    console.error('Error fetching invoices:', err);
    res.status(500).json({ error: 'Failed to fetch invoices' });
  }
});

// POST /api/billing/invoices
router.post('/invoices', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { subscriptionId, items = [] } = req.body || {};
    if (!subscriptionId) {
      return res.status(400).json({ error: 'subscriptionId es requerido' });
    }
    if (!Array.isArray(items)) {
      return res.status(400).json({ error: 'Items inválidos' });
    }

    const { data: subscription, error: subscriptionError } = await supabase
      .from('subscriptions')
      .select('id')
      .eq('id', subscriptionId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (subscriptionError || !subscription) {
      return res.status(404).json({ error: 'Suscripción no encontrada' });
    }

    const normalizedItems: Array<{ qty: number; price: number; description: string }> = [];
    for (const item of items) {
      const qty = Number(item.quantity ?? 1);
      const price = Number(item.unitPrice ?? item.unit_price);
      if (!Number.isInteger(qty) || qty < 1 || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({ error: 'Cantidad o precio inválido' });
      }
      normalizedItems.push({ qty, price, description: item.description || 'Item' });
    }
    const total = normalizedItems.reduce((sum, item) => sum + item.qty * item.price, 0);

    const number = `INV-${Date.now()}`;

    const { data: invoice, error } = await supabase
      .from('invoices')
      .insert({
        organization_id: orgId,
        subscription_id: subscriptionId,
        number,
        status: 'pending',
        amount: total,
        due_date: new Date(Date.now() + 7 * 86400000).toISOString(),
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating invoice:', error);
      return res.status(500).json({ error: 'Failed to create invoice' });
    }

    if (normalizedItems.length > 0) {
      const itemsToInsert = normalizedItems.map((item) => ({
        invoice_id: invoice.id,
        description: item.description,
        quantity: item.qty,
        unit_price: item.price,
        amount: item.qty * item.price,
      }));

      const { error: itemsError } = await supabase
        .from('invoice_items')
        .insert(itemsToInsert);

      if (itemsError) {
        console.error('Error creating invoice items:', itemsError);
      }
    }

    res.status(201).json(invoice);
  } catch (err) {
    console.error('Error creating invoice:', err);
    res.status(500).json({ error: 'Failed to create invoice' });
  }
});

// POST /api/billing/invoices/:id/pay
router.post('/invoices/:id/pay', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const orgId = getOrgId(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });
    const paymentMethodId = req.body?.paymentMethodId;
    if (paymentMethodId) {
      const { data: paymentMethod, error: paymentMethodError } = await supabase
        .from('payment_methods')
        .select('id')
        .eq('id', paymentMethodId)
        .eq('organization_id', orgId)
        .maybeSingle();
      if (paymentMethodError || !paymentMethod) {
        return res.status(404).json({ error: 'Método de pago no encontrado' });
      }
    }

    const { data, error } = await supabase
      .from('invoices')
      .update({ status: 'paid', paid_at: new Date().toISOString() })
      .eq('id', id)
      .eq('organization_id', orgId)
      .select()
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Factura no encontrada' });
    }

    res.json(data);
  } catch (err) {
    console.error('Error paying invoice:', err);
    res.status(500).json({ error: 'Failed to pay invoice' });
  }
});

// GET /api/billing/payment-methods/:tenantId
router.get('/payment-methods/:tenantId', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgIdFromPath(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { data, error } = await supabase
      .from('payment_methods')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching payment methods:', error);
      return res.status(500).json({ error: 'Failed to fetch payment methods' });
    }

    res.json(data || []);
  } catch (err) {
    console.error('Error fetching payment methods:', err);
    res.status(500).json({ error: 'Failed to fetch payment methods' });
  }
});

// POST /api/billing/payment-methods
router.post('/payment-methods', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { type, provider, last4, expiryMonth, expiryYear, brand, isDefault, token } = req.body || {};

    const { data, error } = await supabase
      .from('payment_methods')
      .insert({
        organization_id: orgId,
        type: type || 'card',
        provider: provider || 'manual',
        provider_payment_method_id: token || null,
        last4: last4 || null,
        expiry_month: expiryMonth || null,
        expiry_year: expiryYear || null,
        brand: brand || null,
        is_default: Boolean(isDefault),
      })
      .select()
      .single();

    if (error) {
      console.error('Error adding payment method:', error);
      return res.status(500).json({ error: 'Failed to add payment method' });
    }

    if (isDefault) {
      await supabase
        .from('payment_methods')
        .update({ is_default: false })
        .eq('organization_id', orgId)
        .neq('id', data.id);
    }

    res.status(201).json(data);
  } catch (err) {
    console.error('Error adding payment method:', err);
    res.status(500).json({ error: 'Failed to add payment method' });
  }
});

// PUT /api/billing/payment-methods/:id/default
router.put('/payment-methods/:id/default', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { id } = req.params;

    await supabase
      .from('payment_methods')
      .update({ is_default: false })
      .eq('organization_id', orgId)
      .neq('id', id);

    const { data, error } = await supabase
      .from('payment_methods')
      .update({ is_default: true })
      .eq('id', id)
      .eq('organization_id', orgId)
      .select()
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Método de pago no encontrado' });
    }

    res.json(data);
  } catch (err) {
    console.error('Error setting default payment method:', err);
    res.status(500).json({ error: 'Failed to set default payment method' });
  }
});

// POST /api/billing/usage
router.post('/usage', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { subscriptionId, metrics = {} } = req.body || {};
    if (!subscriptionId) {
      return res.status(400).json({ error: 'subscriptionId es requerido' });
    }
    if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) {
      return res.status(400).json({ error: 'Métricas inválidas' });
    }

    const normalizedMetrics = normalizeUsageMetrics(metrics);
    for (const [key, value] of Object.entries(metrics)) {
      const numericValue = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
      if (!USAGE_INPUT_KEYS.includes(key) || !Number.isFinite(numericValue) || numericValue < 0) {
        return res.status(400).json({ error: `Métrica inválida: ${key}` });
      }
    }

    const { data: subscription, error: subscriptionError } = await supabase
      .from('subscriptions')
      .select('id, start_date, end_date')
      .eq('id', subscriptionId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (subscriptionError || !subscription) {
      return res.status(404).json({ error: 'Suscripción no encontrada' });
    }

    const entitlement = await billingService.getOrganizationEntitlement(orgId);
    if (entitlement.subscriptionId !== subscription.id) {
      return res.status(409).json({ error: 'La suscripción no es la actual' });
    }
    const data = await billingService.reserveUsage(orgId, subscription.id, normalizedMetrics, entitlement.limits);
    res.status(201).json(data);
  } catch (err) {
    if (err instanceof UsageLimitExceededError) {
      return res.status(402).json({ error: err.message, metric: err.metric });
    }
    if ((err as any)?.code === 'P0002') return res.status(404).json({ error: 'Suscripción no encontrada' });
    if ((err as any)?.code === 'P0003') return res.status(409).json({ error: 'Suscripción inactiva' });
    console.error('Error recording usage:', err);
    res.status(500).json({ error: 'Failed to record usage' });
  }
});

// GET /api/billing/usage/:tenantId
router.get('/usage/:tenantId', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgIdFromPath(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const { startDate, endDate } = req.query as any;

    let query = supabase
      .from('usage')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    if (startDate) query = query.gte('created_at', startDate);
    if (endDate) query = query.lte('created_at', endDate);

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching usage:', error);
      return res.status(500).json({ error: 'Failed to fetch usage' });
    }

    res.json((data || []).map((row) => ({ ...row, metrics: normalizeUsageMetrics(row.metrics) })));
  } catch (err) {
    console.error('Error fetching usage:', err);
    res.status(500).json({ error: 'Failed to fetch usage' });
  }
});

// GET /api/billing/limits/:tenantId
router.get('/limits/:tenantId', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgIdFromPath(req);
    if (!orgId) return res.status(401).json({ error: 'Organization ID requerido' });

    const entitlement = await billingService.getOrganizationEntitlement(orgId);
    res.json(entitlement);
  } catch (err) {
    console.error('Error fetching limits:', err);
    res.status(500).json({ error: 'Failed to fetch limits' });
  }
});

export default router;
