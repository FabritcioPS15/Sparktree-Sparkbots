import { useState } from 'react';
import { CornerDownRight, Globe, Lock, Pencil, Trash2, Users } from 'lucide-react';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { cn } from '../../../utils/cn';
import type { InternalNote } from '../../../services/domains/internalNotes';
import type { MentionableMember } from '../../../services/domains/internalNotes';
import { MentionText } from './MentionText';
import { InternalNoteComposer, type ComposerPayload, type ComposerMention, type VisibilityMode } from './InternalNoteComposer';

const formatDateTime = (value?: string) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const initials = (name?: string | null, email?: string | null) =>
  (name || email || '?').trim().slice(0, 1).toUpperCase();

interface InternalNoteItemProps {
  note: InternalNote;
  currentUserId?: string;
  isAdmin?: boolean;
  members: MentionableMember[];
  membersLoading?: boolean;
  onReply?: (note: InternalNote, payload: ComposerPayload) => void | Promise<void>;
  onUpdate?: (note: InternalNote, payload: ComposerPayload) => void | Promise<void>;
  onDelete?: (note: InternalNote) => void;
  submitting?: boolean;
  isReply?: boolean;
}

const VisibilityBadge = ({ note }: { note: InternalNote }) => {
  if (note.is_visible_to_all) {
    return (
      <span className={cn('inline-flex items-center gap-1', LIST_SECONDARY)}>
        <Globe className="h-3 w-3" /> Todo el equipo
      </span>
    );
  }
  const shared = (note.viewers?.length || 0) > 0 || (note.mentions?.length || 0) > 0;
  return (
    <span className={cn('inline-flex items-center gap-1', LIST_SECONDARY)}>
      {shared ? <Users className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
      {shared ? 'Compartida' : 'Solo yo'}
    </span>
  );
};

export const InternalNoteItem = ({
  note,
  currentUserId,
  isAdmin,
  members,
  membersLoading,
  onReply,
  onUpdate,
  onDelete,
  submitting,
  isReply,
}: InternalNoteItemProps) => {
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);

  const canModify = Boolean(currentUserId) && (note.user_id === currentUserId || isAdmin);
  const isRoot = !note.parent_id && !isReply;

  const authorName = note.author?.name || note.author?.email || 'Miembro del equipo';

  const initialMentions: ComposerMention[] = (note.mentions || [])
    .map((m) => {
      const member = members.find((mm) => mm.id === m.user_id);
      return { userId: m.user_id, name: m.name || member?.name || 'Usuario' };
    });

  const visibilityMode: VisibilityMode = note.is_visible_to_all ? 'all' : 'private';

  const handleUpdate = async (payload: ComposerPayload) => {
    if (!onUpdate) return;
    await onUpdate(note, payload);
    setEditing(false);
  };

  const handleReply = async (payload: ComposerPayload) => {
    if (!onReply) return;
    await onReply(note, payload);
    setReplying(false);
  };

  const kebabActions = canModify
    ? [
        {
          label: 'Editar',
          icon: <Pencil className="h-3.5 w-3.5" />,
          onClick: () => setEditing(true),
        },
        {
          label: 'Eliminar',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          variant: 'danger' as const,
          onClick: () => onDelete?.(note),
        },
      ]
    : [];

  return (
    <div className={cn('group', isReply && 'ml-6 border-l-2 border-slate-200 dark:border-slate-700 pl-3')}>
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-200">
          {initials(note.author?.name, note.author?.email)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100">{authorName}</span>
            <span className={LIST_SECONDARY}>{formatDateTime(note.updated_at !== note.created_at ? note.updated_at : note.created_at)}</span>
            {note.updated_at !== note.created_at && <span className={LIST_SECONDARY}>(editada)</span>}
            <VisibilityBadge note={note} />
            {kebabActions.length > 0 && <KebabMenu actions={kebabActions} align="left" className="-mr-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100" />}
          </div>

          {editing ? (
            <div className="mt-2">
              <InternalNoteComposer
                members={members}
                membersLoading={membersLoading}
                onSubmit={handleUpdate}
                submitting={submitting}
                initialNote={note.note}
                initialMentions={initialMentions}
                initialMode={visibilityMode}
                initialViewers={(note.viewers || []).map((v) => v.user_id)}
                showVisibility={isRoot}
                submitLabel="Guardar"
                onCancel={() => setEditing(false)}
                compact
              />
            </div>
          ) : (
            <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
              <MentionText text={note.note} mentions={note.mentions} />
            </p>
          )}

          {!editing && !isReply && onReply && (
            <div className="mt-1.5">
              {replying ? (
                <InternalNoteComposer
                  members={members}
                  membersLoading={membersLoading}
                  onSubmit={handleReply}
                  submitting={submitting}
                  placeholder="Escribe una respuesta. Usa @ para mencionar..."
                  submitLabel="Responder"
                  showVisibility={false}
                  onCancel={() => setReplying(false)}
                  compact
                  autoFocus
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setReplying(true)}
                  className={cn('inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-accent-600 dark:hover:text-accent-400 transition-colors', LIST_SECONDARY)}
                >
                  <CornerDownRight className="h-3 w-3" />
                  Responder{note.replies?.length ? ` (${note.replies.length})` : ''}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {!isReply && note.replies && note.replies.length > 0 && (
        <div className="mt-2 space-y-3">
          {note.replies.map((reply) => (
            <InternalNoteItem
              key={reply.id}
              note={reply}
              currentUserId={currentUserId}
              isAdmin={isAdmin}
              members={members}
              membersLoading={membersLoading}
              onUpdate={onUpdate}
              onDelete={onDelete}
              submitting={submitting}
              isReply
            />
          ))}
        </div>
      )}
    </div>
  );
};

