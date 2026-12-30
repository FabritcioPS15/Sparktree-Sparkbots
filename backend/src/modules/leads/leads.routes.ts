import express from 'express';
import { supabase } from '../../core/config/supabase';
import { tenantMiddleware } from '../../shared/middleware/tenant.middleware';
import { requirePermission } from '../../access/access.middleware';

const router = express.Router();

// Misma lógica que "Clientes potenciales" en el CRM:
// flag is_potential_lead / potential en custom_attributes o tag "potencial".
const isPotentialLead = (attrs: any): boolean => {
  if (!attrs || typeof attrs !== 'object') return false;
  if (attrs.is_potential_lead === true || attrs.potential === true) return true;
  const tags = Array.isArray(attrs.tags) ? attrs.tags : [];
  return tags.some((t: any) => typeof t === 'string' && /potencial|potential/i.test(t));
};

router.get('/', tenantMiddleware.use.bind(tenantMiddleware), async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const limit = Math.min(parseInt(req.query.limit as string) || 500, 500);

    const { data: contacts, error } = await supabase
      .from('contacts')
      .select('id, phone_number, profile_name, custom_attributes, last_active_at, created_at')
      .eq('organization_id', orgId)
      .order('last_active_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error fetching leads:', error);
      return res.status(500).json({ error: 'Failed to fetch leads' });
    }

    const leads = (contacts || []).filter((c: any) => isPotentialLead(c.custom_attributes));
    const contactIds = leads.map((l: any) => l.id);

    // Última conversación por contacto para poder abrir el chat desde el lead.
    const conversationByContact = new Map<string, string>();
    if (contactIds.length > 0) {
      const { data: conversations, error: convError } = await supabase
        .from('conversations')
        .select('id, contact_id')
        .eq('organization_id', orgId)
        .in('contact_id', contactIds)
        .order('last_message_at', { ascending: false });

      if (convError) {
        console.error('Error fetching lead conversations:', convError);
      } else {
        for (const conv of conversations || []) {
          if (conv.contact_id && !conversationByContact.has(conv.contact_id)) {
            conversationByContact.set(conv.contact_id, conv.id);
          }
        }
      }
    }

    res.json(leads.map((l: any) => ({
      ...l,
      conversation_id: conversationByContact.get(l.id) || null,
    })));
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to fetch leads' });
  }
});

// PATCH /api/leads/:id - Actualiza nombre, teléfono y email del contacto lead.
router.patch('/:id', requirePermission('leads.update'), async (req, res) => {
  try {
    const orgId = (req as any).organizationId;
    if (!orgId) return res.status(404).json({ error: 'Organization not found' });

    const { id } = req.params;
    const { name, phone, email } = req.body || {};

    const { data: contact, error: fetchError } = await supabase
      .from('contacts')
      .select('id, custom_attributes')
      .eq('id', id)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (fetchError) {
      console.error('Error fetching lead:', fetchError);
      return res.status(500).json({ error: 'Failed to fetch lead' });
    }
    if (!contact) return res.status(404).json({ error: 'Lead not found' });

    const attrs = { ...((contact.custom_attributes as any) || {}) };
    if (email !== undefined) {
      if (email && String(email).trim()) attrs.email = String(email).trim();
      else delete attrs.email;
    }

    const updates: Record<string, any> = { custom_attributes: attrs };
    if (name !== undefined) updates.profile_name = String(name).trim() || null;
    if (phone !== undefined && String(phone).trim()) updates.phone_number = String(phone).trim();

    const { data: updated, error: updateError } = await supabase
      .from('contacts')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select('id, phone_number, profile_name, custom_attributes, last_active_at, created_at')
      .single();

    if (updateError) {
      console.error('Error updating lead:', updateError);
      return res.status(500).json({ error: 'Failed to update lead' });
    }

    res.json(updated);
  } catch (err) {
    console.error('Detailed Error:', err);
    res.status(500).json({ error: 'Failed to update lead' });
  }
});

export default router;
