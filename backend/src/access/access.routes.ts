import { Router, Response } from 'express';
import { billingService } from '../modules/billing/billing.service';
import { DEFAULT_PLAN_LIMITS, PLAN_ENTITLEMENTS } from '../billing/plan.catalog';

const router = Router();

router.get('/context', async (req, res: Response) => {
  if (!req.user || !req.organizationId || !req.access) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const entitlement = await billingService.getOrganizationEntitlement(req.organizationId);
    return res.json({ access: req.access, entitlement });
  } catch (error) {
    console.error('Error loading access context:', error);
    return res.status(500).json({ error: 'No se pudo cargar el contexto de acceso' });
  }
});

router.get('/catalog', (_req, res: Response) => {
  return res.json({
    plans: Object.entries(DEFAULT_PLAN_LIMITS).map(([type, limits]) => ({
      type,
      features: PLAN_ENTITLEMENTS[type as keyof typeof PLAN_ENTITLEMENTS],
      limits,
    })),
  });
});

export default router;
