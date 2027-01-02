import { Router, Response } from 'express';
import { internalNotesService, NoteError, NOTE_ENTITY_TYPES, NoteEntityType } from './internalNotesService';
import { tenantMiddleware, TenantRequest } from '../../core/middleware/tenant';

const router = Router();

const fail = (res: Response, error: any, fallback: string) => {
  const schemaUnavailable = error?.code === '42703'
    || error?.code === 'PGRST204'
    || /column .* does not exist/i.test(error?.message || '');
  if (schemaUnavailable) {
    res.status(503).json({ error: 'Las notas por cliente requieren aplicar la migración 022_internal_notes_collaboration.sql.' });
    return;
  }
  const status = error instanceof NoteError ? error.statusCode : 500;
  if (status >= 500) console.error(fallback, error);
  res.status(status).json({ error: status >= 500 ? fallback : error.message });
};

const actorRole = (req: TenantRequest) => req.user?.role;

// GET /api/internal-notes/members/mentionable — miembros activos para @menciones
router.get('/members/mentionable', tenantMiddleware, async (req: TenantRequest, res: Response) => {
  try {
    const orgId = req.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    res.json(await internalNotesService.listMentionableMembers(orgId));
  } catch (error: any) {
    fail(res, error, 'No se pudo cargar el equipo');
  }
});

// GET /api/internal-notes?entityType=&entityId= — notas de una entidad
router.get('/', tenantMiddleware, async (req: TenantRequest, res: Response) => {
  try {
    const orgId = req.organizationId;
    const userId = req.userId as string | undefined;
    const { entityType, entityId } = req.query;

    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    if (!userId) return res.status(400).json({ error: 'User ID required' });
    if (!entityType || !entityId) {
      return res.status(400).json({ error: 'entityType and entityId are required' });
    }
    if (!NOTE_ENTITY_TYPES.includes(entityType as NoteEntityType)) {
      return res.status(400).json({ error: 'Tipo de entidad inválido' });
    }

    const notes = await internalNotesService.listEntityNotes(
      orgId,
      userId,
      actorRole(req),
      entityType as NoteEntityType,
      entityId as string
    );
    res.json(notes);
  } catch (error: any) {
    fail(res, error, 'Error fetching internal notes');
  }
});

// POST /api/internal-notes — crear nota o respuesta
// Acepta el formato nuevo {entityType, entityId, ...} y el legacy {conversationId, ...}
router.post('/', tenantMiddleware, async (req: TenantRequest, res: Response) => {
  try {
    const orgId = req.organizationId;
    const userId = req.userId as string | undefined;
    const body = req.body || {};

    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    if (!userId) return res.status(400).json({ error: 'User ID required' });

    const entityType: NoteEntityType = body.entityType || (body.conversationId ? 'conversation' : null as any);
    const entityId = body.entityId || body.conversationId;
    if (!entityType || !NOTE_ENTITY_TYPES.includes(entityType)) {
      return res.status(400).json({ error: 'entityType is required' });
    }
    if (!entityId) return res.status(400).json({ error: 'Entity ID required' });
    if (!body.note || !String(body.note).trim()) {
      return res.status(400).json({ error: 'Note content required' });
    }

    const note = await internalNotesService.createNote(orgId, userId, actorRole(req), {
      entityType,
      entityId,
      note: body.note,
      isVisibleToAll: body.isVisibleToAll,
      parentId: body.parentId || null,
      mentionedUserIds: Array.isArray(body.mentionedUserIds) ? body.mentionedUserIds : [],
      viewerIds: Array.isArray(body.viewerIds) ? body.viewerIds : [],
    });
    res.json({ message: 'Note created successfully', note });
  } catch (error: any) {
    fail(res, error, 'Error creating internal note');
  }
});

// GET /api/internal-notes/conversation/:conversationId — legacy por conversación
router.get('/conversation/:conversationId', tenantMiddleware, async (req: TenantRequest, res: Response) => {
  try {
    const orgId = req.organizationId;
    const userId = req.userId as string | undefined;
    const { conversationId } = req.params;

    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    if (!userId) return res.status(400).json({ error: 'User ID required' });

    const notes = await internalNotesService.listEntityNotes(orgId, userId, actorRole(req), 'conversation', conversationId);
    res.json(notes);
  } catch (error: any) {
    fail(res, error, 'Error fetching internal notes');
  }
});

// GET /api/internal-notes/:conversationId — legacy (compatibilidad)
router.get('/:conversationId', tenantMiddleware, async (req: TenantRequest, res: Response) => {
  try {
    const orgId = req.organizationId;
    const userId = req.userId as string | undefined;
    const { conversationId } = req.params;

    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    if (!userId) return res.status(400).json({ error: 'User ID required' });

    const notes = await internalNotesService.listEntityNotes(orgId, userId, actorRole(req), 'conversation', conversationId as string);
    res.json(notes);
  } catch (error: any) {
    fail(res, error, 'Error fetching internal notes');
  }
});

// PUT /api/internal-notes/:noteId — editar nota o respuesta
router.put('/:noteId', tenantMiddleware, async (req: TenantRequest, res: Response) => {
  try {
    const orgId = req.organizationId;
    const userId = req.userId as string | undefined;
    const { noteId } = req.params;
    const body = req.body || {};

    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    if (!userId) return res.status(400).json({ error: 'User ID required' });
    if (body.note !== undefined && !String(body.note).trim()) {
      return res.status(400).json({ error: 'Note content required' });
    }

    const note = await internalNotesService.updateNote(orgId, userId, actorRole(req), noteId as string, {
      note: body.note,
      isVisibleToAll: body.isVisibleToAll,
      mentionedUserIds: Array.isArray(body.mentionedUserIds) ? body.mentionedUserIds : undefined,
      viewerIds: Array.isArray(body.viewerIds) ? body.viewerIds : undefined,
    });
    res.json({ message: 'Note updated successfully', note });
  } catch (error: any) {
    fail(res, error, 'Error updating internal note');
  }
});

// DELETE /api/internal-notes/:noteId — soft delete (autor o admin)
router.delete('/:noteId', tenantMiddleware, async (req: TenantRequest, res: Response) => {
  try {
    const orgId = req.organizationId;
    const userId = req.userId as string | undefined;
    const { noteId } = req.params;

    if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
    if (!userId) return res.status(400).json({ error: 'User ID required' });

    const result = await internalNotesService.deleteNote(orgId, userId, actorRole(req), noteId as string);
    res.json(result);
  } catch (error: any) {
    fail(res, error, 'Error deleting internal note');
  }
});

export default router;
