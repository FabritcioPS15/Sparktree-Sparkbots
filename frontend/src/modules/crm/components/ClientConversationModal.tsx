import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, ExternalLink, Loader2, Phone, Building2, Kanban, Check } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { getConversationMessages } from '../../../services/api';
import { useNotifications } from '../../../contexts/NotificationContext';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';

interface ClientConversationModalProps {
  open: boolean;
  onClose: () => void;
  client: { name?: string; company?: string; phone?: string } | null;
  conversations: any[];
  onAddToPipeline?: (deal: { name: string; value: number; stage: string; probability: number }) => Promise<void>;
}

const PIPELINE_STAGES = [
  { value: 'prospecting', label: 'Prospectación' },
  { value: 'qualification', label: 'Calificación' },
  { value: 'negotiation', label: 'Negociación' },
  { value: 'closed', label: 'Cerrado' },
];

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  instagram: 'Instagram',
  messenger: 'Messenger',
  facebook: 'Messenger',
  tiktok: 'TikTok',
};

const formatTime = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  return date.toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

// El contenido puede ser texto plano o JSON (botones, media, etc.)
const renderMessageContent = (msg: any): string => {
  const raw = msg?.content;
  if (!raw) return '';
  if (typeof raw !== 'string') return String(raw);
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed.bodyText || parsed.text || parsed.caption || parsed.message || `[${msg.type || 'mensaje'}]`;
    }
  } catch {
    // no es JSON, es texto plano
  }
  return raw;
};

export const ClientConversationModal = ({ open, onClose, client, conversations, onAddToPipeline }: ClientConversationModalProps) => {
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [showDealForm, setShowDealForm] = useState(false);
  const [dealForm, setDealForm] = useState({ name: '', value: 0, stage: 'prospecting', probability: 10 });
  const [savingDeal, setSavingDeal] = useState(false);
  const [dealAdded, setDealAdded] = useState(false);
  const { addNotification } = useNotifications();

  const sortedConversations = useMemo(
    () => [...conversations].sort((a, b) =>
      new Date(b.last_message_at || b.lastMessageAt || b.created_at || b.createdAt || 0).getTime() -
      new Date(a.last_message_at || a.lastMessageAt || a.created_at || a.createdAt || 0).getTime()
    ),
    [conversations],
  );

  const selectedConversation = sortedConversations.find((c) => c.id === selectedId) || sortedConversations[0] || null;

  useEffect(() => {
    if (open) setSelectedId(sortedConversations[0]?.id || null);
  }, [open, sortedConversations]);

  useEffect(() => {
    if (!open || !selectedConversation?.id) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMessages(true);
    getConversationMessages(selectedConversation.id)
      .then((data) => {
        if (!cancelled) setMessages(Array.isArray(data) ? data : data?.messages || []);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => { cancelled = true; };
  }, [open, selectedConversation?.id]);

  const clientName = client?.company || client?.name || 'Cliente';

  useEffect(() => {
    if (open) {
      setShowDealForm(false);
      setDealAdded(false);
      setDealForm({ name: clientName, value: 0, stage: 'prospecting', probability: 10 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, clientName]);

  const handleAddToPipeline = async () => {
    if (!onAddToPipeline || !dealForm.name.trim()) return;
    setSavingDeal(true);
    try {
      await onAddToPipeline({ ...dealForm, name: dealForm.name.trim() });
      setDealAdded(true);
      setShowDealForm(false);
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: 'Error',
        message: err?.message || 'No se pudo agregar el deal al pipeline.',
      });
    } finally {
      setSavingDeal(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={clientName}
      subtitle={client?.phone || undefined}
      icon={
        <div className="w-10 h-10 bg-accent-500/10 rounded-xl flex items-center justify-center">
          <MessageCircle className="w-5 h-5 text-accent-600" />
        </div>
      }
      footer={
        selectedConversation ? (
          <button
            type="button"
            onClick={() => { navigate(`/conversations/${selectedConversation.id}`); onClose(); }}
            className="w-full h-11 inline-flex items-center justify-center gap-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-black uppercase tracking-widest hover:opacity-90 transition-all"
          >
            <ExternalLink className="w-4 h-4" />
            Abrir conversación completa
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {/* Datos del cliente */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          {client?.name && client.name !== clientName && (
            <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" /> {client.name}</span>
          )}
          {client?.company && (
            <span className="inline-flex items-center gap-1"><Building2 className="w-3 h-3" /> {client.company}</span>
          )}
          {client?.phone && <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" /> {client.phone}</span>}
        </div>

        {/* Agregar al pipeline */}
        {onAddToPipeline && !dealAdded && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 px-4 py-3">
            {!showDealForm ? (
              <button
                type="button"
                onClick={() => setShowDealForm(true)}
                className="flex items-center gap-1.5 text-xs font-semibold text-accent-600 dark:text-accent-400 hover:underline"
              >
                <Kanban className="w-3.5 h-3.5" />
                Agregar al pipeline
              </button>
            ) : (
              <div className="space-y-2">
                <p className={`${LIST_SECONDARY} font-semibold uppercase`}>Nuevo deal</p>
                <input
                  type="text"
                  value={dealForm.name}
                  onChange={(e) => setDealForm({ ...dealForm, name: e.target.value })}
                  placeholder="Nombre del deal"
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none focus:border-accent-500"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={dealForm.value || ''}
                    onChange={(e) => setDealForm({ ...dealForm, value: Number(e.target.value) || 0 })}
                    placeholder="Valor"
                    className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none focus:border-accent-500"
                  />
                  <select
                    value={dealForm.stage}
                    onChange={(e) => setDealForm({ ...dealForm, stage: e.target.value })}
                    className="px-2 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none focus:border-accent-500"
                  >
                    {PIPELINE_STAGES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={dealForm.probability}
                    onChange={(e) => setDealForm({ ...dealForm, probability: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                    placeholder="Prob. %"
                    className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none focus:border-accent-500"
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleAddToPipeline}
                    disabled={savingDeal || !dealForm.name.trim()}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-accent-500 text-white hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {savingDeal && <Loader2 className="w-3 h-3 animate-spin" />}
                    Guardar deal
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDealForm(false)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {dealAdded && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-2.5 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-600" />
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Deal agregado al pipeline</span>
          </div>
        )}

        {/* Selector de canal si hay varias conversaciones */}
        {sortedConversations.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {sortedConversations.map((conv) => {
              const label = CHANNEL_LABELS[conv.channel || conv.platform_type] || conv.channel || conv.platform_type || 'Chat';
              const active = conv.id === selectedConversation?.id;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest border transition-all ${
                    active
                      ? 'bg-accent-500/10 text-accent-600 dark:text-accent-400 border-accent-500/30'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}

        {/* Chat */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 overflow-hidden">
          <div className="max-h-[420px] overflow-y-auto custom-scrollbar p-4 space-y-2.5">
            {loadingMessages ? (
              <div className="flex items-center justify-center py-10 text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : messages.length === 0 ? (
              <p className={`${LIST_SECONDARY} text-center py-10`}>No hay mensajes en esta conversación.</p>
            ) : (
              messages.map((msg: any) => {
                const isOutbound = msg.direction === 'outbound';
                const text = renderMessageContent(msg);
                return (
                  <div key={msg.id} className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        isOutbound
                          ? 'bg-accent-500/15 text-slate-800 dark:text-slate-100 rounded-br-md'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-bl-md'
                      }`}
                    >
                      <p>{text || `[${msg.type || 'mensaje'}]`}</p>
                      <p className="text-[9px] text-slate-400 mt-1 text-right">{formatTime(msg.created_at)}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {sortedConversations.length === 0 && (
          <p className={`${LIST_SECONDARY} text-center py-4`}>
            Este cliente no tiene conversaciones registradas todavía.
          </p>
        )}
      </div>
    </Modal>
  );
};
