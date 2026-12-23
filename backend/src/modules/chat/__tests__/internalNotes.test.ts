// H4 — Tests del servicio de notas internas colaborativas: creación,
// respuestas, menciones, visibilidad, aislamiento por organización e IDOR.
// Todo con supabase mockeado por cola (sin PostgreSQL real).

const queues: Record<string, Array<{ data: any; error: any }>> = {};
const enqueue = (table: string, result: any) => {
  queues[table] = queues[table] || [];
  queues[table].push(result);
};

const makeChain = (table: string): any => {
  const next = () => (queues[table] && queues[table].length ? queues[table].shift()! : { data: null, error: { code: 'PGRST205', message: 'missing' } });
  const chain: any = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === 'single' || prop === 'maybeSingle') return () => Promise.resolve(next());
        if (prop === 'then') return (resolve: any, reject?: any) => Promise.resolve(next()).then(resolve, reject);
        return () => chain;
      },
    }
  );
  return chain;
};

jest.mock('../../../core/config/supabase', () => ({
  supabase: {
    from: jest.fn((table: string) => makeChain(table)),
    rpc: jest.fn(() => Promise.resolve({ data: null, error: null })),
  },
}));

const mockPublish = jest.fn().mockResolvedValue([]);
jest.mock('../../notifications/notification.service', () => ({
  notificationService: { publish: (...args: any[]) => mockPublish(...args) },
}));

const mockCreateActivity = jest.fn().mockResolvedValue({});
jest.mock('../../tasks/activities.service', () => ({
  activitiesService: { createActivity: (...args: any[]) => mockCreateActivity(...args) },
}));

const mockListMembers = jest.fn().mockResolvedValue([]);
jest.mock('../../onboarding/organization.service', () => ({
  organizationService: { listMembers: (...args: any[]) => mockListMembers(...args) },
}));

import { internalNotesService, NoteError } from '../internalNotesService';

const ORG = '11111111-1111-1111-1111-111111111111';
const ORG_B = '99999999-9999-9999-9999-999999999999';
const AUTHOR = '33333333-3333-3333-3333-333333333333';
const OTHER = '44444444-4444-4444-4444-444444444444';
const MENTIONED = '55555555-5555-5555-5555-555555555555';
const CONV = '66666666-6666-6666-6666-666666666666';
const NOTE_ID = '77777777-7777-7777-7777-777777777777';
const REPLY_ID = '88888888-8888-8888-8888-888888888888';

const noteRow = (over: any = {}) => ({
  id: NOTE_ID,
  organization_id: ORG,
  conversation_id: CONV,
  parent_id: null,
  entity_type: 'conversation',
  entity_id: CONV,
  user_id: AUTHOR,
  note: 'Nota de prueba',
  is_visible_to_all: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  deleted_at: null,
  ...over,
});

beforeEach(() => {
  for (const k of Object.keys(queues)) delete queues[k];
  mockPublish.mockClear();
  mockCreateActivity.mockClear();
  mockListMembers.mockReset().mockResolvedValue([]);
});

describe('internalNotesService — creación', () => {
  it('crea una nota de conversación visible para todos', async () => {
    const row = noteRow();
    enqueue('conversations', { data: { id: CONV }, error: null }); // assertEntity
    enqueue('internal_notes', { data: row, error: null }); // insert
    enqueue('internal_notes', { data: row, error: null }); // getNote → nota
    enqueue('internal_notes', { data: row, error: null }); // getNote → raíz
    enqueue('internal_note_mentions', { data: [], error: null }); // relations
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: AUTHOR, name: 'Autor', email: 'a@x.com' }], error: null });
    enqueue('internal_note_mentions', { data: [], error: null }); // getNote relations
    enqueue('internal_note_viewers', { data: [], error: null });

    const note = await internalNotesService.createNote(ORG, AUTHOR, 'agent', {
      entityType: 'conversation', entityId: CONV, note: 'Nota de prueba', isVisibleToAll: true,
    });
    expect(note.id).toBe(NOTE_ID);
    expect(note.entity_type).toBe('conversation');
    expect(mockCreateActivity).toHaveBeenCalled();
  });

  it('rechaza entidad de otra organización (anti-IDOR)', async () => {
    enqueue('conversations', { data: null, error: null });
    await expect(
      internalNotesService.createNote(ORG, AUTHOR, 'agent', {
        entityType: 'conversation', entityId: CONV, note: 'x',
      })
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('rechaza mención a usuario que no es miembro activo', async () => {
    enqueue('conversations', { data: { id: CONV }, error: null });
    enqueue('organization_members', { data: [], error: null }); // nadie válido
    await expect(
      internalNotesService.createNote(ORG, AUTHOR, 'agent', {
        entityType: 'conversation', entityId: CONV, note: 'hola', mentionedUserIds: [MENTIONED],
      })
    ).rejects.toBeInstanceOf(NoteError);
  });

  it('crea mención válida y publica notificación con dedupeKey', async () => {
    const row = noteRow({ is_visible_to_all: false });
    enqueue('conversations', { data: { id: CONV }, error: null }); // assertEntity
    enqueue('organization_members', { data: [{ user_id: MENTIONED }], error: null }); // assertUsers
    enqueue('internal_notes', { data: row, error: null }); // insert
    enqueue('internal_notes', { data: row, error: null }); // getNote nota
    enqueue('internal_notes', { data: row, error: null }); // getNote raíz
    // replaceMentions: select existing → vacío; insert added
    enqueue('internal_note_mentions', { data: [], error: null });
    enqueue('internal_note_mentions', { data: null, error: null });
    // notifyMentions → actor lookup
    enqueue('users', { data: { name: 'Autor', full_name: null, email: 'a@x.com' }, error: null });
    // getNote relations + usersMap
    enqueue('internal_note_mentions', { data: [{ note_id: NOTE_ID, mentioned_user_id: MENTIONED }], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: AUTHOR, name: 'Autor' }, { id: MENTIONED, name: 'Mencionado' }], error: null });

    await internalNotesService.createNote(ORG, AUTHOR, 'agent', {
      entityType: 'conversation', entityId: CONV, note: 'Hola @Mencionado',
      isVisibleToAll: false, mentionedUserIds: [MENTIONED],
    });

    expect(mockPublish).toHaveBeenCalledTimes(1);
    const [, , input] = mockPublish.mock.calls[0];
    expect(input.category).toBe('mentions');
    expect(input.audience.userIds).toEqual([MENTIONED]);
    expect(input.dedupeKey).toBe(`internal-note-mention:${NOTE_ID}:${MENTIONED}`);
  });
});

describe('internalNotesService — respuestas', () => {
  it('crea una respuesta heredando la entidad y visibilidad de la raíz', async () => {
    const parent = noteRow({ is_visible_to_all: false });
    // El insert hereda is_visible_to_all=false de la raíz (mock devuelve la fila resultante)
    const reply = noteRow({ id: REPLY_ID, parent_id: NOTE_ID, user_id: OTHER, note: 'Respuesta', is_visible_to_all: false });

    enqueue('internal_notes', { data: parent, error: null }); // fetch parent
    // OTHER está mencionado en la raíz → puede verla y responder
    enqueue('internal_note_mentions', { data: [{ note_id: NOTE_ID, mentioned_user_id: OTHER }], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('conversations', { data: { id: CONV }, error: null }); // assertEntity
    enqueue('internal_notes', { data: reply, error: null }); // insert reply
    // getNote(reply): nota, raíz, relations, users
    enqueue('internal_notes', { data: reply, error: null });
    enqueue('internal_notes', { data: parent, error: null });
    enqueue('internal_note_mentions', { data: [{ note_id: NOTE_ID, mentioned_user_id: OTHER }], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: OTHER, name: 'Otro' }], error: null });

    const note = await internalNotesService.createNote(ORG, OTHER, 'agent', {
      entityType: 'conversation', entityId: CONV, note: 'Respuesta', parentId: NOTE_ID,
    });
    expect(note.id).toBe(REPLY_ID);
    expect(note.parent_id).toBe(NOTE_ID);
    expect(note.is_visible_to_all).toBe(false);
  });

  it('rechaza respuesta a nota de otra organización', async () => {
    enqueue('internal_notes', { data: null, error: null }); // parent no existe en ORG
    await expect(
      internalNotesService.createNote(ORG, AUTHOR, 'agent', {
        entityType: 'conversation', entityId: CONV, note: 'x', parentId: NOTE_ID,
      })
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('rechaza respuesta de segundo nivel', async () => {
    const child = noteRow({ id: REPLY_ID, parent_id: NOTE_ID });
    enqueue('internal_notes', { data: child, error: null }); // parent fetch → tiene parent_id
    await expect(
      internalNotesService.createNote(ORG, AUTHOR, 'agent', {
        entityType: 'conversation', entityId: CONV, note: 'x', parentId: REPLY_ID,
      })
    ).rejects.toThrow('un nivel');
  });
});

describe('internalNotesService — visibilidad', () => {
  it('oculta notas restringidas a usuarios sin relación', async () => {
    const restricted = noteRow({ id: NOTE_ID, is_visible_to_all: false, user_id: OTHER });
    const reply = noteRow({ id: REPLY_ID, parent_id: NOTE_ID, user_id: OTHER });
    const publicNote = noteRow({ id: '99999999-9999-9999-9999-999999999999', is_visible_to_all: true, user_id: AUTHOR });

    enqueue('conversations', { data: { id: CONV }, error: null }); // assertEntity
    enqueue('internal_notes', { data: [restricted, reply, publicNote], error: null }); // select
    enqueue('internal_note_mentions', { data: [], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: AUTHOR, name: 'Autor' }, { id: OTHER, name: 'Otro' }], error: null });

    // Lector: AUTHOR (agente, no admin). La restringida es de OTHER → oculta.
    const notes = await internalNotesService.listEntityNotes(ORG, AUTHOR, 'agent', 'conversation', CONV);
    expect(notes).toHaveLength(1);
    expect(notes[0].id).toBe(publicNote.id);
  });

  it('muestra nota restringida a usuario mencionado', async () => {
    const restricted = noteRow({ id: NOTE_ID, is_visible_to_all: false, user_id: OTHER });

    enqueue('conversations', { data: { id: CONV }, error: null });
    enqueue('internal_notes', { data: [restricted], error: null });
    enqueue('internal_note_mentions', { data: [{ note_id: NOTE_ID, mentioned_user_id: AUTHOR }], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: OTHER, name: 'Otro' }, { id: AUTHOR, name: 'Yo' }], error: null });

    const notes = await internalNotesService.listEntityNotes(ORG, AUTHOR, 'agent', 'conversation', CONV);
    expect(notes).toHaveLength(1);
    expect(notes[0].mentions?.[0]?.user_id).toBe(AUTHOR);
  });

  it('admin ve notas restringidas de otros', async () => {
    const restricted = noteRow({ id: NOTE_ID, is_visible_to_all: false, user_id: OTHER });

    enqueue('conversations', { data: { id: CONV }, error: null });
    enqueue('internal_notes', { data: [restricted], error: null });
    enqueue('internal_note_mentions', { data: [], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: OTHER, name: 'Otro' }], error: null });

    const notes = await internalNotesService.listEntityNotes(ORG, AUTHOR, 'admin', 'conversation', CONV);
    expect(notes).toHaveLength(1);
  });
});

describe('internalNotesService — edición y borrado', () => {
  it('rechaza edición a no-autor sin rol admin', async () => {
    enqueue('internal_notes', { data: noteRow({ user_id: OTHER }), error: null });
    await expect(
      internalNotesService.updateNote(ORG, AUTHOR, 'agent', NOTE_ID, { note: 'editado' })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('permite edición al autor', async () => {
    const row = noteRow();
    enqueue('internal_notes', { data: row, error: null }); // fetch existing
    enqueue('internal_notes', { data: { ...row, note: 'editada' }, error: null }); // update
    enqueue('internal_notes', { data: { ...row, note: 'editada' }, error: null }); // getNote nota
    enqueue('internal_notes', { data: row, error: null }); // getNote raíz
    enqueue('internal_note_mentions', { data: [], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: AUTHOR, name: 'Autor' }], error: null });
    enqueue('internal_note_mentions', { data: [], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });

    const note = await internalNotesService.updateNote(ORG, AUTHOR, 'agent', NOTE_ID, { note: 'editada' });
    expect(note.note).toBe('editada');
  });

  it('soft-delete por autor marca deleted_at', async () => {
    const row = noteRow();
    // getNote: nota + raíz + relations + users
    enqueue('internal_notes', { data: row, error: null });
    enqueue('internal_notes', { data: row, error: null });
    enqueue('internal_note_mentions', { data: [], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: AUTHOR, name: 'Autor' }], error: null });
    // replies select + update
    enqueue('internal_notes', { data: [], error: null });
    enqueue('internal_notes', { data: null, error: null });

    const result = await internalNotesService.deleteNote(ORG, AUTHOR, 'agent', NOTE_ID);
    expect(result.success).toBe(true);
  });

  it('rechaza borrado a no-autor sin admin', async () => {
    const row = noteRow({ user_id: OTHER });
    enqueue('internal_notes', { data: row, error: null });
    enqueue('internal_notes', { data: row, error: null });
    enqueue('internal_note_mentions', { data: [], error: null });
    enqueue('internal_note_viewers', { data: [], error: null });
    enqueue('users', { data: [{ id: OTHER, name: 'Otro' }], error: null });

    await expect(
      internalNotesService.deleteNote(ORG, AUTHOR, 'agent', NOTE_ID)
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('internalNotesService — miembros para menciones', () => {
  it('lista solo miembros activos', async () => {
    mockListMembers.mockResolvedValue([
      { id: AUTHOR, name: 'Activo', status: 'active' },
      { id: OTHER, name: 'Invitado', status: 'invited' },
    ]);
    const members = await internalNotesService.listMentionableMembers(ORG);
    expect(members).toHaveLength(1);
    expect(members[0].id).toBe(AUTHOR);
  });
});
