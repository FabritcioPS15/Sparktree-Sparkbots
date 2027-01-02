import { EmojiText } from '../../../components/ui/EmojiText';
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  User, Phone, MessageSquare, Kanban, StickyNote, ListTodo, CalendarClock, CheckCircle2,
  Loader2, ExternalLink, Bot, UserCheck, Tag, Plus, History, Link2, Unlink2, Search,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import {
  getCrmDeals, getCrmClients, getTasks, createTask, completeTask, getContactsPage, getConversations,
} from '../../../services/api';
import { getContactIdentities, linkContactIdentity, unlinkContactIdentity } from '../../../services/domains/crm';
import { InternalNotesPanel } from '../../notes/components/InternalNotesPanel';
import { EntityActivityTimeline } from '../../tasks/components/EntityActivityTimeline';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { queryKeys, tenantKey } from '../../../services/queryKeys';
import { formatCurrency } from '../../../utils/currency';
import { CustomFieldValuesPanel } from './CustomFieldValuesPanel';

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
  { id: 'tasks', label: 'Seguimientos', icon: ListTodo },
  { id: 'activity', label: 'Actividad', icon: History },
  { id: 'conversations', label: 'Conversaciones', icon: MessageSquare },
  { id: 'notes', label: 'Notas', icon: StickyNote },
] as const;

type TabId = typeof TABS[number]['id'];

const last9 = (v?: string) => (v || '').replace(/\D/g, '').slice(-9);

const formatDate = (value?: string) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const formatMoney = (v: number) => formatCurrency(Number(v || 0));

const STAGE_LABELS: Record<string, string> = {
  prospecting: 'Prospectación',
  qualification: 'Calificación',
  negotiation: 'Negociación',
  closed: 'Cerrado',
};

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp', whatsapp_cloud: 'WhatsApp API', telegram: 'Telegram', instagram: 'Instagram',
  messenger: 'Messenger', facebook: 'Messenger', facebook_messenger: 'Messenger', tiktok: 'TikTok', email: 'Email',
};

export const ClientProfileModal = ({ open, onClose, client, conversations, getPhone, detectChannel }: ClientProfileModalProps) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const canManageTasks = can('tasks.manage');

  const [tab, setTab] = useState<TabId>('info');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueAt, setNewTaskDueAt] = useState('');
  const [showIdentityPicker, setShowIdentityPicker] = useState(false);
  const [identitySearch, setIdentitySearch] = useState('');
  const [identityToLink, setIdentityToLink] = useState<any | null>(null);
  const [identityToUnlink, setIdentityToUnlink] = useState<any | null>(null);
  const deferredIdentitySearch = useDeferredValue(identitySearch.trim());

  const user = client;
  const attrs = user?.custom_attributes || {};
  const phone = user ? getPhone(user) : '';
  const channel = user ? detectChannel(user) : '';
  const agent = user?.assigned_agent || user?.assignedAgent;
  const tags: string[] = Array.isArray(attrs.tags) ? attrs.tags.filter((t: any) => typeof t === 'string') : [];

  const identitiesKey = tenantKey(organizationId, 'crm', 'contact-identities', user?.id || '');
  const identitiesQuery = useQuery({
    queryKey: identitiesKey,
    queryFn: () => getContactIdentities(user!.id),
    enabled: open && !!user?.id,
    staleTime: 30_000,
  });
  const linkedIdentities: any[] = Array.isArray(identitiesQuery.data?.contacts) ? identitiesQuery.data.contacts : [];
  const primaryIdentity = linkedIdentities.find((identity: any) => identity.isPrimary);
  const canonicalPhone = primaryIdentity?.phone_number || phone;
  const canonicalName = primaryIdentity?.profile_name || user?.profile_name || '';
  const candidateQuery = useQuery({
    queryKey: tenantKey(organizationId, 'crm', 'contact-identity-candidates', deferredIdentitySearch),
    queryFn: () => getContactsPage({ limit: 8, offset: 0, search: deferredIdentitySearch }),
    enabled: open && showIdentityPicker && deferredIdentitySearch.length >= 2,
    staleTime: 20_000,
  });
  const identityCandidates = (candidateQuery.data?.items || []).filter((candidate: any) =>
    !linkedIdentities.some((linked: any) => linked.id === candidate.id)
  );

  const linkIdentityMutation = useMutation({
    mutationFn: () => linkContactIdentity(user!.id, identityToLink.id),
    onSuccess: async () => {
      setIdentityToLink(null);
      setIdentitySearch('');
      setShowIdentityPicker(false);
      await queryClient.invalidateQueries({ queryKey: identitiesKey });
      await queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'conversations') });
      addNotification({ type: 'success', title: 'Perfil vinculado', message: 'El perfil de canal se agregó a esta persona.' });
    },
    onError: (error: any) => addNotification({ type: 'error', title: 'No se pudo vincular', message: error?.response?.data?.error || 'Intenta de nuevo.' }),
  });
  const unlinkIdentityMutation = useMutation({
    mutationFn: () => unlinkContactIdentity(user!.id, identityToUnlink.id),
    onSuccess: async () => {
      setIdentityToUnlink(null);
      await queryClient.invalidateQueries({ queryKey: identitiesKey });
      await queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'conversations') });
      addNotification({ type: 'success', title: 'Perfil desvinculado', message: 'El perfil vuelve a quedar como una persona independiente.' });
    },
    onError: (error: any) => addNotification({ type: 'error', title: 'No se pudo desvincular', message: error?.response?.data?.error || 'Intenta de nuevo.' }),
  });

  const linkedContactIds = linkedIdentities.map((identity: any) => identity.id).sort();
  const linkedConversationsQuery = useQuery({
    queryKey: tenantKey(organizationId, 'conversations', 'linked-profile', ...linkedContactIds),
    queryFn: () => getConversations({ contactIds: linkedContactIds }),
    enabled: open && identitiesQuery.isSuccess && linkedContactIds.length > 0,
    staleTime: 30_000,
  });
  const profileConversations = linkedConversationsQuery.data || conversations;

  // Conversación más reciente para las notas internas
  const primaryConversation = useMemo(() => {
    const sorted = [...profileConversations].sort((a, b) =>
      new Date(b.last_message_at || b.lastMessageAt || b.created_at || 0).getTime() -
      new Date(a.last_message_at || a.lastMessageAt || a.created_at || 0).getTime()
    );
    return sorted[0] || null;
  }, [profileConversations]);

  const earliestConversation = useMemo(() => {
    const sorted = [...profileConversations].sort((a, b) =>
      new Date(a.created_at || a.createdAt || 0).getTime() - new Date(b.created_at || b.createdAt || 0).getTime()
    );
    return sorted[0] || null;
  }, [profileConversations]);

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
    const phoneKey = last9(canonicalPhone);
    const clientIds = new Set(
      dealsData.clients
        .filter((c: any) => last9(c.phone) === phoneKey || c.name === canonicalName)
        .map((c: any) => c.id)
    );
    return dealsData.deals.filter((d: any) => clientIds.has(d.client_id));
  }, [dealsData, user, canonicalPhone, canonicalName]);

  const taskContactIds = linkedIdentities.length > 0
    ? linkedIdentities.map((identity: any) => identity.id).sort()
    : (user?.id ? [user.id] : []);
  const tasksQuery = useQuery({
    queryKey: queryKeys.tasks.list(organizationId, { contact_ids: taskContactIds }),
    queryFn: async () => {
      const pages = await Promise.all(taskContactIds.map(contactId => getTasks({ contact_id: contactId, page: 1, limit: 30 })));
      const unique = new Map<string, any>();
      pages.flatMap(page => page.tasks || []).forEach((task: any) => unique.set(task.id, task));
      return { tasks: [...unique.values()].sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()) };
    },
    enabled: open && tab === 'tasks' && taskContactIds.length > 0 && (identitiesQuery.isSuccess || identitiesQuery.isError),
    staleTime: 30_000,
  });
  const taskList = Array.isArray(tasksQuery.data?.tasks) ? tasksQuery.data.tasks : [];
  const createTaskMutation = useMutation({
    mutationFn: () => createTask({
      title: newTaskTitle.trim(),
      due_at: newTaskDueAt ? new Date(`${newTaskDueAt}T12:00:00`).toISOString() : null,
      contact_id: user?.id,
    }),
    onSuccess: async () => {
      setNewTaskTitle('');
      setNewTaskDueAt('');
      await queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'tasks') });
      addNotification({ type: 'success', title: 'Seguimiento creado', message: 'La tarea quedó asociada al cliente.' });
    },
    onError: () => addNotification({ type: 'error', title: 'Error', message: 'No se pudo crear el seguimiento.' }),
  });
  const completeTaskMutation = useMutation({
    mutationFn: (taskId: string) => completeTask(taskId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'tasks') });
      addNotification({ type: 'success', title: 'Tarea completada', message: 'El seguimiento se marcó como completado.' });
    },
    onError: () => addNotification({ type: 'error', title: 'Error', message: 'No se pudo completar la tarea.' }),
  });

  if (!user) return null;

  const displayName = primaryIdentity?.profile_name || user.profile_name || user.name || 'Sin nombre';
  const displayPhone = canonicalPhone;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={displayName}
      subtitle={displayPhone || undefined}
      icon={
        <div className="w-10 h-10 rounded-xl bg-accent-500/10 flex items-center justify-center">
          <User className="w-5 h-5 text-accent-600" />
        </div>
      }
    >
      <div className="space-y-4">
        <div className="max-w-sm">
          <Dropdown
            ariaLabel="Sección del cliente"
            value={tab}
            onChange={value => setTab(value as TabId)}
            options={TABS.map(({ id, label, icon }) => ({
              value: id,
              label: id === 'deals' && clientDeals.length > 0 ? `${label} (${clientDeals.length})` : label,
              icon,
            }))}
          />
        </div>

        {/* ============ INFORMACIÓN ============ */}
        {tab === 'info' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-slate-400" />{displayPhone || '—'}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                <p className={LIST_SECONDARY}>Primera interacción</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{formatDate(earliestConversation?.created_at || earliestConversation?.createdAt || user.first_interaction_at || user.created_at)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60">
                <p className={LIST_SECONDARY}>Última actividad</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{formatDate(primaryConversation?.last_message_at || primaryConversation?.lastMessageAt || primaryConversation?.updated_at || user.last_active_at || user.last_message_at)}</p>
              </div>
            </div>

            <section className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/40">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Perfiles de esta persona</h3>
                  <p className="mt-1 text-xs text-slate-500">Vincula perfiles de distintos canales para consultar sus conversaciones juntas.</p>
                </div>
                {can('crm.manage') && (
                  <button
                    type="button"
                    onClick={() => setShowIdentityPicker(value => !value)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700/60"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {showIdentityPicker ? 'Cerrar búsqueda' : 'Vincular perfil'}
                  </button>
                )}
              </div>

              {identitiesQuery.isLoading ? (
                <div className="flex justify-center py-4"><Loader2 className="h-4 w-4 animate-spin text-slate-400" /></div>
              ) : identitiesQuery.isError ? (
                <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                  No se pudieron cargar los perfiles vinculados. Revisa que esté aplicada la migración 023.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {linkedIdentities.map((identity: any) => (
                    <div key={identity.id} className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-700/70 dark:bg-slate-900/50">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{identity.profile_name || identity.phone_number || 'Perfil sin nombre'}</p>
                        <p className={LIST_SECONDARY}>
                          {CHANNEL_LABELS[identity.platform_type] || identity.platform_type || 'Canal'}
                          {identity.phone_number ? ` · ${identity.phone_number}` : ''}
                          {identity.isPrimary ? ' · Principal' : ''}
                        </p>
                      </div>
                      {can('crm.manage') && !identity.isPrimary && (
                        <button
                          type="button"
                          aria-label={`Desvincular ${identity.profile_name || identity.phone_number || 'perfil'}`}
                          title="Desvincular perfil"
                          onClick={() => setIdentityToUnlink(identity)}
                          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                        >
                          <Unlink2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {showIdentityPicker && can('crm.manage') && (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-700">
                  <label htmlFor="client-identity-search" className="text-xs font-semibold text-slate-600 dark:text-slate-300">Buscar por nombre o teléfono</label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="client-identity-search"
                      value={identitySearch}
                      onChange={event => setIdentitySearch(event.target.value)}
                      placeholder="Escribe al menos 2 caracteres"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  {deferredIdentitySearch.length < 2 ? (
                    <p className={LIST_SECONDARY}>Busca el perfil del otro canal y confirma que sea la misma persona.</p>
                  ) : candidateQuery.isLoading ? (
                    <div className="flex justify-center py-3"><Loader2 className="h-4 w-4 animate-spin text-slate-400" /></div>
                  ) : candidateQuery.isError ? (
                    <p role="alert" className="text-xs text-red-600 dark:text-red-400">No se pudieron buscar perfiles. Intenta de nuevo.</p>
                  ) : identityCandidates.length === 0 ? (
                    <p className={LIST_SECONDARY}>No encontramos perfiles disponibles con esa búsqueda.</p>
                  ) : (
                    <div className="max-h-44 space-y-1 overflow-y-auto">
                      {identityCandidates.map((candidate: any) => (
                        <button
                          key={candidate.id}
                          type="button"
                          onClick={() => setIdentityToLink(candidate)}
                          className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-700/60"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{candidate.profile_name || candidate.phone_number || 'Perfil sin nombre'}</span>
                            <span className={LIST_SECONDARY}>{CHANNEL_LABELS[candidate.platform_type] || candidate.platform_type || 'Canal'}{candidate.phone_number ? ` · ${candidate.phone_number}` : ''}</span>
                          </span>
                          <Link2 className="h-4 w-4 shrink-0 text-accent-600" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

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
            <section className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/40">
              <div className="mb-3"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Datos del negocio</h3><p className="mt-1 text-xs text-slate-500">Campos personalizados para este cliente.</p></div>
              <CustomFieldValuesPanel contactId={user.id} />
            </section>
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

        {/* ============ SEGUIMIENTOS ============ */}
        {tab === 'tasks' && (
          <div className="space-y-4">
            {canManageTasks && (
              <form
                onSubmit={(event) => { event.preventDefault(); createTaskMutation.mutate(); }}
                className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50 sm:grid-cols-[minmax(0,1fr)_9.5rem_auto]"
              >
                <div className="min-w-0">
                  <label htmlFor="client-follow-up-title" className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Descripción del seguimiento</label>
                  <input
                    id="client-follow-up-title"
                    value={newTaskTitle}
                    onChange={(event) => setNewTaskTitle(event.target.value)}
                    placeholder="Ej. Llamar para confirmar la propuesta"
                    maxLength={180}
                    required
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="client-follow-up-date" className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Fecha límite</label>
                  <input
                    id="client-follow-up-date"
                    type="date"
                    value={newTaskDueAt}
                    onChange={(event) => setNewTaskDueAt(event.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2.5 text-sm text-slate-700 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={createTaskMutation.isLoading || !newTaskTitle.trim()}
                    className="inline-flex w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent-500 px-4 py-2.5 text-sm font-bold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {createTaskMutation.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                    Crear
                  </button>
                </div>
              </form>
            )}

            {tasksQuery.isLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
            ) : tasksQuery.isError ? (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-center text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                <p>No se pudieron cargar los seguimientos.</p>
                <button type="button" onClick={() => { void tasksQuery.refetch(); }} className="mt-2 font-semibold underline">Reintentar</button>
              </div>
            ) : taskList.length === 0 ? (
              <div className="py-8 text-center">
                <CalendarClock className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className={LIST_SECONDARY}>Este cliente todavía no tiene seguimientos.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {taskList.map((task: any) => (
                  <div key={task.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/50">
                    <div className="min-w-0 flex-1">
                      <p className={`${LIST_PRIMARY} truncate`}><EmojiText>{task.title}</EmojiText></p>
                      <p className={LIST_SECONDARY}>
                        {task.due_at ? `Vence ${formatDate(task.due_at)}` : 'Sin fecha límite'}
                        {task.assigned_user?.full_name ? ` · ${task.assigned_user.full_name}` : ''}
                      </p>
                    </div>
                    <StatusBadge status={task.status} size="sm" />
                    {canManageTasks && ['pending', 'in_progress'].includes(task.status) && (
                      <button
                        type="button"
                        onClick={() => completeTaskMutation.mutate(task.id)}
                        disabled={completeTaskMutation.isLoading}
                        aria-label={`Completar ${task.title}`}
                        title="Marcar como completada"
                        className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-emerald-500/10 hover:text-emerald-600 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'activity' && (
          <div className="max-h-[75vh] overflow-y-auto custom-scrollbar pr-1">
            <EntityActivityTimeline contactIds={linkedContactIds.length ? linkedContactIds : [user.id]} limit={30} />
          </div>
        )}

        {/* ============ CONVERSACIONES ============ */}
        {tab === 'conversations' && (
          <div className="space-y-2 max-h-[380px] overflow-y-auto custom-scrollbar">
            {linkedConversationsQuery.isLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
            ) : linkedConversationsQuery.isError ? (
              <div role="alert" className="py-8 text-center">
                <p className="text-sm text-red-600 dark:text-red-400">No se pudieron cargar las conversaciones.</p>
                <button type="button" onClick={() => { void linkedConversationsQuery.refetch(); }} className="mt-2 text-xs font-semibold underline">Reintentar</button>
              </div>
            ) : profileConversations.length === 0 ? (
              <div className="text-center py-10">
                <MessageSquare className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className={LIST_SECONDARY}>Sin conversaciones registradas.</p>
              </div>
            ) : (
              profileConversations.map((conv: any) => {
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
          <div className="max-h-[55vh] overflow-y-auto custom-scrollbar pr-1">
            <InternalNotesPanel entityType="contact" entityId={identitiesQuery.data?.primaryContactId || user.id} />
          </div>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(identityToLink)}
        onClose={() => setIdentityToLink(null)}
        onConfirm={() => linkIdentityMutation.mutate()}
        title="Vincular perfil de canal"
        message={`¿Confirmas que ${identityToLink?.profile_name || identityToLink?.phone_number || 'este perfil'} pertenece a ${displayName}? Sus conversaciones se mostrarán juntas en este perfil.`}
        confirmText="Vincular perfiles"
        isLoading={linkIdentityMutation.isLoading}
      />
      <ConfirmDialog
        open={Boolean(identityToUnlink)}
        onClose={() => setIdentityToUnlink(null)}
        onConfirm={() => unlinkIdentityMutation.mutate()}
        title="Desvincular perfil"
        message={`¿Quitar ${identityToUnlink?.profile_name || identityToUnlink?.phone_number || 'este perfil'} de ${displayName}? Sus conversaciones y notas permanecerán intactas.`}
        confirmText="Desvincular"
        isLoading={unlinkIdentityMutation.isLoading}
        variant="warning"
      />
    </Modal>
  );
};
