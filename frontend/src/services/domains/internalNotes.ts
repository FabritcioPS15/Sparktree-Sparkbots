import api from '../http';

// H4 — Notas internas colaborativas (multi-entidad, respuestas, menciones).

export type NoteEntityType = 'conversation' | 'contact' | 'client' | 'deal' | 'task';

export interface NoteUserRef {
  id: string;
  name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
}

export interface MentionRef {
  user_id: string;
  name?: string | null;
  email?: string | null;
}

export interface InternalNote {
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
  author?: NoteUserRef | null;
  mentions?: MentionRef[];
  viewers?: MentionRef[];
  replies?: InternalNote[];
}

export interface MentionableMember {
  id: string;
  name: string;
  email: string;
  avatar_url?: string | null;
  role?: string;
}

export interface CreateNoteInput {
  entityType: NoteEntityType;
  entityId: string;
  note: string;
  isVisibleToAll?: boolean;
  parentId?: string | null;
  mentionedUserIds?: string[];
  viewerIds?: string[];
}

export interface UpdateNoteInput {
  note?: string;
  isVisibleToAll?: boolean;
  mentionedUserIds?: string[];
  viewerIds?: string[];
}

export const getEntityNotes = async (entityType: NoteEntityType, entityId: string): Promise<InternalNote[]> => {
  const response = await api.get('/internal-notes', {
    params: { entityType, entityId },
  });
  return Array.isArray(response.data) ? response.data : [];
};

export const createEntityNote = async (input: CreateNoteInput): Promise<InternalNote> => {
  const response = await api.post('/internal-notes', input);
  return response.data?.note || response.data;
};

export const updateEntityNote = async (noteId: string, input: UpdateNoteInput): Promise<InternalNote> => {
  const response = await api.put(`/internal-notes/${noteId}`, input);
  return response.data?.note || response.data;
};

export const deleteEntityNote = async (noteId: string): Promise<void> => {
  await api.delete(`/internal-notes/${noteId}`);
};

export const getMentionableMembers = async (): Promise<MentionableMember[]> => {
  const response = await api.get('/internal-notes/members/mentionable');
  return Array.isArray(response.data) ? response.data : [];
};
