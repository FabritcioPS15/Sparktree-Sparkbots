import express from 'express';
import { multiWhatsAppService } from './multiWhatsAppService';
import { supabase } from '../../core/config/supabase';
import { requirePermission } from '../../access/access.middleware';

const router = express.Router();

// Las conexiones WhatsApp (Baileys) pertenecen a la organización activa
// (req.organizationId, validada por authenticateToken + membership).
// Nunca se confía en user_id para autorización: user_id solo registra
// qué miembro creó la conexión.

// Verifica que una conexión en memoria pertenezca a la organización activa.
// Si no está en memoria, valida contra la tabla whatsapp_connections.
async function connectionInOrg(connectionId: string, organizationId: string) {
  const connection = multiWhatsAppService.getConnection(connectionId);
  if (connection) {
    return connection.organizationId === organizationId ? connection : null;
  }

  const { data } = await supabase
    .from('whatsapp_connections')
    .select('id, organization_id, display_name, phone_number, status, user_id')
    .eq('id', connectionId)
    .eq('organization_id', organizationId)
    .maybeSingle();

  return data || null;
}

// GET /api/multi-whatsapp/connections
router.get('/connections', requirePermission('integrations.read'), async (req: any, res: any) => {
  try {
    const { data: connections, error } = await supabase
      .from('whatsapp_connections')
      .select('*')
      .eq('organization_id', req.organizationId)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    // El status en memoria es la fuente de verdad mientras el servidor corre:
    // la columna en DB puede quedar desactualizada si el proceso se reinició
    // sin sesión restaurable.
    const liveConnections = (connections || []).map((conn: any) => {
      const live = multiWhatsAppService.getConnection(conn.id);
      return live ? { ...conn, status: live.status, phone_number: live.phoneNumber || conn.phone_number } : conn;
    });

    res.json(liveConnections);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/multi-whatsapp/connections
router.post('/connections', requirePermission('integrations.manage'), async (req: any, res: any) => {
  try {
    const { displayName } = req.body;

    if (!displayName || displayName.trim().length === 0) {
      return res.status(400).json({ error: 'Display name is required' });
    }

    const connection = await multiWhatsAppService.createConnection(
      req.user.id,
      displayName.trim(),
      req.organizationId
    );

    res.status(201).json(connection);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// GET /api/multi-whatsapp/connections/:id/qr
router.get('/connections/:id/qr', requirePermission('integrations.read'), async (req: any, res: any) => {
  try {
    const { id } = req.params;

    const owned = await connectionInOrg(id, req.organizationId);
    if (!owned) {
      return res.status(404).json({ error: 'Connection not found' });
    }

    const qrImage = await multiWhatsAppService.getConnectionQR(id, req.organizationId);

    if (!qrImage) {
      return res.status(404).json({ error: 'QR not available' });
    }

    res.json({ qr: qrImage });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// GET /api/multi-whatsapp/connections/:id/status
router.get('/connections/:id/status', requirePermission('integrations.read'), async (req: any, res: any) => {
  try {
    const { id } = req.params;

    const connection = multiWhatsAppService.getConnection(id);

    if (!connection || connection.organizationId !== req.organizationId) {
      return res.status(404).json({ error: 'Connection not found' });
    }

    res.json({
      id: connection.id,
      status: connection.status,
      displayName: connection.displayName,
      phoneNumber: connection.phoneNumber,
      lastConnectedAt: connection.lastConnectedAt
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/multi-whatsapp/connections/:id
router.delete('/connections/:id', requirePermission('integrations.manage'), async (req: any, res: any) => {
  try {
    const { id } = req.params;

    const owned = await connectionInOrg(id, req.organizationId);
    if (!owned) {
      return res.status(404).json({ error: 'Connection not found' });
    }

    await multiWhatsAppService.deleteConnection(id, req.organizationId);

    res.json({ message: 'Connection deleted successfully' });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// POST /api/multi-whatsapp/connections/:id/assign-flow
router.post('/connections/:id/assign-flow', requirePermission('integrations.manage'), async (req: any, res: any) => {
  try {
    const { id } = req.params;
    const { flowId } = req.body;

    if (!flowId) {
      return res.status(400).json({ error: 'Flow ID is required' });
    }

    // Verify connection belongs to the active organization
    const connection = await connectionInOrg(id, req.organizationId);
    if (!connection) {
      return res.status(404).json({ error: 'Connection not found' });
    }

    // Verify flow belongs to the active organization (req.organizationId,
    // no la organización principal del usuario)
    const { data: flow, error: flowError } = await supabase
      .from('flows')
      .select('*')
      .eq('id', flowId)
      .eq('organization_id', req.organizationId)
      .single();

    if (flowError || !flow) {
      return res.status(404).json({ error: 'Flow not found' });
    }

    // Create flow assignment
    const { data: assignment, error: assignError } = await supabase
      .from('flow_assignments')
      .upsert({
        flow_id: flowId,
        whatsapp_connection_id: id,
        is_active: true
      }, {
        onConflict: 'flow_id,whatsapp_connection_id'
      })
      .select()
      .single();

    if (assignError) {
      return res.status(500).json({ error: assignError.message });
    }

    res.json(assignment);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/multi-whatsapp/connections/:id/flows
router.get('/connections/:id/flows', requirePermission('integrations.read'), async (req: any, res: any) => {
  try {
    const { id } = req.params;

    // Verify connection belongs to the active organization
    const connection = await connectionInOrg(id, req.organizationId);
    if (!connection) {
      return res.status(404).json({ error: 'Connection not found' });
    }

    // Get assigned flows (solo flows de la organización activa)
    const { data: assignments, error } = await supabase
      .from('flow_assignments')
      .select(`
        flows!inner(*)
      `)
      .eq('whatsapp_connection_id', id)
      .eq('is_active', true)
      .eq('flows.organization_id', req.organizationId);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const flows = assignments?.map(a => a.flows) || [];
    res.json(flows);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/multi-whatsapp/connections/:id/test-message
router.post('/connections/:id/test-message', requirePermission('integrations.manage'), async (req: any, res: any) => {
  try {
    const { id } = req.params;
    const { to, message } = req.body;

    if (!to || !message) {
      return res.status(400).json({ error: 'To and message are required' });
    }

    // Verify connection belongs to the active organization
    const connection = multiWhatsAppService.getConnection(id);
    if (!connection || connection.organizationId !== req.organizationId) {
      return res.status(404).json({ error: 'Connection not found' });
    }

    if (connection.status !== 'connected') {
      return res.status(400).json({ error: 'Connection is not active' });
    }

    const waService = multiWhatsAppService.createWaServiceAdapter(connection);
    const result = await waService.sendTextMessage(to, message);

    res.json({ success: true, result });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Initialize organization connections on demand
router.post('/initialize', requirePermission('integrations.manage'), async (req: any, res: any) => {
  try {
    await multiWhatsAppService.initializeOrganizationConnections(req.organizationId);
    res.json({ message: 'Organization connections initialized' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
