import express from 'express';
import { supabase } from '../../core/config/supabase';

const router = express.Router();

const PROMOTION_MUTABLE_FIELDS: Record<string, string> = {
  code: 'code',
  discount: 'discount',
  type: 'type',
  used: 'used',
  status: 'status',
  min_purchase: 'min_purchase',
  usage_limit: 'usage_limit',
  expires_at: 'expires_at',
  minPurchase: 'min_purchase',
  usageLimit: 'usage_limit',
  expiresAt: 'expires_at'
};

function pickMutableFields(body: unknown): Record<string, any> {
  const values: Record<string, any> = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return values;

  for (const [inputField, column] of Object.entries(PROMOTION_MUTABLE_FIELDS)) {
    if (Object.prototype.hasOwnProperty.call(body, inputField)) {
      const value = (body as Record<string, unknown>)[inputField];
      if (value !== undefined) values[column] = value;
    }
  }
  return values;
}

// GET /api/promotions - Get all promotions for the org
router.get('/', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data, error } = await supabase
      .from('promotions')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching promotions:', error);
      return res.status(500).json({ error: 'Failed to fetch promotions' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch promotions' });
  }
});

// POST /api/promotions - Create new promotion
router.post('/', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const values = pickMutableFields(req.body);

    const { data, error } = await supabase
      .from('promotions')
      .insert({
        organization_id: orgId,
        code: values.code,
        discount: values.discount || 0,
        type: values.type || 'percentage',
        min_purchase: values.min_purchase || 0,
        usage_limit: values.usage_limit || 0,
        used: values.used || 0,
        status: values.status || 'active',
        expires_at: values.expires_at || null
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating promotion:', error);
      return res.status(500).json({ error: 'Failed to create promotion' });
    }

    res.status(201).json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to create promotion' });
  }
});

// PUT /api/promotions/:id - Update promotion
router.put('/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;
    const updates = pickMutableFields(req.body);
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No mutable fields provided' });
    }

    const { data, error } = await supabase
      .from('promotions')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select()
      .single();

    if (error) {
      console.error('Error updating promotion:', error);
      return res.status(500).json({ error: 'Failed to update promotion' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to update promotion' });
  }
});

// DELETE /api/promotions/:id - Delete promotion
router.delete('/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;

    const { error } = await supabase
      .from('promotions')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) {
      console.error('Error deleting promotion:', error);
      return res.status(500).json({ error: 'Failed to delete promotion' });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to delete promotion' });
  }
});

export default router;
