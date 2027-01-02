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

async function getPrimaryContactId(orgId: string, contactId: string): Promise<string> {
  const { data, error } = await supabase
    .from('crm_contact_identity_links')
    .select('primary_contact_id')
    .eq('organization_id', orgId)
    .eq('contact_id', contactId)
    .maybeSingle();
  if (error) throw error;
  return data?.primary_contact_id || contactId;
}

// Perfiles de canal vinculados manualmente a una sola persona del CRM.
router.get('/contacts/:contactId/identities', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    const { contactId } = req.params;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { data: contact, error: contactError } = await supabase
      .from('contacts')
      .select('id')
      .eq('id', contactId)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (contactError) throw contactError;
    if (!contact) return res.status(404).json({ error: 'Contacto no encontrado en esta organización.' });

    const primaryContactId = await getPrimaryContactId(orgId, contactId);
    const { data: links, error: linksError } = await supabase
      .from('crm_contact_identity_links')
      .select('contact_id')
      .eq('organization_id', orgId)
      .eq('primary_contact_id', primaryContactId);
    if (linksError) throw linksError;

    const contactIds = [...new Set([primaryContactId, ...(links || []).map((link: any) => link.contact_id)])];
    const { data: contacts, error: contactsError } = await supabase
      .from('contacts')
      .select('id, profile_name, phone_number, platform_type, profile_picture, custom_attributes, bot_state, last_active_at')
      .eq('organization_id', orgId)
      .in('id', contactIds);
    if (contactsError) throw contactsError;

    res.json({
      primaryContactId,
      contacts: (contacts || []).map((row: any) => ({ ...row, isPrimary: row.id === primaryContactId })),
    });
  } catch (error: any) {
    console.error('[CRM] Failed to load linked channel profiles:', error);
    res.status(500).json({ error: 'No se pudieron cargar los perfiles vinculados. Revisa que la migración 023 esté aplicada.' });
  }
});

router.post('/contacts/:contactId/identities', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    const actorId = (req as any).userId;
    const { contactId } = req.params;
    const linkedContactId = req.body?.linkedContactId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });
    if (typeof linkedContactId !== 'string' || !linkedContactId || linkedContactId === contactId) {
      return res.status(400).json({ error: 'Selecciona otro perfil para vincular.' });
    }

    const { data: contacts, error: contactsError } = await supabase
      .from('contacts')
      .select('id')
      .eq('organization_id', orgId)
      .in('id', [contactId, linkedContactId]);
    if (contactsError) throw contactsError;
    if ((contacts || []).length !== 2) return res.status(404).json({ error: 'Uno de los perfiles no pertenece a esta organización.' });

    const primaryContactId = await getPrimaryContactId(orgId, contactId);
    const targetPrimaryContactId = await getPrimaryContactId(orgId, linkedContactId);
    if (primaryContactId === targetPrimaryContactId) {
      return res.status(409).json({ error: 'Estos perfiles ya pertenecen a la misma persona.' });
    }

    const { data: targetLinks, error: targetLinksError } = await supabase
      .from('crm_contact_identity_links')
      .select('contact_id')
      .eq('organization_id', orgId)
      .eq('primary_contact_id', targetPrimaryContactId);
    if (targetLinksError) throw targetLinksError;

    const targetGroupIds = [...new Set([targetPrimaryContactId, ...(targetLinks || []).map((link: any) => link.contact_id)])];
    const { error: upsertError } = await supabase
      .from('crm_contact_identity_links')
      .upsert(targetGroupIds.map((id) => ({
        organization_id: orgId,
        contact_id: id,
        primary_contact_id: primaryContactId,
        linked_by: actorId || null,
      })), { onConflict: 'organization_id,contact_id' });
    if (upsertError) throw upsertError;

    res.json({ success: true, primaryContactId });
  } catch (error: any) {
    console.error('[CRM] Failed to link channel profiles:', error);
    res.status(500).json({ error: 'No se pudieron vincular los perfiles. Revisa que la migración 023 esté aplicada.' });
  }
});

router.delete('/contacts/:contactId/identities/:linkedContactId', async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    const { contactId, linkedContactId } = req.params;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const primaryContactId = await getPrimaryContactId(orgId, contactId);
    if (linkedContactId === primaryContactId) {
      return res.status(400).json({ error: 'El perfil principal no se puede desvincular desde aquí.' });
    }
    const { data, error } = await supabase
      .from('crm_contact_identity_links')
      .delete()
      .eq('organization_id', orgId)
      .eq('primary_contact_id', primaryContactId)
      .eq('contact_id', linkedContactId)
      .select('contact_id')
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'El perfil no estaba vinculado a esta persona.' });
    res.json({ success: true });
  } catch (error: any) {
    console.error('[CRM] Failed to unlink channel profile:', error);
    res.status(500).json({ error: 'No se pudo desvincular el perfil. Revisa que la migración 023 esté aplicada.' });
  }
});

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

    // Leer por páginas para que el límite de filas de PostgREST no deje
    // incompletos los totales de organizaciones con más de 1.000 registros.
    const fetchAll = async (table: 'crm_clients' | 'crm_deals' | 'campaigns' | 'reminders', columns: string) => {
      const rows: any[] = [];
      const pageSize = 1000;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.from(table)
          .select(columns)
          .eq('organization_id', orgId)
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < pageSize) break;
      }
      return rows;
    };
    const [clients, deals] = await Promise.all([
      fetchAll('crm_clients', 'id, status, source'),
      fetchAll('crm_deals', 'id, stage, value, client_id'),
    ]);

    const countAudienceRows = async (
      parentTable: 'campaigns' | 'reminders',
      audienceTable: 'campaign_contacts' | 'reminder_contacts',
      foreignKey: 'campaign_id' | 'reminder_id',
    ) => {
      const parents = await fetchAll(parentTable, 'id');
      const ids = parents.map((row: any) => row.id).filter(Boolean);
      let total = 0;
      for (let offset = 0; offset < ids.length; offset += 500) {
        const chunk = ids.slice(offset, offset + 500);
        const { count, error } = await supabase.from(audienceTable)
          .select('id', { count: 'exact', head: true })
          .in(foreignKey, chunk);
        if (error) throw error;
        total += count || 0;
      }
      return total;
    };
    const [channelContacts, campaignRecipients, reminderRecipients] = await Promise.all([
      supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('organization_id', orgId),
      countAudienceRows('campaigns', 'campaign_contacts', 'campaign_id'),
      countAudienceRows('reminders', 'reminder_contacts', 'reminder_id'),
    ]);
    if (channelContacts.error) throw channelContacts.error;

    // Calculate metrics
    const totalDeals = deals.length;

    // Los totales de clientes salen del estado CRM del registro; las oportunidades
    // se contabilizan aparte para no sumar dos veces al mismo cliente.
    const totalClients = clients.length;
    
    // Count clients by status
    const clientsByStatus = {
      lead: clients.filter((c: any) => c.status === 'lead').length,
      prospect: clients.filter((c: any) => c.status === 'prospect').length,
      customer: clients.filter((c: any) => c.status === 'customer').length,
      churned: clients.filter((c: any) => c.status === 'churned').length
    };

    // Count deals by stage (mismas 4 etapas normalizadas del pipeline)
    const normalizeStage = (stage: string) => {
      if (stage === 'proposal') return 'negotiation';
      if (stage === 'closed_won' || stage === 'closed_lost') return 'closed';
      return stage;
    };
    const dealsByStage = {
      prospecting: deals.filter((d: any) => normalizeStage(d.stage) === 'prospecting').length,
      qualification: deals.filter((d: any) => normalizeStage(d.stage) === 'qualification').length,
      negotiation: deals.filter((d: any) => normalizeStage(d.stage) === 'negotiation').length,
      closed: deals.filter((d: any) => normalizeStage(d.stage) === 'closed').length
    };

    // Mantener totalValue por compatibilidad; pipelineValue solo incluye deals abiertos.
    const totalValue = deals.reduce((sum: number, deal: any) => sum + (Number(deal.value) || 0), 0);
    const pipelineValue = deals
      .filter((deal: any) => deal.stage !== 'closed_won' && deal.stage !== 'closed_lost')
      .reduce((sum: number, deal: any) => sum + (Number(deal.value) || 0), 0);
    const wonValue = deals.filter((d: any) => d.stage === 'closed_won').reduce((sum: number, deal: any) => sum + (Number(deal.value) || 0), 0);
    const lostValue = deals.filter((d: any) => d.stage === 'closed_lost').reduce((sum: number, deal: any) => sum + (Number(deal.value) || 0), 0);
    const activeClientBase = clientsByStatus.lead + clientsByStatus.prospect + clientsByStatus.customer;

    res.json({
      totalClients,
      totalDeals,
      openDeals: deals.filter((deal: any) => deal.stage !== 'closed_won' && deal.stage !== 'closed_lost').length,
      closedDeals: deals.filter((deal: any) => deal.stage === 'closed_won' || deal.stage === 'closed_lost').length,
      wonDeals: deals.filter((deal: any) => deal.stage === 'closed_won').length,
      potentialClients: clientsByStatus.lead + clientsByStatus.prospect,
      contactSources: {
        crmManual: clients.filter((client: any) => !client.source || client.source === 'manual').length,
        crmOtherSources: clients.filter((client: any) => Boolean(client.source) && client.source !== 'manual').length,
        channelContacts: channelContacts.count || 0,
        campaignRecipients,
        reminderRecipients,
      },
      clientsByStatus,
      dealsByStage,
      totalValue,
      pipelineValue,
      wonValue,
      lostValue,
      // Conversión de cartera activa: clientes / (leads + prospectos + clientes).
      // Los clientes perdidos no forman parte de la base activa.
      conversionRate: activeClientBase > 0 ? Math.round((clientsByStatus.customer / activeClientBase) * 100) : 0
    });
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch dashboard metrics' });
  }
});

export default router;
