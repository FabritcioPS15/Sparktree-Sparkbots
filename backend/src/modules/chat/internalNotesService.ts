import { supabase } from '../../core/config/supabase';
import { normalizeRole } from '../../access/catalog';
import { isMissingRelation } from '../../access/membership';
import { notificationService } from '../notifications/notification.service';
import { activitiesService } from '../tasks/activities.service';
import { organizationService } from '../onboarding/organization.service';

// H4 — Notas internas colaborativas: multi-entidad, respuestas de un nivel,
// menciones @usuario, visibilidad granular y notificaciones.

export type NoteEntityType = 'conversation' | 'contact' | 'client' | 'deal' | 'task';

export const NOTE_ENTITY_TYPES: readonly NoteEntityType[] = ['conversation', 'contact', 'client', 'deal', 'task'];

const ENTITY_TABLES: Record<NoteEntityType, string> = {
  conversation: 'conversations',
  contact: 'contacts',
  client: 'crm_clients',
  deal: 'crm_deals',
  task: 'organization_tasks',
};

// Ruta del frontend a la que apunta la notificación de mención.
const ENTITY_PATHS: Record<NoteEntityType, (id: string) => string> = {
  conversation: (id) => `/conversations/${id}`,
  contact: () => '/clients',
  client: () => '/clients',
  deal: () => '/pipeline',
  task: () => '/tasks',
};

// Campo de organization_activities que corresponde a cada entidad.
const ACTIVITY_FIELDS: Record<NoteEntityType, string> = {
  conversation: 'conversation_id',
  contact: 'contact_id',
  client: 'client_id',
  deal: 'deal_id',
  task: 'task_id',
};

const MAX_NOTE_LENGTH = 5000;
const MAX_MENTIONS = 20;
const MAX_VIEWERS = 50;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class NoteError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'NoteError';
    this.statusCode = statusCode;
  }
}

export interface NoteUser {
  id: string;
  name?: string | null;
  full_name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
}

export interface InternalNoteRecord {
  id: string;
  organization_id: string;
  conversation_id: string | null;
  parent_id: string | null;
  entity_type: NoteEntityType;
  entity_id: string;
  user_id: string;
  note: string;
  is_visible_to_all: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  author?: NoteUser | null;
  mentions?: Array<{ user_id: string; name?: string | null; email?: string | null }>;
  viewers?: Array<{ user_id: string; name?: string | null; email?: string | null }>;
  replies?: InternalNoteRecord[];
}

interface ViewerContext {
  userId: string;
  isAdmin: boolean;
}

const isUuid = (value: string) => UUID_RE.test(value);

/**
 * La migración 022 (entity_type, parent_id, deleted_at, mentions, viewers)
 * puede no estar aplicada aún en un entorno pre-instalación. Estos helpers
 * detectan columnas/tablas ausentes para degradar a notas legacy por
 * conversation_id sin romper el módulo.
 */
const isMissingColumn = (error: any): boolean =>
  error?.code === '42703'
  || error?.code === 'PGRST204'
  || /column .* does not exist/i.test(error?.message || '');

function isAdminRole(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return normalized === 'admin' || normalized === 'super_admin';
}

function displayName(user?: { name?: string | null; full_name?: string | null; email?: string | null } | null): string {
  return user?.full_name || user?.name || user?.email || 'Un usuario';
}

export class InternalNotesService {
  /** La entidad debe existir y pertenecer a la organización (anti-IDOR). */
  private async assertEntityInOrg(organizationId: string, entityType: NoteEntityType, entityId: string): Promise<void> {
    if (!NOTE_ENTITY_TYPES.includes(entityType)) throw new NoteError('Tipo de entidad inválido');
    if (!isUuid(entityId)) throw new NoteError('Entidad inválida');
    const { data, error } = await supabase
      .from(ENTITY_TABLES[entityType])
      .select('id')
      .eq('id', entityId)
      .eq('organization_id', organizationId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NoteError('Entidad no encontrada en la organización', 404);
  }

  /**
   * Devuelve el subconjunto de userIds que son miembros activos de la org.
   * Fallback al modelo legacy users.organization_id si la tabla de
   * membresías aún no existe (mismo patrón que access/membership).
   */
  private async getActiveMemberIds(organizationId: string, userIds: string[]): Promise<Set<string>> {
    const unique = [...new Set(userIds.filter(isUuid))];
    if (unique.length === 0) return new Set();

    const { data: members, error } = await supabase
      .from('organization_members')
      .select('user_id')
      .eq('organization_id', organizationId)
      .eq('status', 'active')
      .in('user_id', unique);

    if (error) {
      if (!isMissingRelation(error)) throw error;
      const { data: users, error: userError } = await supabase
        .from('users')
        .select('id')
        .eq('organization_id', organizationId)
        .in('id', unique);
      if (userError) throw userError;
      return new Set((users || []).map((u: any) => u.id));
    }
    return new Set((members || []).map((m: any) => m.user_id));
  }

  private async assertUsersInOrg(organizationId: string, userIds: string[], field: string): Promise<void> {
    if (!userIds.length) return;
    const valid = await this.getActiveMemberIds(organizationId, userIds);
    const invalid = userIds.filter((id) => !valid.has(id));
    if (invalid.length > 0) {
      throw new NoteError(`${field} contiene usuarios que no son miembros activos de la organización`, 400);
    }
  }

  /**
   * Regla de visibilidad de una nota raíz:
   *   is_visible_to_all → toda la org.
   *   restringida       → autor + admins + viewers explícitos + mencionados.
   * Las respuestas heredan la visibilidad de su nota raíz.
   */
  private canViewNote(
    note: InternalNoteRecord,
    mentionUserIds: Map<string, Set<string>>,
    viewerUserIds: Map<string, Set<string>>,
    ctx: ViewerContext
  ): boolean {
    if (note.is_visible_to_all) return true;
    if (note.user_id === ctx.userId) return true;
    if (ctx.isAdmin) return true;
    if (viewerUserIds.get(note.id)?.has(ctx.userId)) return true;
    if (mentionUserIds.get(note.id)?.has(ctx.userId)) return true;
    return false;
  }

  private async fetchRelationMaps(organizationId: string, noteIds: string[]) {
    const mentionUserIds = new Map<string, Set<string>>();
    const viewerUserIds = new Map<string, Set<string>>();
    if (noteIds.length === 0) return { mentionUserIds, viewerUserIds };

    const [mentionsRes, viewersRes] = await Promise.all([
      supabase.from('internal_note_mentions').select('note_id, mentioned_user_id').eq('organization_id', organizationId).in('note_id', noteIds),
      supabase.from('internal_note_viewers').select('note_id, user_id').eq('organization_id', organizationId).in('note_id', noteIds),
    ]);
    if (mentionsRes.error) {
      if (!isMissingRelation(mentionsRes.error)) throw mentionsRes.error;
    } else {
      for (const row of mentionsRes.data || []) {
        if (!mentionUserIds.has(row.note_id)) mentionUserIds.set(row.note_id, new Set());
        mentionUserIds.get(row.note_id)!.add(row.mentioned_user_id);
      }
    }
    if (viewersRes.error) {
      if (!isMissingRelation(viewersRes.error)) throw viewersRes.error;
    } else {
      for (const row of viewersRes.data || []) {
        if (!viewerUserIds.has(row.note_id)) viewerUserIds.set(row.note_id, new Set());
        viewerUserIds.get(row.note_id)!.add(row.user_id);
      }
    }
    return { mentionUserIds, viewerUserIds };
  }

  private async fetchUsersMap(userIds: string[]): Promise<Map<string, NoteUser>> {
    const unique = [...new Set(userIds.filter(Boolean))];
    if (unique.length === 0) return new Map();
    const { data, error } = await supabase
      .from('users')
      .select('id, name, full_name, email, avatar_url')
      .in('id', unique);
    if (error) throw error;
    return new Map((data || []).map((u: any) => [u.id, u]));
  }

  private decorateNotes(
    notes: any[],
    mentionUserIds: Map<string, Set<string>>,
    viewerUserIds: Map<string, Set<string>>,
    usersMap: Map<string, NoteUser>
  ): InternalNoteRecord[] {
    return notes.map((row) => ({
      ...row,
      author: usersMap.get(row.user_id) || null,
      mentions: [...(mentionUserIds.get(row.id) || [])].map((user_id) => ({
        user_id,
        name: usersMap.get(user_id)?.name || usersMap.get(user_id)?.full_name || null,
        email: usersMap.get(user_id)?.email || null,
      })),
      viewers: [...(viewerUserIds.get(row.id) || [])].map((user_id) => ({
        user_id,
        name: usersMap.get(user_id)?.name || usersMap.get(user_id)?.full_name || null,
        email: usersMap.get(user_id)?.email || null,
      })),
    }));
  }

  /** Lista las notas raíz visibles para el usuario, con sus respuestas. */
  async listEntityNotes(
    organizationId: string,
    userId: string,
    role: string | undefined,
    entityType: NoteEntityType,
    entityId: string
  ): Promise<InternalNoteRecord[]> {
    await this.assertEntityInOrg(organizationId, entityType, entityId);

    let { data: rows, error } = await supabase
      .from('internal_notes')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true });

    if (error && isMissingColumn(error) && entityType === 'conversation') {
      // Pre-migración 022: notas planas por conversation_id.
      const legacy = await supabase
        .from('internal_notes')
        .select('*')
        .eq('organization_id', organizationId)
        .eq('conversation_id', entityId)
        .order('created_at', { ascending: false });
      if (legacy.error) throw legacy.error;
      rows = (legacy.data || []).map((r: any) => ({
        ...r,
        parent_id: r.parent_id || null,
        entity_type: r.entity_type || 'conversation',
        entity_id: r.entity_id || r.conversation_id,
      }));
      error = null;
    }
    if (error) throw error;
    if (!rows || rows.length === 0) return [];

    const noteIds = rows.map((r: any) => r.id);
    const { mentionUserIds, viewerUserIds } = await this.fetchRelationMaps(organizationId, noteIds);

    const ctx: ViewerContext = { userId, isAdmin: isAdminRole(role) };
    const roots = rows.filter((r: any) => !r.parent_id);
    const repliesByParent = new Map<string, any[]>();
    for (const row of rows) {
      if (row.parent_id) {
        if (!repliesByParent.has(row.parent_id)) repliesByParent.set(row.parent_id, []);
        repliesByParent.get(row.parent_id)!.push(row);
      }
    }

    const visibleRoots = roots.filter((r: any) =>
      this.canViewNote(r, mentionUserIds, viewerUserIds, ctx)
    );
    const visibleRootIds = new Set(visibleRoots.map((r: any) => r.id));

    // Usuarios a resolver: autores + mencionados + viewers de lo visible.
    const relatedUserIds = new Set<string>();
    for (const root of visibleRoots) {
      relatedUserIds.add(root.user_id);
      for (const uid of mentionUserIds.get(root.id) || []) relatedUserIds.add(uid);
      for (const uid of viewerUserIds.get(root.id) || []) relatedUserIds.add(uid);
      for (const reply of repliesByParent.get(root.id) || []) {
        relatedUserIds.add(reply.user_id);
        for (const uid of mentionUserIds.get(reply.id) || []) relatedUserIds.add(uid);
      }
    }
    const usersMap = await this.fetchUsersMap([...relatedUserIds]);

    const decoratedRoots = this.decorateNotes(visibleRoots, mentionUserIds, viewerUserIds, usersMap);
    const decoratedReplies = this.decorateNotes(
      rows.filter((r: any) => r.parent_id && visibleRootIds.has(r.parent_id)),
      mentionUserIds, viewerUserIds, usersMap
    );
    const repliesById = new Map(decoratedReplies.map((r) => [r.id, r]));

    return decoratedRoots.map((root) => ({
      ...root,
      replies: (repliesByParent.get(root.id) || [])
        .map((r: any) => repliesById.get(r.id))
        .filter(Boolean) as InternalNoteRecord[],
    }));
  }

  /** fetch de una nota tolerando la ausencia de deleted_at (pre-022). */
  private async fetchNoteRow(organizationId: string, noteId: string) {
    let query = supabase
      .from('internal_notes')
      .select('*')
      .eq('id', noteId)
      .eq('organization_id', organizationId)
      .is('deleted_at', null);
    let { data, error } = await query.maybeSingle();
    if (error && isMissingColumn(error)) {
      const legacy = await supabase
        .from('internal_notes')
        .select('*')
        .eq('id', noteId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      data = legacy.data;
      error = legacy.error;
    }
    return { data, error };
  }

  /** Obtiene una nota única si el usuario puede verla (raíz o respuesta). */
  async getNote(organizationId: string, userId: string, role: string | undefined, noteId: string): Promise<InternalNoteRecord> {
    if (!isUuid(noteId)) throw new NoteError('Nota no encontrada', 404);
    const { data: note, error } = await this.fetchNoteRow(organizationId, noteId);
    if (error) throw error;
    if (!note) throw new NoteError('Nota no encontrada', 404);

    // Para respuestas, la visibilidad la define la nota raíz.
    const rootId = note.parent_id || note.id;
    const { data: root, error: rootError } = await this.fetchNoteRow(organizationId, rootId);
    if (rootError) throw rootError;
    if (!root) throw new NoteError('Nota no encontrada', 404);

    const { mentionUserIds, viewerUserIds } = await this.fetchRelationMaps(organizationId, [root.id, note.id]);
    const ctx: ViewerContext = { userId, isAdmin: isAdminRole(role) };
    if (!this.canViewNote(root, mentionUserIds, viewerUserIds, ctx)) {
      throw new NoteError('No tienes permiso para ver esta nota', 403);
    }

    const usersMap = await this.fetchUsersMap([note.user_id, root.user_id]);
    const [decorated] = this.decorateNotes([note], mentionUserIds, viewerUserIds, usersMap);
    return decorated;
  }

  private async logActivity(
    organizationId: string,
    entityType: NoteEntityType,
    entityId: string,
    title: string,
    actorId: string
  ): Promise<void> {
    try {
      await activitiesService.createActivity(
        organizationId,
        { type: 'note', title, [ACTIVITY_FIELDS[entityType]]: entityId } as any,
        actorId
      );
    } catch (err) {
      // El timeline nunca debe romper la operación principal de notas.
      console.error('Error registrando actividad de nota interna:', err);
    }
  }

  private async notifyMentions(
    organizationId: string,
    actorId: string,
    actorName: string,
    note: InternalNoteRecord,
    mentionedUserIds: string[]
  ): Promise<void> {
    const targets = mentionedUserIds.filter((id) => id !== actorId);
    if (targets.length === 0) return;

    const excerpt = note.note.replace(/\s+/g, ' ').trim().slice(0, 140);
    const entityLabel = {
      conversation: 'una conversación',
      contact: 'un contacto',
      client: 'un cliente',
      deal: 'un deal',
      task: 'una tarea',
    }[note.entity_type];

    for (const targetId of targets) {
      try {
        await notificationService.publish(organizationId, actorId, {
          category: 'mentions',
          severity: 'info',
          title: `${actorName} te mencionó en una nota interna`,
          message: `${entityLabel}: “${excerpt}${note.note.length > 140 ? '…' : ''}”`,
          action: { label: 'Ver nota', path: ENTITY_PATHS[note.entity_type](note.entity_id) },
          audience: { userIds: [targetId] },
          scope: 'user',
          dedupeKey: `internal-note-mention:${note.id}:${targetId}`,
        });
      } catch (err) {
        console.error('Error notificando mención de nota:', err);
      }
    }
  }

  private async replaceMentions(
    organizationId: string,
    noteId: string,
    actorId: string,
    mentionedUserIds: string[]
  ): Promise<{ added: string[]; removed: string[] }> {
    const desired = [...new Set(mentionedUserIds.filter((id) => id !== actorId))];
    const { data: existing, error } = await supabase
      .from('internal_note_mentions')
      .select('mentioned_user_id')
      .eq('note_id', noteId)
      .eq('organization_id', organizationId);
    if (error) {
      if (!isMissingRelation(error)) throw error;
      // Tabla aún no existe (pre-022): no se pueden persistir menciones.
      return { added: [], removed: [] };
    }
    const current = new Set((existing || []).map((r: any) => r.mentioned_user_id));
    const added = desired.filter((id) => !current.has(id));
    const removed = [...current].filter((id) => !desired.includes(id));

    if (removed.length > 0) {
      const { error: delError } = await supabase
        .from('internal_note_mentions')
        .delete()
        .eq('note_id', noteId)
        .eq('organization_id', organizationId)
        .in('mentioned_user_id', removed);
      if (delError) throw delError;
    }
    if (added.length > 0) {
      const { error: insError } = await supabase
        .from('internal_note_mentions')
        .insert(added.map((userId) => ({
          organization_id: organizationId,
          note_id: noteId,
          mentioned_user_id: userId,
          created_by: actorId,
        })));
      if (insError) throw insError;
    }
    return { added, removed };
  }

  private async replaceViewers(
    organizationId: string,
    noteId: string,
    actorId: string,
    viewerIds: string[]
  ): Promise<void> {
    const desired = [...new Set(viewerIds.filter((id) => id !== actorId))];
    const { data: existing, error } = await supabase
      .from('internal_note_viewers')
      .select('user_id')
      .eq('note_id', noteId)
      .eq('organization_id', organizationId);
    if (error) {
      if (!isMissingRelation(error)) throw error;
      // Tabla aún no existe (pre-022).
      return;
    }
    const current = new Set((existing || []).map((r: any) => r.user_id));
    const added = desired.filter((id) => !current.has(id));
    const removed = [...current].filter((id) => !desired.includes(id));

    if (removed.length > 0) {
      const { error: delError } = await supabase
        .from('internal_note_viewers')
        .delete()
        .eq('note_id', noteId)
        .eq('organization_id', organizationId)
        .in('user_id', removed);
      if (delError) throw delError;
    }
    if (added.length > 0) {
      const { error: insError } = await supabase
        .from('internal_note_viewers')
        .insert(added.map((userId) => ({
          organization_id: organizationId,
          note_id: noteId,
          user_id: userId,
          created_by: actorId,
        })));
      if (insError) throw insError;
    }
  }

  async createNote(
    organizationId: string,
    userId: string,
    role: string | undefined,
    input: {
      entityType: NoteEntityType;
      entityId: string;
      note: string;
      isVisibleToAll?: boolean;
      parentId?: string | null;
      mentionedUserIds?: string[];
      viewerIds?: string[];
    }
  ): Promise<InternalNoteRecord> {
    const noteText = (input.note || '').trim();
    if (!noteText) throw new NoteError('El contenido de la nota es obligatorio');
    if (noteText.length > MAX_NOTE_LENGTH) throw new NoteError(`La nota no puede exceder ${MAX_NOTE_LENGTH} caracteres`);

    const mentionedUserIds = [...new Set(input.mentionedUserIds || [])].slice(0, MAX_MENTIONS);
    const viewerIds = [...new Set(input.viewerIds || [])].slice(0, MAX_VIEWERS);

    let entityType = input.entityType;
    let entityId = input.entityId;
    let parent: any = null;

    if (input.parentId) {
      if (!isUuid(input.parentId)) throw new NoteError('Nota padre inválida');
      const { data, error } = await this.fetchNoteRow(organizationId, input.parentId);
      if (error) throw error;
      if (!data) throw new NoteError('Nota padre no encontrada', 404);
      if (data.parent_id) throw new NoteError('Solo se permite un nivel de respuestas', 400);

      // El autor de la respuesta debe poder ver la nota raíz.
      const { mentionUserIds, viewerUserIds } = await this.fetchRelationMaps(organizationId, [data.id]);
      const ctx: ViewerContext = { userId, isAdmin: isAdminRole(role) };
      if (!this.canViewNote(data, mentionUserIds, viewerUserIds, ctx)) {
        throw new NoteError('No tienes permiso para responder esta nota', 403);
      }
      parent = data;
      entityType = data.entity_type;
      entityId = data.entity_id;
    }

    await this.assertEntityInOrg(organizationId, entityType, entityId);
    await this.assertUsersInOrg(organizationId, [...mentionedUserIds, ...viewerIds], 'Los usuarios indicados');

    const isVisibleToAll = parent ? Boolean(parent.is_visible_to_all) : Boolean(input.isVisibleToAll);

    let { data: newNote, error } = await supabase
      .from('internal_notes')
      .insert({
        organization_id: organizationId,
        conversation_id: entityType === 'conversation' ? entityId : null,
        user_id: userId,
        note: noteText,
        is_visible_to_all: isVisibleToAll,
        parent_id: parent?.id || null,
        entity_type: entityType,
        entity_id: entityId,
      })
      .select()
      .single();

    if (error && isMissingColumn(error) && entityType === 'conversation' && !parent) {
      // Pre-migración 022: insertar con el esquema legacy.
      const legacy = await supabase
        .from('internal_notes')
        .insert({
          organization_id: organizationId,
          conversation_id: entityId,
          user_id: userId,
          note: noteText,
          is_visible_to_all: isVisibleToAll,
        })
        .select()
        .single();
      newNote = legacy.data;
      error = legacy.error;
    }
    if (error) throw error;

    const note = newNote as InternalNoteRecord;

    if (mentionedUserIds.length > 0) {
      const { added } = await this.replaceMentions(organizationId, note.id, userId, mentionedUserIds);
      if (added.length > 0) {
        const { data: actor } = await supabase
          .from('users')
          .select('name, full_name, email')
          .eq('id', userId)
          .maybeSingle();
        await this.notifyMentions(organizationId, userId, displayName(actor), note, added);
      }
    }

    if (!isVisibleToAll && viewerIds.length > 0 && !parent) {
      await this.replaceViewers(organizationId, note.id, userId, viewerIds);
    }

    await this.logActivity(
      organizationId,
      entityType,
      entityId,
      parent ? 'Respuesta en nota interna' : 'Nota interna creada',
      userId
    );

    return this.getNote(organizationId, userId, role, note.id);
  }

  async updateNote(
    organizationId: string,
    userId: string,
    role: string | undefined,
    noteId: string,
    input: {
      note?: string;
      isVisibleToAll?: boolean;
      mentionedUserIds?: string[];
      viewerIds?: string[];
    }
  ): Promise<InternalNoteRecord> {
    const { data: existing, error: fetchError } = await this.fetchNoteRow(organizationId, noteId);
    if (fetchError) throw fetchError;
    if (!existing) throw new NoteError('Nota no encontrada', 404);

    const isAuthor = existing.user_id === userId;
    if (!isAuthor && !isAdminRole(role)) {
      throw new NoteError('Solo el autor o un administrador puede editar la nota', 403);
    }

    const updateData: any = { updated_at: new Date().toISOString() };
    if (input.note !== undefined) {
      const noteText = input.note.trim();
      if (!noteText) throw new NoteError('El contenido de la nota es obligatorio');
      if (noteText.length > MAX_NOTE_LENGTH) throw new NoteError(`La nota no puede exceder ${MAX_NOTE_LENGTH} caracteres`);
      updateData.note = noteText;
    }
    const isRoot = !existing.parent_id;
    if (isRoot && input.isVisibleToAll !== undefined) {
      updateData.is_visible_to_all = Boolean(input.isVisibleToAll);
    }

    const mentionedUserIds = input.mentionedUserIds ? [...new Set(input.mentionedUserIds)].slice(0, MAX_MENTIONS) : null;
    const viewerIds = input.viewerIds ? [...new Set(input.viewerIds)].slice(0, MAX_VIEWERS) : null;
    if (mentionedUserIds || viewerIds) {
      await this.assertUsersInOrg(organizationId, [...(mentionedUserIds || []), ...(viewerIds || [])], 'Los usuarios indicados');
    }

    const { data: updated, error } = await supabase
      .from('internal_notes')
      .update(updateData)
      .eq('id', noteId)
      .eq('organization_id', organizationId)
      .select()
      .single();
    if (error) throw error;

    const note = updated as InternalNoteRecord;

    if (mentionedUserIds) {
      const { added } = await this.replaceMentions(organizationId, note.id, userId, mentionedUserIds);
      if (added.length > 0) {
        const { data: actor } = await supabase
          .from('users')
          .select('name, full_name, email')
          .eq('id', userId)
          .maybeSingle();
        await this.notifyMentions(organizationId, userId, displayName(actor), note, added);
      }
    }

    if (isRoot && viewerIds) {
      const effectiveVisibility = input.isVisibleToAll !== undefined
        ? input.isVisibleToAll
        : note.is_visible_to_all;
      if (!effectiveVisibility) {
        await this.replaceViewers(organizationId, note.id, userId, viewerIds);
      } else {
        await this.replaceViewers(organizationId, note.id, userId, []);
      }
    }

    await this.logActivity(organizationId, note.entity_type, note.entity_id, 'Nota interna actualizada', userId);

    return this.getNote(organizationId, userId, role, note.id);
  }

  async deleteNote(
    organizationId: string,
    userId: string,
    role: string | undefined,
    noteId: string
  ): Promise<{ success: boolean }> {
    const note = await this.getNote(organizationId, userId, role, noteId);

    const isAuthor = note.user_id === userId;
    if (!isAuthor && !isAdminRole(role)) {
      throw new NoteError('Solo el autor o un administrador puede eliminar la nota', 403);
    }

    const now = new Date().toISOString();
    const idsToDelete = [note.id];
    if (!note.parent_id) {
      let { data: replies, error: repliesError } = await supabase
        .from('internal_notes')
        .select('id')
        .eq('organization_id', organizationId)
        .eq('parent_id', note.id)
        .is('deleted_at', null);
      if (repliesError && isMissingColumn(repliesError)) {
        // Pre-022: sin parent_id ni deleted_at → no hay respuestas que cascadear.
        replies = [];
        repliesError = null;
      }
      if (repliesError) throw repliesError;
      idsToDelete.push(...(replies || []).map((r: any) => r.id));
    }

    let { error } = await supabase
      .from('internal_notes')
      .update({ deleted_at: now, updated_at: now })
      .eq('organization_id', organizationId)
      .in('id', idsToDelete);
    if (error && isMissingColumn(error)) {
      // Pre-022: no existe deleted_at → borrado físico (comportamiento legacy).
      const legacy = await supabase
        .from('internal_notes')
        .delete()
        .eq('organization_id', organizationId)
        .in('id', idsToDelete);
      error = legacy.error;
    }
    if (error) throw error;

    await this.logActivity(organizationId, note.entity_type, note.entity_id, 'Nota interna eliminada', userId);
    return { success: true };
  }

  /** Miembros activos de la org disponibles para @menciones. */
  async listMentionableMembers(organizationId: string) {
    const members = await organizationService.listMembers(organizationId);
    return (members || [])
      .filter((m: any) => m.status === 'active')
      .map((m: any) => ({
        id: m.id,
        name: m.full_name || m.name || m.email,
        email: m.email,
        avatar_url: m.avatar_url || null,
        role: m.role,
      }));
  }
}

export const internalNotesService = new InternalNotesService();
