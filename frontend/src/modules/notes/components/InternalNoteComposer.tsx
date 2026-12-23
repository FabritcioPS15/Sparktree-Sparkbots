import { useMemo, useRef, useState } from 'react';
import { AtSign, Globe, Loader2, Lock, Send, Users, X } from 'lucide-react';
import { cn } from '../../../utils/cn';
import type { MentionableMember } from '../../../services/domains/internalNotes';

export interface ComposerMention {
  userId: string;
  name: string;
}

export interface ComposerPayload {
  note: string;
  isVisibleToAll: boolean;
  mentionedUserIds: string[];
  viewerIds: string[];
}

export type VisibilityMode = 'all' | 'private' | 'shared';

interface InternalNoteComposerProps {
  members: MentionableMember[];
  membersLoading?: boolean;
  onSubmit: (payload: ComposerPayload) => void | Promise<void>;
  submitting?: boolean;
  placeholder?: string;
  submitLabel?: string;
  /** Solo notas raíz: muestra el selector de visibilidad. */
  showVisibility?: boolean;
  initialNote?: string;
  initialMentions?: ComposerMention[];
  initialMode?: VisibilityMode;
  initialViewers?: string[];
  onCancel?: () => void;
  autoFocus?: boolean;
  compact?: boolean;
}

interface MentionQuery {
  query: string;
  start: number;
  end: number;
}

const detectMention = (value: string, caret: number): MentionQuery | null => {
  const before = value.slice(0, caret);
  const match = before.match(/@([^\n@]{0,40})$/);
  if (!match) return null;
  const start = caret - match[0].length;
  // No disparar si el @ va pegado a una palabra (emails, etc.)
  if (start > 0 && !/\s/.test(value[start - 1])) return null;
  return { query: match[1], start, end: caret };
};

const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const InternalNoteComposer = ({
  members,
  membersLoading = false,
  onSubmit,
  submitting = false,
  placeholder = 'Escribe una nota interna. Usa @ para mencionar a alguien...',
  submitLabel = 'Publicar nota',
  showVisibility = true,
  initialNote = '',
  initialMentions = [],
  initialMode = 'all',
  initialViewers = [],
  onCancel,
  autoFocus = false,
  compact = false,
}: InternalNoteComposerProps) => {
  const [text, setText] = useState(initialNote);
  const [mentions, setMentions] = useState<ComposerMention[]>(initialMentions);
  const [mode, setMode] = useState<VisibilityMode>(initialMode);
  const [viewers, setViewers] = useState<string[]>(initialViewers);
  const [mentionQuery, setMentionQuery] = useState<MentionQuery | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const filteredMembers = useMemo(() => {
    if (!mentionQuery) return [];
    const q = normalize(mentionQuery.query.trim());
    const list = members.filter((m) => m.id !== undefined);
    if (!q) return list.slice(0, 8);
    return list
      .filter((m) => normalize(m.name).includes(q) || normalize(m.email).includes(q))
      .slice(0, 8);
  }, [mentionQuery, members]);

  const refreshMentionQuery = (value: string, caret: number) => {
    const detected = detectMention(value, caret);
    setMentionQuery(detected);
    setActiveIndex(0);
  };

  const pickMember = (member: MentionableMember) => {
    if (!mentionQuery || !textareaRef.current) return;
    const caret = textareaRef.current.selectionStart ?? text.length;
    const next = `${text.slice(0, mentionQuery.start)}@${member.name} ${text.slice(caret)}`;
    const nextCaret = mentionQuery.start + member.name.length + 2;
    setText(next);
    setMentions((prev) => (prev.some((m) => m.userId === member.id) ? prev : [...prev, { userId: member.id, name: member.name }]));
    setMentionQuery(null);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  };

  const removeMention = (userId: string) => {
    setMentions((prev) => prev.filter((m) => m.userId !== userId));
  };

  const toggleViewer = (userId: string) => {
    setViewers((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery && filteredMembers.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((i) => (i + 1) % filteredMembers.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((i) => (i - 1 + filteredMembers.length) % filteredMembers.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        pickMember(filteredMembers[activeIndex]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setMentionQuery(null);
        return;
      }
    } else if (mentionQuery && event.key === 'Escape') {
      event.preventDefault();
      setMentionQuery(null);
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  const handleSubmit = async () => {
    const note = text.trim();
    if (!note || submitting) return;
    await onSubmit({
      note,
      isVisibleToAll: mode === 'all',
      mentionedUserIds: mentions.map((m) => m.userId),
      viewerIds: mode === 'shared' ? viewers : [],
    });
    setText('');
    setMentions([]);
    setViewers([]);
    setMode('all');
    setMentionQuery(null);
  };

  const visibilityOptions: Array<{ id: VisibilityMode; label: string; icon: React.ReactNode }> = [
    { id: 'all', label: 'Todos', icon: <Globe className="h-3.5 w-3.5" /> },
    { id: 'private', label: 'Solo yo', icon: <Lock className="h-3.5 w-3.5" /> },
    { id: 'shared', label: 'Personas', icon: <Users className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className={cn('space-y-2', compact && 'space-y-1.5')}>
      {(mentions.length > 0 || (showVisibility && mode === 'shared' && viewers.length > 0)) && (
        <div className="flex flex-wrap gap-1.5">
          {mentions.map((m) => (
            <span
              key={m.userId}
              className="inline-flex items-center gap-1 rounded-full bg-accent-500/10 text-accent-600 dark:text-accent-400 px-2 py-0.5 text-[11px] font-semibold"
            >
              <AtSign className="h-3 w-3" />
              {m.name}
              <button type="button" onClick={() => removeMention(m.userId)} className="hover:opacity-70" aria-label={`Quitar mención de ${m.name}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {showVisibility && mode === 'shared' && viewers.map((id) => {
            const member = members.find((m) => m.id === id);
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1 rounded-full bg-slate-500/10 text-slate-600 dark:text-slate-300 px-2 py-0.5 text-[11px] font-semibold"
              >
                <Users className="h-3 w-3" />
                {member?.name || 'Miembro'}
                <button type="button" onClick={() => toggleViewer(id)} className="hover:opacity-70" aria-label="Quitar acceso">
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="relative">
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            refreshMentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onKeyUp={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            refreshMentionQuery(text, (e.target as HTMLTextAreaElement).selectionStart ?? text.length);
          }}
          onClick={(e) => refreshMentionQuery(text, (e.target as HTMLTextAreaElement).selectionStart ?? text.length)}
          onBlur={() => setTimeout(() => setMentionQuery(null), 150)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={compact ? 2 : 3}
          autoFocus={autoFocus}
          className={cn(
            'w-full resize-y rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-accent-500 transition-colors',
            compact && 'text-[13px]'
          )}
        />

        {mentionQuery && (
          <div
            role="listbox"
            aria-label="Mencionar miembro"
            className="absolute bottom-full left-0 right-0 mb-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xl z-30"
          >
            {membersLoading ? (
              <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando equipo...
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-slate-500">Sin coincidencias</div>
            ) : (
              filteredMembers.map((member, index) => (
                <button
                  key={member.id}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseDown={(e) => { e.preventDefault(); pickMember(member); }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    'w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors',
                    index === activeIndex
                      ? 'bg-accent-500/10 text-slate-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'
                  )}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-500/15 text-[11px] font-bold text-accent-600 dark:text-accent-400">
                    {(member.name || member.email || '?').slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{member.name}</span>
                    <span className="block truncate text-[11px] text-slate-400">{member.email}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {showVisibility && (
          <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden" role="group" aria-label="Visibilidad">
            {visibilityOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setMode(option.id)}
                className={cn(
                  'flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold transition-colors',
                  mode === option.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-white/5'
                )}
              >
                {option.icon}
                {option.label}
              </button>
            ))}
          </div>
        )}

        {showVisibility && mode === 'shared' && (
          <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto">
            {members.map((member) => {
              const selected = viewers.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => toggleViewer(member.id)}
                  className={cn(
                    'rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                    selected
                      ? 'border-accent-500 bg-accent-500/10 text-accent-600 dark:text-accent-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:border-slate-300'
                  )}
                >
                  {member.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            >
              Cancelar
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting || !text.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white hover:opacity-90 disabled:opacity-50 dark:bg-white dark:text-slate-900"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
