import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  User, Phone, MessageSquare, Kanban, StickyNote, Send,
  Loader2, ExternalLink, Bot, UserCheck, Tag,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useNotifications } from '../../../contexts/NotificationContext';
import {
  getCrmDeals, getCrmClients, getInternalNotes, createInternalNote,
} from '../../../services/api';

interface ClientProfileModalProps {
  open: boolean;
  onClose: () => void;
  client: any | null;
  conversations: any[];
  getPhone: (user: any) => string;
  detectChannel: (user: any) => string;
}

const TABS = [
  { id: 'info', label: 'Información', icon: User },
  { id: 'deals', label: 'Oportunidades', icon: Kanban },
  { id: 'conversations', label: 'Conversaciones', icon: MessageSquare },
  { id: 'notes', label: 'Notas', icon: StickyNote },
] as const;

type TabId = typeof TABS[number]['id'];

const last9 = (v?: string) => (v || '').replace(/\D/g, '').slice(-9);

const formatDate = (value?: string) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const formatMoney = (v: number) => `S/ ${Number(v || 0).toLocaleString('es-PE', { minimumFractionDigits: 2 })}`;

const STAGE_LABELS: Record<string, string> = {
  prospecting: 'Prospectación',
  qualification: 'Calificación',
  negotiation: 'Negociación',
  closed: 'Cerrado',
};

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp', telegram: 'Telegram', instagram: 'Instagram',
  messenger: 'Messenger', facebook: 'Messenger', tiktok: 'TikTok', email: 'Email',
};

export const ClientProfileModal = ({ open, onClose, client, conversations, getPhone, detectChannel }: ClientProfileModalProps) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { addNotification } = useNotifications();
  const [tab, setTab] = useState<TabId>('info');
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const user = client;
  const attrs = user?.custom_attributes || {};
  const phone = user ? getPhone(user) : '';
  const channel = user ? detectChannel(user) : '';
  const agent = user?.assigned_agent || user?.assignedAgent;
  const tags: string[] = Array.isArray(attrs.tags) ? attrs.tags.filter((t: any) => typeof t === 'string') : [];

  // Conversación más reciente para las notas internas
  const primaryConversation = useMemo(() => {
    const sorted = [...conversations].sort((a, b) =>
      new Date(b.last_message_at || b.lastMessageAt || b.created_at || 0).getTime() -
      new Date(a.last_message_at || a.lastMessageAt || a.created_at || 0).getTime()
    );
    return sorted[0] || null;
  }, [conversations]);

  const earliestConversation = useMemo(() => {
    const sorted = [...conversations].sort((a, b) =>
      new Date(a.created_at || a.createdAt || 0).getTime() - new Date(b.created_at || b.createdAt || 0).getTime()
    );
    return sorted[0] || null;
  }, [conversations]);

  // Oportunidades: se cruzan deals con clientes CRM por teléfono (últimos 9 dígitos)
  const { data: dealsData, isLoading: dealsLoading } = useQuery({
    queryKey: ['client-360-deals'],
    queryFn: async () => {
      const [deals, crmClients] = await Promise.all([getCrmDeals().catch(() => []), getCrmClients().catch(() => [])]);
      return { deals: Array.isArray(deals) ? deals : [], clients: Array.isArray(crmClients) ? crmClients : [] };
    },
    enabled: open && tab === 'deals',
    staleTime: 60_000,
  });

  const clientDeals = useMemo(() => {
    if (!dealsData || !user) return [];
    const phoneKey = last9(phone);
    const clientIds = new Set(
      dealsData.clients
        .filter((c: any) => last9(c.phone) === phoneKey || c.name === (user.profile_name || ''))
        .map((c: any) => c.id)
    );
    return dealsData.deals.filter((d: any) => clientIds.has(d.client_id));
  }, [dealsData, user, phone]);

  const { data: notes = [], isLoading: notesLoading, refetch: refetchNotes } = useQuery({
    queryKey: ['internal-notes', primaryConversation?.id],
    queryFn: () => getInternalNotes(primaryConversation!.id),
    enabled: open && tab === 'notes' && !!primaryConversation?.id,
  });

  const handleAddNote = async () => {
    const text = noteText.trim();
    if (!text || !primaryConversation?.id) return;
    setSavingNote(true);
    try {
      await createInternalNote(primaryConversation.id, text);
      setNoteText('');
      await refetchNotes();
      addNotification({ type: 'success', title: 'Nota agregada', message: 'La nota interna fue guardada.' });
    } catch (err: any) {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo guardar la nota.' });
    } finally {
      setSavingNote(false);
    }
  };

  if (!user) return null;

  const displayName = user.profile_name || user.name || 'Sin nombre';

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={displayName}
      subtitle={phone || undefined}
      icon={
        <div className="w-10 h-10 rounded-xl bg-accent-500/10 flex items-center justify-center">
          <User className="w-5 h-5 text-accent-600" />
        </div>
      }
    >
      <div className="space-y-4">
        {/* Tabs */}
        <div className="flex gap-1 border-b border-slate-200 dark:border-slate-700 pb-0">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-black uppercase tracking-widest border-b-2 -mb-px transition-colors ${
                tab === id
                  ? 'border-accent-500 text-accent-600 dark:text-accent-400'
                  : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
              {id === 'deals' && clientDeals.length > 0 && <span className="ml-1 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[9px]">{clientDeals.length}</span>}
            </button>
          ))}
        </div>

        {/* ============ INFORMACIÓN ============ */}
        {tab === 'info' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                <p className={LIST_SECONDARY}>Canal</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{CHANNEL_LABELS[channel] || channel || '—'}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                <p className={LIST_SECONDARY}>Estado</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5">
                  {user.bot_state === 'handoff' || user.bot_state === 'human'
                    ? <><UserCheck className="w-3.5 h-3.5 text-amber-500" /> Humano</>
                    : <><Bot className="w-3.5 h-3.5 text-emerald-500" /> Bot</>}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                <p className={LIST_SECONDARY}>Agente</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{agent?.name || agent?.full_name || 'Sin asignar'}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                <p className={LIST_SECONDARY}>Teléfono</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-slate-400" />{phone || '—'}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                <p className={LIST_SECONDARY}>Primera interacción</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{formatDate(user.first_interaction_at || user.created_at || earliestConversation?.created_at || earliestConversation?.createdAt)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                <p className={LIST_SECONDARY}>Última actividad</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{formatDate(user.last_active_at || user.last_message_at || primaryConversation?.last_message_at || primaryConversation?.lastMessageAt || primaryConversation?.updated_at)}</p>
              </div>
            </div>

            {(attrs.telegram_username || attrs.instagram_username || attrs.tiktok_username || attrs.username) && (
              <div>
                <p className={`${LIST_SECONDARY} mb-2`}>Usuario en redes</p>
                <div className="flex flex-wrap gap-2">
                  {attrs.telegram_username && <span className="px-2.5 py-1 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 text-xs font-bold">@{attrs.telegram_username} (Telegram)</span>}
                  {attrs.instagram_username && <span className="px-2.5 py-1 rounded-lg bg-pink-500/10 text-pink-600 dark:text-pink-400 text-xs font-bold">@{attrs.instagram_username} (Instagram)</span>}
                  {attrs.tiktok_username && <span className="px-2.5 py-1 rounded-lg bg-slate-500/10 text-slate-600 dark:text-slate-300 text-xs font-bold">@{attrs.tiktok_username} (TikTok)</span>}
                  {(attrs.username || attrs.user_name) && <span className="px-2.5 py-1 rounded-lg bg-slate-500/10 text-slate-600 dark:text-slate-300 text-xs font-bold">@{attrs.username || attrs.user_name}</span>}
                </div>
              </div>
            )}

            {tags.length > 0 && (
              <div>
                <p className={`${LIST_SECONDARY} mb-2`}>Etiquetas</p>
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-500/10 text-accent-600 dark:text-accent-400 text-[10px] font-black uppercase tracking-widest">
                      <Tag className="w-3 h-3" />{t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {user.notes && (
              <div>
                <p className={`${LIST_SECONDARY} mb-1`}>Notas del cliente</p>
                <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{user.notes}</p>
              </div>
            )}
          </div>
        )}

        {/* ============ OPORTUNIDADES ============ */}
        {tab === 'deals' && (
          <div className="space-y-2 max-h-[380px] overflow-y-auto custom-scrollbar">
            {dealsLoading ? (
              <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
            ) : clientDeals.length === 0 ? (
              <div className="text-center py-10">
                <Kanban className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className={LIST_SECONDARY}>Este cliente no tiene oportunidades registradas.</p>
              </div>
            ) : (
              clientDeals.map((deal: any) => (
                <div key={deal.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50">
                  <div className="min-w-0">
                    <p className={`${LIST_PRIMARY} truncate`}>{deal.name}</p>
                    <p className={LIST_SECONDARY}>
                      {STAGE_LABELS[deal.stage] || deal.stage || 'Sin etapa'}
                      {deal.expected_close_date ? ` · cierra ${formatDate(deal.expected_close_date)}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0 ml-3">
                    <p className="text-sm font-black text-slate-900 dark:text-white">{formatMoney(deal.value)}</p>
                    <p className={LIST_SECONDARY}>{deal.probability ?? 0}% prob.</p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* ============ CONVERSACIONES ============ */}
        {tab === 'conversations' && (
          <div className="space-y-2 max-h-[380px] overflow-y-auto custom-scrollbar">
            {conversations.length === 0 ? (
              <div className="text-center py-10">
                <MessageSquare className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className={LIST_SECONDARY}>Sin conversaciones registradas.</p>
              </div>
            ) : (
              conversations.map((conv: any) => {
                const convChannel = CHANNEL_LABELS[conv.channel || conv.platform_type] || conv.channel || 'Chat';
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => { navigate(`/conversations?conversationId=${conv.id}`); onClose(); }}
                    className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:border-accent-500/40 transition-all text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{convChannel}</p>
                      <p className={LIST_SECONDARY}>{formatDate(conv.last_message_at || conv.lastMessageAt || conv.created_at)}</p>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* ============ NOTAS ============ */}
        {tab === 'notes' && (
          <div className="space-y-3">
            {!primaryConversation ? (
              <p className={`${LIST_SECONDARY} text-center py-8`}>
                Las notas internas requieren una conversación. Este cliente aún no tiene ninguna.
              </p>
            ) : (
              <>
                <p className={LIST_SECONDARY}>
                  Notas internas de la conversación más reciente ({CHANNEL_LABELS[primaryConversation.channel || primaryConversation.platform_type] || 'Chat'}).
                </p>
                <div className="space-y-2 max-h-[240px] overflow-y-auto custom-scrollbar">
                  {notesLoading ? (
                    <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
                  ) : notes.length === 0 ? (
                    <p className={`${LIST_SECONDARY} text-center py-6`}>Sin notas internas todavía.</p>
                  ) : (
                    notes.map((n: any) => (
                      <div key={n.id} className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/15">
                        <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{n.note}</p>
                        <p className={`${LIST_SECONDARY} mt-1`}>
                          {n.users?.name || n.users?.email || 'Equipo'} · {formatDate(n.created_at)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleAddNote(); }}
                    placeholder="Agregar nota interna..."
                    className="flex-1 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-accent-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddNote}
                    disabled={savingNote || !noteText.trim()}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black uppercase tracking-widest hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {savingNote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Guardar
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
