import express from 'express';
import { supabase } from '../../core/config/supabase';

const router = express.Router();

const QUOTE_MUTABLE_FIELDS: Record<string, string> = {
  number: 'number',
  client_name: 'client_name',
  client_email: 'client_email',
  client_phone: 'client_phone',
  quote_date: 'quote_date',
  expiry_date: 'expiry_date',
  status: 'status',
  tax_rate: 'tax_rate',
  discount: 'discount',
  notes: 'notes',
  clientName: 'client_name',
  clientEmail: 'client_email',
  clientPhone: 'client_phone',
  date: 'quote_date',
  expiryDate: 'expiry_date',
  taxRate: 'tax_rate'
};

function pickMutableFields(body: unknown): Record<string, any> {
  const values: Record<string, any> = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return values;

  for (const [inputField, column] of Object.entries(QUOTE_MUTABLE_FIELDS)) {
    if (Object.prototype.hasOwnProperty.call(body, inputField)) {
      const value = (body as Record<string, unknown>)[inputField];
      if (value !== undefined) values[column] = value;
    }
  }
  return values;
}

// GET /api/quotes - Get all quotes (with items) for the org
router.get('/', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data, error } = await supabase
      .from('quotes')
      .select('*, quote_items(*)')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching quotes:', error);
      return res.status(500).json({ error: 'Failed to fetch quotes' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch quotes' });
  }
});

// POST /api/quotes - Create new quote with items
router.post('/', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });
    if (!req.userId) return res.status(401).json({ error: 'Unauthorized' });

    const values = pickMutableFields(req.body);
    const items = req.body?.items;

    const { data: quote, error: quoteError } = await supabase
      .from('quotes')
      .insert({
        organization_id: orgId,
        number: values.number,
        client_name: values.client_name,
        client_email: values.client_email,
        client_phone: values.client_phone,
        quote_date: values.quote_date || new Date().toISOString().split('T')[0],
        expiry_date: values.expiry_date,
        status: values.status || 'draft',
        tax_rate: values.tax_rate || 0,
        discount: values.discount || 0,
        notes: values.notes || '',
        created_by: req.userId,
        history: []
      })
      .select()
      .single();

    if (quoteError) {
      console.error('Error creating quote:', quoteError);
      return res.status(500).json({ error: 'Failed to create quote' });
    }

    let insertedItems: any[] = [];
    if (Array.isArray(items) && items.length > 0) {
      const itemRows = items.map((i: any) => ({
        quote_id: quote.id,
        description: i.description,
        quantity: i.quantity || 1,
        unit_price: i.unitPrice || 0
      }));

      const { data, error } = await supabase
        .from('quote_items')
        .insert(itemRows)
        .select();

      if (error) {
        console.error('Error creating quote items:', error);
        return res.status(500).json({ error: 'Failed to create quote items' });
      }
      insertedItems = data;
    }

    res.status(201).json({ ...quote, items: insertedItems });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to create quote' });
  }
});

// PUT /api/quotes/:id - Update quote (and replace its items)
router.put('/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;
    const updates = pickMutableFields(req.body);
    const items = req.body?.items;
    const replaceItems = Array.isArray(items);

    if (Object.keys(updates).length === 0 && !replaceItems) {
      return res.status(400).json({ error: 'No mutable fields provided' });
    }

    let quote: any;
    if (Object.keys(updates).length > 0) {
      const { data, error: quoteError } = await supabase
        .from('quotes')
        .update(updates)
        .eq('id', id)
        .eq('organization_id', orgId)
        .select()
        .maybeSingle();

      if (quoteError) {
        console.error('Error updating quote:', quoteError);
        return res.status(500).json({ error: 'Failed to update quote' });
      }
      quote = data;
    } else {
      const { data, error: quoteError } = await supabase
        .from('quotes')
        .select('*')
        .eq('id', id)
        .eq('organization_id', orgId)
        .maybeSingle();

      if (quoteError) {
        console.error('Error fetching quote:', quoteError);
        return res.status(500).json({ error: 'Failed to update quote' });
      }
      quote = data;
    }

    if (!quote) return res.status(404).json({ error: 'Quote not found' });

    let insertedItems: any[] = [];
    if (replaceItems) {
      const { error: deleteError } = await supabase
        .from('quote_items')
        .delete()
        .eq('quote_id', id);

      if (deleteError) {
        console.error('Error deleting quote items:', deleteError);
        return res.status(500).json({ error: 'Failed to update quote items' });
      }

      if (items.length > 0) {
        const itemRows = items.map((i: any) => ({
          quote_id: id,
          description: i.description,
          quantity: i.quantity ?? 1,
          unit_price: i.unitPrice ?? i.unit_price ?? 0
        }));

        const { data, error } = await supabase
          .from('quote_items')
          .insert(itemRows)
          .select();

        if (error) {
          console.error('Error replacing quote items:', error);
          return res.status(500).json({ error: 'Failed to update quote items' });
        }
        insertedItems = data;
      }
    }

    res.json({ ...quote, items: insertedItems });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to update quote' });
  }
});

// DELETE /api/quotes/:id - Delete quote (cascade deletes items)
router.delete('/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;

    const { error } = await supabase
      .from('quotes')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) {
      console.error('Error deleting quote:', error);
      return res.status(500).json({ error: 'Failed to delete quote' });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to delete quote' });
  }
});

export default router;
