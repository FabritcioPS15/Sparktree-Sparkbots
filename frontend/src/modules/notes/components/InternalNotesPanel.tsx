import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, StickyNote } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { queryKeys, tenantKey } from '../../../services/queryKeys';
import {
  createEntityNote,
  deleteEntityNote,
  getEntityNotes,
  getMentionableMembers,
  updateEntityNote,
  type InternalNote,
  type NoteEntityType,
} from '../../../services/domains/internalNotes';
import { InternalNoteComposer, type ComposerPayload } from './InternalNoteComposer';
import { InternalNoteItem } from './InternalNoteItem';

const ADMIN_ROLES = new Set(['admin', 'super_admin', 'owner', 'empresa']);

interface InternalNotesPanelProps {
  entityType: NoteEntityType;
  entityId: string | null | undefined;
  className?: string;
}

export const InternalNotesPanel = ({ entityType, entityId, className }: InternalNotesPanelProps) => {
  const { organizationId, user } = useAuth();
  const { addNotification } = useNotifications();
  const queryClient = useQueryClient();
  const [noteToDelete, setNoteToDelete] = useState<InternalNote | null>(null);

  const isAdmin = ADMIN_ROLES.has((user?.role || '').toLowerCase());
  const currentUserId = user?.id;

  const notesKey = queryKeys.internalNotes.list(organizationId, entityType, entityId || '');

  const notesQuery = useQuery({
    queryKey: notesKey,
    queryFn: () => getEntityNotes(entityType, entityId!),
    enabled: Boolean(organizationId && entityId),
  });

  const membersQuery = useQuery({
    queryKey: queryKeys.internalNotes.members(organizationId),
    queryFn: getMentionableMembers,
    enabled: Boolean(organizationId),
    staleTime: 60_000,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: notesKey });
    // El timeline de actividad también registra eventos de notas.
    void queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'activities') });
  };

  const notifyError = (err: any, fallback: string) => {
    addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || fallback });
  };

  const createMutation = useMutation({
    mutationFn: ({ payload, parentId }: { payload: ComposerPayload; parentId?: string | null }) =>
      createEntityNote({
        entityType,
        entityId: entityId!,
        note: payload.note,
        isVisibleToAll: payload.isVisibleToAll,
        parentId: parentId || null,
        mentionedUserIds: payload.mentionedUserIds,
        viewerIds: payload.viewerIds,
      }),
    onSuccess: () => {
      invalidate();
      addNotification({ type: 'success', title: 'Nota guardada', message: 'La nota interna fue publicada.' });
    },
    onError: (err: any) => notifyError(err, 'No se pudo guardar la nota.'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ note, payload }: { note: InternalNote; payload: ComposerPayload }) =>
      updateEntityNote(note.id, {
        note: payload.note,
        isVisibleToAll: note.parent_id ? undefined : payload.isVisibleToAll,
        mentionedUserIds: payload.mentionedUserIds,
        viewerIds: payload.viewerIds,
      }),
    onSuccess: invalidate,
    onError: (err: any) => notifyError(err, 'No se pudo actualizar la nota.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (note: InternalNote) => deleteEntityNote(note.id),
    onSuccess: () => {
      invalidate();
      setNoteToDelete(null);
      addNotification({ type: 'success', title: 'Nota eliminada', message: 'La nota fue eliminada.' });
    },
    onError: (err: any) => notifyError(err, 'No se pudo eliminar la nota.'),
  });

  const members = membersQuery.data || [];
  const notes = notesQuery.data || [];
  const busy = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending;

  return (
    <div className={className}>
      <InternalNoteComposer
        members={members}
        membersLoading={membersQuery.isLoading}
        onSubmit={(payload) => createMutation.mutateAsync({ payload })}
        submitting={createMutation.isPending}
        placeholder="Escribe una nota interna para el equipo. Usa @ para mencionar..."
      />

      <div className="mt-4 space-y-4">
        {notesQuery.isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          </div>
        ) : notesQuery.isError ? (
          <div role="alert" className="py-6 text-center">
            <p className={`${LIST_SECONDARY} text-red-600 dark:text-red-400`}>
              {(notesQuery.error as any)?.response?.data?.error || 'No se pudieron cargar las notas.'}
            </p>
            <button type="button" onClick={() => { void notesQuery.refetch(); }} className="mt-2 text-xs font-semibold underline underline-offset-2">
              Reintentar
            </button>
          </div>
        ) : notes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <StickyNote className="h-6 w-6 text-slate-300 dark:text-slate-600" />
            <p className={LIST_SECONDARY}>Aún no hay notas internas. Sé el primero en colaborar.</p>
          </div>
        ) : (
          notes.map((note) => (
            <InternalNoteItem
              key={note.id}
              note={note}
              currentUserId={currentUserId}
              isAdmin={isAdmin}
              members={members}
              membersLoading={membersQuery.isLoading}
              submitting={busy}
              onReply={async (parent, payload) => {
                await createMutation.mutateAsync({ payload, parentId: parent.id });
              }}
              onUpdate={async (target, payload) => {
                await updateMutation.mutateAsync({ note: target, payload });
              }}
              onDelete={(target) => setNoteToDelete(target)}
            />
          ))
        )}
      </div>

      <ConfirmDialog
        open={Boolean(noteToDelete)}
        onClose={() => setNoteToDelete(null)}
        onConfirm={() => noteToDelete && deleteMutation.mutate(noteToDelete)}
        title="Eliminar nota"
        message="¿Seguro que deseas eliminar esta nota? Si tiene respuestas, también se eliminarán. Esta acción no se puede deshacer."
        confirmText="Eliminar"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};
