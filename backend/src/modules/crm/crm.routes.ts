import express from 'express';
import { supabase } from '../../core/config/supabase';

const router = express.Router();

const CLIENT_MUTABLE_FIELDS = [
  'name', 'email', 'phone', 'company', 'status', 'source', 'notes', 'assigned_to'
] as const;

const DEAL_MUTABLE_FIELDS = [
  'client_id', 'name', 'value', 'stage', 'probability', 'expected_close_date', 'assigned_to', 'notes'
] as const;

function pickMutableFields(body: unknown, fields: readonly string[]): Record<string, any> {
  const values: Record<string, any> = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return values;

  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      const value = (body as Record<string, unknown>)[field];
      if (value !== undefined) values[field] = value;
    }
  }
  return values;
}

async function validateCrmReferences(
  values: Record<string, any>,
  orgId: string
): Promise<'client_id' | 'assigned_to' | null> {
  for (const field of ['client_id', 'assigned_to'] as const) {
    if (!Object.prototype.hasOwnProperty.call(values, field)) continue;

    const value = values[field];
    if (value === null || value === '') {
      values[field] = null;
      continue;
    }
    if (typeof value !== 'string') return field;

    const { data, error } = field === 'client_id'
      ? await supabase
        .from('crm_clients')
        .select('id')
        .eq('id', value)
        .eq('organization_id', orgId)
        .maybeSingle()
      : await supabase
        .from('organization_members')
        .select('id')
        .eq('user_id', value)
        .eq('organization_id', orgId)
        .eq('status', 'active')
        .maybeSingle();

    if (error) throw error;
    if (!data) return field;
  }

  return null;
}

async function getDealsWithClients(orgId: string, includeCompany = false) {
  const { data: deals, error } = await supabase
    .from('crm_deals')
    .select('*')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false });

  if (error) return { data: null, error };

  const clientIds = [...new Set<string>((deals || [])
    .map((deal: any) => deal.client_id)
    .filter((clientId: unknown): clientId is string => typeof clientId === 'string' && clientId.length > 0))];

  let clients: any[] = [];
  if (clientIds.length > 0) {
    const { data, error: clientsError } = await supabase
      .from('crm_clients')
      .select(includeCompany ? 'id, name, email, company, phone' : 'id, name, email, phone')
      .eq('organization_id', orgId)
      .in('id', clientIds);

    if (clientsError) return { data: null, error: clientsError };
    clients = data || [];
  }

  const clientsById = new Map<string, any>();
  for (const client of clients) {
    const { id, ...publicClient } = client;
    clientsById.set(id, publicClient);
  }

  return {
    data: (deals || []).map((deal: any) => ({
      ...deal,
      crm_clients: deal.client_id ? clientsById.get(deal.client_id) || null : null
    })),
    error: null
  };
}

// GET /api/crm/clients - Get CRM clients (bounded cap to prevent unbounded scans)
router.get('/clients', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const limit = Math.min(parseInt(req.query.limit as string, 10) || 1000, 1000);
    const offset = Math.max(parseInt(req.query.offset as string, 10) || 0, 0);

    const { data, error } = await supabase
      .from('crm_clients')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + limit - 1);

    if (error) {
      console.error('Error fetching CRM clients:', error);
      return res.status(500).json({ error: 'Failed to fetch clients' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch clients' });
  }
});

// POST /api/crm/clients - Create new CRM client
router.post('/clients', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const values = pickMutableFields(req.body, CLIENT_MUTABLE_FIELDS);
    const invalidReference = await validateCrmReferences(values, orgId);
    if (invalidReference) {
      return res.status(400).json({ error: `Invalid ${invalidReference} for the active organization` });
    }

    const { data, error } = await supabase
      .from('crm_clients')
      .insert({
        organization_id: orgId,
        name: values.name,
        email: values.email,
        phone: values.phone,
        company: values.company,
        status: values.status || 'lead',
        source: values.source || 'manual',
        notes: values.notes,
        assigned_to: values.assigned_to
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating CRM client:', error);
      return res.status(500).json({ error: 'Failed to create client' });
    }

    res.status(201).json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to create client' });
  }
});

// PUT /api/crm/clients/:id - Update CRM client
router.put('/clients/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;
    const updates = pickMutableFields(req.body, CLIENT_MUTABLE_FIELDS);
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No mutable fields provided' });
    }

    const invalidReference = await validateCrmReferences(updates, orgId);
    if (invalidReference) {
      return res.status(400).json({ error: `Invalid ${invalidReference} for the active organization` });
    }

    const { data, error } = await supabase
      .from('crm_clients')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select()
      .single();

    if (error) {
      console.error('Error updating CRM client:', error);
      return res.status(500).json({ error: 'Failed to update client' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to update client' });
  }
});

// DELETE /api/crm/clients/:id - Delete CRM client
router.delete('/clients/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;

    const { error } = await supabase
      .from('crm_clients')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) {
      console.error('Error deleting CRM client:', error);
      return res.status(500).json({ error: 'Failed to delete client' });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to delete client' });
  }
});

// GET /api/crm/deals - Get all deals
router.get('/deals', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data, error } = await getDealsWithClients(orgId);

    if (error) {
      console.error('Error fetching deals:', error);
      return res.status(500).json({ error: 'Failed to fetch deals' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch deals' });
  }
});

// POST /api/crm/deals - Create new deal
router.post('/deals', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const values = pickMutableFields(req.body, DEAL_MUTABLE_FIELDS);
    const invalidReference = await validateCrmReferences(values, orgId);
    if (invalidReference) {
      return res.status(400).json({ error: `Invalid ${invalidReference} for the active organization` });
    }

    const { data, error } = await supabase
      .from('crm_deals')
      .insert({
        organization_id: orgId,
        client_id: values.client_id,
        name: values.name,
        value: values.value || 0,
        stage: values.stage || 'prospecting',
        probability: values.probability || 10,
        expected_close_date: values.expected_close_date,
        assigned_to: values.assigned_to,
        notes: values.notes
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating deal:', error);
      return res.status(500).json({ error: 'Failed to create deal' });
    }

    res.status(201).json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to create deal' });
  }
});

// PUT /api/crm/deals/:id - Update deal
router.put('/deals/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;
    const updates = pickMutableFields(req.body, DEAL_MUTABLE_FIELDS);
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No mutable fields provided' });
    }

    const invalidReference = await validateCrmReferences(updates, orgId);
    if (invalidReference) {
      return res.status(400).json({ error: `Invalid ${invalidReference} for the active organization` });
    }

    const { data, error } = await supabase
      .from('crm_deals')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select()
      .single();

    if (error) {
      console.error('Error updating deal:', error);
      return res.status(500).json({ error: 'Failed to update deal' });
    }

    res.json(data);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to update deal' });
  }
});

// DELETE /api/crm/deals/:id - Delete deal
router.delete('/deals/:id', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;

    const { error } = await supabase
      .from('crm_deals')
      .delete()
      .eq('id', id)
      .eq('organization_id', orgId);

    if (error) {
      console.error('Error deleting deal:', error);
      return res.status(500).json({ error: 'Failed to delete deal' });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to delete deal' });
  }
});

// GET /api/crm/pipeline - Get pipeline stages and deals
router.get('/pipeline', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    // Get all deals grouped by stage
    const { data: deals, error } = await getDealsWithClients(orgId, true);

    if (error) {
      console.error('Error fetching pipeline:', error);
      return res.status(500).json({ error: 'Failed to fetch pipeline' });
    }

    // Define pipeline stages (máx. 4 secciones).
    // Las etapas legacy se normalizan al agrupar: proposal -> negotiation,
    // closed_won / closed_lost -> closed (el resultado se conserva en rawStage/outcome).
    const stages = [
      { id: 'prospecting', name: 'Prospectación', color: '#6366f1' },
      { id: 'qualification', name: 'Calificación', color: '#8b5cf6' },
      { id: 'negotiation', name: 'Negociación', color: '#f59e0b' },
      { id: 'closed', name: 'Cerrado', color: '#10b981' }
    ];

    const normalizeStage = (stage: string) => {
      if (stage === 'proposal') return 'negotiation';
      if (stage === 'closed_won' || stage === 'closed_lost') return 'closed';
      return stage;
    };

    // Group deals by stage
    const pipeline = stages.map(stage => ({
      ...stage,
      deals: (deals || [])
        .filter((deal: any) => normalizeStage(deal.stage) === stage.id)
        .map((deal: any) => ({
          ...deal,
          rawStage: deal.stage,
          stage: normalizeStage(deal.stage),
          outcome: deal.stage === 'closed_won' ? 'won' : deal.stage === 'closed_lost' ? 'lost' : null
        }))
    }));

    res.json(pipeline);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch pipeline' });
  }
});

// GET /api/crm/dashboard - Get CRM dashboard metrics
router.get('/dashboard', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    // Get total clients
    const { data: clients, error: clientsError } = await supabase
      .from('crm_clients')
      .select('id, status')
      .eq('organization_id', orgId);

    if (clientsError) {
      console.error('Error fetching clients:', clientsError);
      return res.status(500).json({ error: 'Failed to fetch metrics' });
    }

    // Get total deals
    const { data: deals, error: dealsError } = await supabase
      .from('crm_deals')
      .select('id, stage, value, client_id')
      .eq('organization_id', orgId);

    if (dealsError) {
      console.error('Error fetching deals:', dealsError);
      return res.status(500).json({ error: 'Failed to fetch metrics' });
    }

    // Calculate metrics
    const totalDeals = deals?.length || 0;

    // "Clientes potenciales": oportunidades abiertas (deals sin cerrar), sin duplicar con
    // los clientes ya registrados en la tabla crm_clients (evita doble conteo).
    const registeredClientIds = new Set((clients || []).map((c: any) => c.id));
    const potentialClientIds = new Set<string>();
    (deals || [])
      .filter((d: any) => d.stage !== 'closed_won' && d.stage !== 'closed_lost')
      .forEach((d: any) => {
        if (d.client_id && !registeredClientIds.has(d.client_id)) potentialClientIds.add(d.client_id);
      });
    const totalClients = (clients?.length || 0) + potentialClientIds.size;
    
    // Count clients by status
    const clientsByStatus = {
      lead: (clients || []).filter((c: any) => c.status === 'lead').length,
      prospect: (clients || []).filter((c: any) => c.status === 'prospect').length,
      customer: (clients || []).filter((c: any) => c.status === 'customer').length,
      churned: (clients || []).filter((c: any) => c.status === 'churned').length
    };

    // Count deals by stage (mismas 4 etapas normalizadas del pipeline)
    const normalizeStage = (stage: string) => {
      if (stage === 'proposal') return 'negotiation';
      if (stage === 'closed_won' || stage === 'closed_lost') return 'closed';
      return stage;
    };
    const dealsByStage = {
      prospecting: (deals || []).filter((d: any) => normalizeStage(d.stage) === 'prospecting').length,
      qualification: (deals || []).filter((d: any) => normalizeStage(d.stage) === 'qualification').length,
      negotiation: (deals || []).filter((d: any) => normalizeStage(d.stage) === 'negotiation').length,
      closed: (deals || []).filter((d: any) => normalizeStage(d.stage) === 'closed').length
    };

    // Mantener totalValue por compatibilidad; pipelineValue solo incluye deals abiertos.
    const totalValue = (deals || []).reduce((sum: number, deal: any) => sum + (deal.value || 0), 0);
    const pipelineValue = (deals || [])
      .filter((deal: any) => deal.stage !== 'closed_won' && deal.stage !== 'closed_lost')
      .reduce((sum: number, deal: any) => sum + (deal.value || 0), 0);
    const wonValue = (deals || []).filter((d: any) => d.stage === 'closed_won').reduce((sum: number, deal: any) => sum + (deal.value || 0), 0);
    const lostValue = (deals || []).filter((d: any) => d.stage === 'closed_lost').reduce((sum: number, deal: any) => sum + (deal.value || 0), 0);

    res.json({
      totalClients,
      totalDeals,
      potentialClients: potentialClientIds.size,
      clientsByStatus,
      dealsByStage,
      totalValue,
      pipelineValue,
      wonValue,
      lostValue,
      conversionRate: totalClients > 0 ? Math.round((clientsByStatus.customer / totalClients) * 100) : 0
    });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch dashboard metrics' });
  }
});

export default router;
