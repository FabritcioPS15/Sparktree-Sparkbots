import express from 'express';
import { supabase } from '../../core/config/supabase';

const router = express.Router();

const BUSINESS_HOURS_MUTABLE_FIELDS: Record<string, string> = {
  day: 'day',
  open_time: 'open_time',
  close_time: 'close_time',
  auto_response: 'auto_response',
  openTime: 'open_time',
  closeTime: 'close_time',
  autoResponse: 'auto_response'
};

function pickMutableFields(body: unknown): Record<string, any> {
  const values: Record<string, any> = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return values;

  for (const [inputField, column] of Object.entries(BUSINESS_HOURS_MUTABLE_FIELDS)) {
    if (Object.prototype.hasOwnProperty.call(body, inputField)) {
      const value = (body as Record<string, unknown>)[inputField];
      if (value !== undefined) values[column] = value;
    }
  }
  return values;
}

// GET /api/business-hours - Get all business hours for the org
router.get('/', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data, error } = await supabase
      .from('business_hours')
      .select('*')
      .eq('organization_id', orgId)
      .order('day', { ascending: true });

    if (error) {
      console.error('Error fetching business hours:', error);
      return res.status(500).json({ error: 'Failed to fetch business hours' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch business hours' });
  }
});

// POST /api/business-hours - Create new business hour (upsert by day)
router.post('/', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const values = pickMutableFields(req.body);

    const { data, error } = await supabase
      .from('business_hours')
      .upsert({
        organization_id: orgId,
        day: values.day,
        open_time: values.open_time,
        close_time: values.close_time,
        auto_response: values.auto_response || ''
      }, { onConflict: 'organization_id,day' })
      .select()
      .single();

    if (error) {
      console.error('Error creating business hour:', error);
      return res.status(500).json({ error: 'Failed to create business hour' });
    }

    res.status(201).json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to create business hour' });
  }
});

// PUT /api/business-hours/:id - Update business hour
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
      .from('business_hours')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select()
      .single();

    if (error) {
      console.error('Error updating business hour:', error);
      return res.status(500).json({ error: 'Failed to update business hour' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to update business hour' });
  }
});

// DELETE /api/business-hours/:id - Delete business hour
router.delete('/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;

    const { error } = await supabase
      .from('business_hours')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) {
      console.error('Error deleting business hour:', error);
      return res.status(500).json({ error: 'Failed to delete business hour' });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to delete business hour' });
  }
});

export default router;
