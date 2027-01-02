import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Kanban, Plus, DollarSign, Edit, Trash2, Building2, Goal, Columns3, Rows3, List, Clock, MessageCircle, AlertTriangle } from 'lucide-react';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { DataTable } from '../../../components/ui/DataTable';
import { LIST_CELL, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import dayjs from 'dayjs';
import { getCrmPipeline, createCrmDeal, updateCrmDeal, deleteCrmDeal, getCrmClients, getContacts, createCrmClient, getConversations } from '../../../services/api';
import { formatCurrency } from '../../../utils/currency';
import { ClientConversationModal } from '../components/ClientConversationModal';
import { InternalNotesPanel } from '../../notes/components/InternalNotesPanel';
import { localDealScope, getLocalDeals, addLocalDeal, updateLocalDeal, removeLocalDeal, isLocalDealId } from '../utils/localDeals';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { Modal } from '../../../components/ui/Modal';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorState } from '../../../components/ui/ErrorState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Dropdown } from '../../../components/ui/Dropdown';
import { useNotifications } from '../../../contexts/NotificationContext';
import { queryKeys, tenantKey } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';

type PipelineView = 'horizontal' | 'vertical' | 'all';

const stageGroup = (stage: string) => ['closed_won', 'closed_lost'].includes(stage) ? 'closed' : stage === 'proposal' ? 'negotiation' : stage;

export const Pipeline = () => {
  const queryClient = useQueryClient();
  const { organizationId, user: sessionUser } = useAuth();
  const dealScope = localDealScope(organizationId, sessionUser?.id);
  const { can } = usePermissions();
  const canManageCrm = can('crm.manage');
  const [chatTarget, setChatTarget] = useState<{ client: any; clientId: string; conversations: any[] } | null>(null);
  const [viewMode, setViewMode] = useState<PipelineView>('horizontal');
  const [closingId, setClosingId] = useState<string | null>(null);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null);
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);
  const [localVersion, setLocalVersion] = useState(0);
  const [showModal, setShowModal] = useState(false);
  const [editingDeal, setEditingDeal] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [formData, setFormData] = useState({
    client_id: '',
    name: '',
    value: 0,
    stage: 'prospecting',
    probability: 10,
    expected_close_date: '',
    notes: ''
  });
  const { addNotification } = useNotifications();

  const pipelineQuery = useQuery({
    queryKey: queryKeys.crm.pipeline(organizationId),
    queryFn: async () => {
      const [pipelineData, clientsData, conversationsData, contactsData] = await Promise.all([
        getCrmPipeline(),
        getCrmClients(),
        getConversations().catch(() => []),
        getContacts().catch(() => [])
      ]);
      return {
        pipeline: pipelineData,
        clients: clientsData,
        conversations: Array.isArray(conversationsData) ? conversationsData : [],
        contacts: Array.isArray(contactsData) ? contactsData : [],
      };
    },
  });
  const loading = pipelineQuery.isLoading;
  const clients = pipelineQuery.data?.clients || [];
  const conversations = pipelineQuery.data?.conversations || [];
  const contacts = pipelineQuery.data?.contacts || [];

  const refreshPipeline = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.crm.pipeline(organizationId) });
    void queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'crm') });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.crm(organizationId) });
  };

  // Deals guardados en localStorage (fallback cuando el backend falla)
  // se inyectan en las etapas del pipeline para seguir visibles.
  const mergeLocalDeals = (pipelineData: any[]) => {
    const localDeals = getLocalDeals(dealScope);
    if (localDeals.length === 0) return pipelineData || [];
    return (pipelineData || []).map((stage: any) => ({
      ...stage,
      deals: [
        ...(stage.deals || []),
        ...localDeals.filter((d) => stageGroup(d.stage) === stage.id || d.stage === stage.name),
      ],
    }));
  };

  const pipeline = useMemo(() => {
    void localVersion;
    return mergeLocalDeals(pipelineQuery.data?.pipeline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipelineQuery.data?.pipeline, localVersion, dealScope]);

  // Snapshot del cliente para que el deal local muestre nombre/teléfono.
  const resolveClientSnapshot = (clientId: string) => {
    const crm = clients.find((c: any) => c.id === clientId);
    if (crm) return { name: crm.name, company: crm.company, phone: crm.phone };
    const contact = contacts.find((c: any) => c.id === clientId);
    if (contact) return { name: contactName(contact), company: '', phone: contactPhone(contact) };
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const clientId = await resolveDealClientId(formData.client_id).catch(() => '');
      const payload = { ...formData, client_id: clientId };
      if (editingDeal?._local || isLocalDealId(editingDeal?.id)) {
        updateLocalDeal(dealScope, editingDeal.id, payload);
        addNotification({ type: 'success', title: 'Oportunidad actualizada', message: `"${formData.name}" fue actualizado (guardado local).` });
      } else if (editingDeal) {
        try {
          await updateCrmDeal(editingDeal.id, payload);
          addNotification({ type: 'success', title: 'Oportunidad actualizada', message: `"${formData.name}" fue actualizado correctamente.` });
        } catch {
          addNotification({ type: 'warning', title: 'Sin conexión', message: 'El servidor no respondió; la oportunidad en el servidor no fue modificada.' });
        }
      } else {
        try {
          await createCrmDeal(payload);
          addNotification({ type: 'success', title: 'Oportunidad creada', message: `"${formData.name}" fue agregado al pipeline.` });
        } catch {
          addLocalDeal(dealScope, { ...payload, crm_clients: resolveClientSnapshot(clientId) });
          addNotification({ type: 'warning', title: 'Guardado local', message: 'El servidor no respondió; la oportunidad quedó guardada en este navegador.' });
        }
      }
      setShowModal(false);
      setEditingDeal(null);
      setFormData({ client_id: '', name: '', value: 0, stage: 'prospecting', probability: 10, expected_close_date: '', notes: '' });
      setLocalVersion((v) => v + 1);
      refreshPipeline();
    } catch (error) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo guardar la oportunidad.' });
      console.error('Error saving deal:', error);
    }
  };

  const handleEdit = (deal: any) => {
    setEditingDeal(deal);
    setFormData({
      client_id: deal.client_id ? `crm:${deal.client_id}` : '',
      name: deal.name,
      value: deal.value,
      stage: deal.rawStage === 'proposal' ? 'negotiation' : deal.rawStage || deal.stage,
      probability: deal.probability,
      expected_close_date: deal.expected_close_date || '',
      notes: deal.notes || ''
    });
    setShowModal(true);
  };

  const handleDelete = (deal: { id: string; name?: string }) => {
    setDeleteTarget({ id: deal.id, name: deal.name || 'esta oportunidad' });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      if (isLocalDealId(deleteTarget.id)) {
        removeLocalDeal(dealScope, deleteTarget.id);
        setLocalVersion((v) => v + 1);
      } else {
        await deleteCrmDeal(deleteTarget.id);
        refreshPipeline();
      }
      setDeleteTarget(null);
    } catch (error) {
      console.error('Error deleting deal:', error);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMoveDeal = async (dealId: string, newStage: string) => {
    if (!canManageCrm) return;
    if (newStage === 'closed') { setClosingId(dealId); return; }
    const dealIdStr = String(dealId);
    // Actualización optimista en la caché de React Query
    queryClient.setQueryData(queryKeys.crm.pipeline(organizationId), (old: any) => {
      if (!old?.pipeline) return old;
      let moved: any = null;
      const stages = old.pipeline.map((s: any) => ({
        ...s,
        deals: (s.deals || []).filter((d: any) => {
          if (String(d.id) === dealIdStr) {
            moved = { ...d, stage: stageGroup(newStage), rawStage: newStage, outcome: newStage === 'closed_won' ? 'won' : newStage === 'closed_lost' ? 'lost' : null };
            return false;
          }
          return true;
        }),
      }));
      return {
        ...old,
        pipeline: stages.map((s: any) =>
          s.id === stageGroup(newStage) && moved ? { ...s, deals: [...(s.deals || []), moved] } : s
        ),
      };
    });

    try {
      if (isLocalDealId(dealId)) {
        updateLocalDeal(dealScope, dealId, { stage: newStage });
        setLocalVersion((v) => v + 1);
      } else {
        await updateCrmDeal(dealId, { stage: newStage });
        void queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'crm') });
        void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.crm(organizationId) });
      }
    } catch (error) {
      addNotification({ type: 'error', title: 'Cambio de etapa', message: 'No se pudo mover la oportunidad.' });
      console.error('Error moving deal:', error);
      refreshPipeline(); // resincroniza con el servidor si el cambio fue rechazado
    }
  };

  const stageOptions = pipeline.flatMap((stage) => stage.id === 'closed'
    ? [{ value: 'closed_won', label: 'Ganada' }, { value: 'closed_lost', label: 'Perdida' }]
    : [{ value: stage.id, label: stage.name }]);

  const digitsOnly = (value?: string) => (value || '').replace(/\D/g, '');
  const phonesMatch = (a?: string, b?: string) => {
    const da = digitsOnly(a);
    const db = digitsOnly(b);
    if (!da || !db) return false;
    if (da === db) return true;
    return da.slice(-9) === db.slice(-9);
  };

  // getConversations() devuelve formato normalizado: contactId.phoneNumber y channel.
  const getConversationPhone = (conv: any) =>
    conv?.contactId?.phoneNumber ||
    conv?.contactId?.phone_number ||
    (Array.isArray(conv?.contacts) ? conv.contacts[0]?.phone_number : conv?.contacts?.phone_number) ||
    conv?.contact?.phone_number ||
    conv?.contact?.phone ||
    '';

  const findClientConversations = (client: any) => {
    if (!client?.phone) return [];
    return conversations.filter((conv) => phonesMatch(getConversationPhone(conv), client.phone));
  };

  const openClientChat = (deal: any) => {
    const client = clients.find((c) => c.id === deal.client_id) || deal.crm_clients || null;
    if (!client) return;
    const matched = findClientConversations(client);
    setChatTarget({ client, clientId: deal.client_id || '', conversations: matched });
  };

  const handleAddDealFromChat = async (dealData: { name: string; value: number; stage: string; probability: number }) => {
    if (!chatTarget?.clientId) throw new Error('La oportunidad no tiene cliente asociado');
    try {
      await createCrmDeal({ ...dealData, client_id: chatTarget.clientId });
      addNotification({ type: 'success', title: 'Oportunidad creada', message: `"${dealData.name}" fue agregado al pipeline.` });
    } catch {
      addLocalDeal(dealScope, {
        ...dealData,
        client_id: chatTarget.clientId,
        crm_clients: chatTarget.client
          ? { name: chatTarget.client.name, company: chatTarget.client.company, phone: chatTarget.client.phone }
          : null,
      });
      addNotification({ type: 'warning', title: 'Guardado local', message: 'El servidor no respondió; la oportunidad quedó guardada en este navegador.' });
    }
    setLocalVersion((v) => v + 1);
    refreshPipeline();
  };

  // ── Lista unificada de clientes para el formulario de deal ──────────────
  // Combina crm_clients (CRM manual) con los contactos reales (WhatsApp, etc.).
  // Los contactos usan el prefijo "contact:" y se convierten a crm_client al guardar.
  const contactPhone = (contact: any) =>
    contact?.phone_number ||
    contact?.custom_attributes?.real_phone_number ||
    contact?.custom_attributes?.phone ||
    contact?.phone ||
    '';

  const contactName = (contact: any) =>
    contact?.profile_name || contact?.name || contact?.custom_attributes?.name || 'Sin nombre';

  const last9 = (value?: string) => digitsOnly(value).slice(-9);

  const crmClientLast9 = new Set(
    clients.map((c: any) => last9(c.phone)).filter(Boolean)
  );

  const seenContactPhones = new Set<string>();
  const contactOptions = contacts
    .map((contact: any) => ({ contact, name: contactName(contact), phone: contactPhone(contact) }))
    .filter(({ phone }) => {
      const key = last9(phone);
      if (!key || crmClientLast9.has(key) || seenContactPhones.has(key)) return false;
      seenContactPhones.add(key);
      return true;
    });

  const clientOptions = [
    ...clients.map((client: any) => ({
      value: `crm:${client.id}`,
      label: `${client.name}${client.company ? ` (${client.company})` : ''}`,
    })),
    ...contactOptions.map(({ contact, name, phone }) => ({
      value: `contact:${contact.id}`,
      label: `${name} · ${phone} (Contacto)`,
    })),
  ];

  // Resuelve el client_id del formulario: si es un contacto, lo da de alta como
  // crm_client primero (el deal solo puede referenciar crm_clients).
  const resolveDealClientId = async (rawClientId: string): Promise<string> => {
    if (rawClientId.startsWith('contact:')) {
      const contact = contacts.find((c: any) => c.id === rawClientId.slice(8));
      if (!contact) return '';
      const created = await createCrmClient({
        name: contactName(contact),
        phone: contactPhone(contact),
        source: 'whatsapp',
      });
      return created?.id || '';
    }
    return rawClientId.startsWith('crm:') ? rawClientId.slice(4) : rawClientId;
  };
  const allDeals = pipeline.flatMap((stage) =>
    (stage.deals || []).map((deal: any) => ({
      ...deal,
      stageName: stage.name,
      stageColor: stage.color,
    }))
  ).sort((a, b) =>
    new Date(b.updated_at || b.created_at || 0).getTime() -
    new Date(a.updated_at || a.created_at || 0).getTime()
  );
  const totalValue = allDeals
    .filter((deal: any) => stageGroup(deal.stage) !== 'closed')
    .reduce((sum: number, deal: any) => sum + Number(deal.value || 0), 0);
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const overdueDeals = allDeals.filter((deal: any) =>
    stageGroup(deal.stage) !== 'closed' &&
    typeof deal.expected_close_date === 'string' && deal.expected_close_date.slice(0, 10) < todayKey
  );
  const formatDate = (value?: string) => value ? new Date(value).toLocaleDateString('es-PE') : 'Sin fecha';

  // ── Drag & drop de deals entre etapas ──────────────────────────────────
  const handleDealDragStart = (dealId: string) => (e: React.DragEvent) => {
    setDraggedDealId(dealId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dealId);
  };

  const handleDealDragEnd = () => {
    setDraggedDealId(null);
    setDragOverStageId(null);
  };

  const stageDropProps = (stage: any) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDragOverStageId(stage.id);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
        setDragOverStageId((prev) => (prev === stage.id ? null : prev));
      }
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const dealId = e.dataTransfer.getData('text/plain') || draggedDealId;
      setDraggedDealId(null);
      setDragOverStageId(null);
      if (!dealId) return;
      const deal = allDeals.find((d: any) => d.id === dealId);
      if (deal && deal.stage !== stage.id) {
        handleMoveDeal(dealId, stage.id);
      }
    },
  });

  const stageDropClass = (stage: any) =>
    dragOverStageId === stage.id ? 'ring-2 ring-accent-500/60 border-accent-500/60' : '';

  const renderDealCard = (deal: any) => (
    <div
      key={deal.id}
      draggable={canManageCrm}
      onDragStart={handleDealDragStart(deal.id)}
      onDragEnd={handleDealDragEnd}
      className={`bg-white dark:bg-slate-900 rounded-xl p-4 shadow-sm border border-slate-200 dark:border-slate-700 hover:shadow-md transition-shadow cursor-grab active:cursor-grabbing select-none ${
        draggedDealId === deal.id ? 'opacity-50' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <h4 className={`${LIST_PRIMARY} flex items-center gap-1.5`}>
          {deal.name}
          {deal._local && (
            <span className="text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">Local</span>
          )}
        </h4>
        <div className="flex items-center gap-1 shrink-0">
          {deal.client_id && (
            <button
              type="button"
              onClick={() => openClientChat(deal)}
              title="Ver conversación del cliente"
              className="p-1.5 rounded-lg text-slate-400 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-accent-500/10 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
            </button>
          )}
          <KebabMenu actions={[
            { label: 'Conversación', icon: <MessageCircle className="w-3.5 h-3.5" />, onClick: () => openClientChat(deal), disabled: !deal.client_id },
            ...(canManageCrm ? [
              { label: 'Editar', icon: <Edit className="w-3.5 h-3.5" />, onClick: () => handleEdit(deal) },
              { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => handleDelete(deal), variant: 'danger' as const },
            ] : []),
          ]} />
        </div>
      </div>

      {deal.crm_clients && (
        <div className="flex items-center gap-2 mb-2 text-slate-500 dark:text-slate-400">
          <Building2 className="w-3.5 h-3.5 shrink-0" />
          <span className={`${LIST_SECONDARY} truncate`}>
            {deal.crm_clients.company || deal.crm_clients.name}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-1 text-slate-900 dark:text-white">
          <DollarSign className="w-3.5 h-3.5 text-accent-500 shrink-0" />
          <span className={`${LIST_CELL} font-bold`}>{formatCurrency(deal.value)}</span>
        </div>
        <div className="flex items-center gap-2">
          {deal.outcome === 'won' && (
            <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500">Ganado</span>
          )}
          {deal.outcome === 'lost' && (
            <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md bg-red-500/10 text-red-500">Perdido</span>
          )}
          <span className={LIST_SECONDARY}>{deal.probability}%</span>
        </div>
      </div>

      {deal.expected_close_date && (
        <div className={`${LIST_SECONDARY} flex items-center gap-1.5`}>
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Cierre: {formatDate(deal.expected_close_date)}
        </div>
      )}

      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700">
        {canManageCrm ? (
          <Dropdown
            value={deal.rawStage === 'proposal' ? 'negotiation' : deal.rawStage || deal.stage}
            onChange={(v) => handleMoveDeal(deal.id, v)}
            options={stageOptions}
          />
        ) : (
          <span className={LIST_SECONDARY}>{stageOptions.find((o) => o.value === (deal.rawStage || deal.stage))?.label || deal.stage}</span>
        )}
      </div>
    </div>
  );

  const columns = [
    {
      key: 'deal',
      header: 'Deal',
      render: (_: any, deal: any) => (
        <div>
          <p className={LIST_PRIMARY}>{deal.name}</p>
          <p className={`${LIST_SECONDARY} mt-0.5`}>Creado: {formatDate(deal.created_at)}</p>
        </div>
      ),
    },
    {
      key: 'client',
      header: 'Cliente',
      render: (_: any, deal: any) => deal.crm_clients?.company || deal.crm_clients?.name || 'Sin cliente',
    },
    {
      key: 'stage',
      header: 'Etapa',
      render: (_: any, deal: any) => (
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: deal.stageColor }} />
          {deal.stageName}
        </span>
      ),
    },
    {
      key: 'value',
      header: 'Valor',
      render: (_: any, deal: any) => <span className="font-bold text-slate-900 dark:text-white">{formatCurrency(deal.value)}</span>,
    },
    {
      key: 'probability',
      header: 'Probabilidad',
      render: (_: any, deal: any) => `${deal.probability}%`,
    },
    {
      key: 'expected_close_date',
      header: 'Fecha de cierre',
      render: (_: any, deal: any) => formatDate(deal.expected_close_date),
    },
    {
      key: 'updated_at',
      header: 'Última actualización',
      render: (_: any, deal: any) => formatDate(deal.updated_at),
    },
    {
      key: 'actions',
      header: '',
      className: 'w-12',
      render: (_: any, deal: any) => (
        <KebabMenu actions={[
          { label: 'Conversación', icon: <MessageCircle className="w-3.5 h-3.5" />, onClick: () => openClientChat(deal), disabled: !deal.client_id },
          ...(canManageCrm ? [
            { label: 'Editar', icon: <Edit className="w-3.5 h-3.5" />, onClick: () => handleEdit(deal) },
            { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => handleDelete(deal), variant: 'danger' as const },
          ] : []),
        ]} />
      ),
    },
  ];

  if (loading) return <PageLoader sectionName="Pipeline" />;

  if (pipelineQuery.isError) {
    return (
      <PageContainer>
        <PageHeader
          title="Embudo de"
          highlight="ventas"
          description="Gestiona oportunidades por etapa y da seguimiento a tu embudo comercial."
          icon={Kanban}
        />
        <PageBody>
          <ErrorState
            title="No se pudo cargar el pipeline"
            message="Vuelve a intentarlo. Si el problema continúa, revisa tu conexión o permisos."
            onRetry={() => { void pipelineQuery.refetch(); }}
          />
        </PageBody>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader 
        title="Embudo de"
        highlight="ventas"
        description="Gestiona oportunidades por etapa y da seguimiento a tu embudo comercial."
        icon={Kanban}
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={pipeline.reduce((a: any, s: any) => a + (s.deals?.length || 0), 0)} />
            {canManageCrm && (
              <HeaderButton onClick={() => setShowModal(true)} icon={<Plus className="w-4 h-4" />}>
                Nueva oportunidad
              </HeaderButton>
            )}
          </div>
        }
      />

      <PageBody scrollable={true}>
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Vista del pipeline"
            className="flex w-full items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:w-auto"
          >
            {[
              { id: 'horizontal' as const, label: 'Horizontal', icon: Columns3 },
              { id: 'vertical' as const, label: 'Vertical', icon: Rows3 },
              { id: 'all' as const, label: 'Lista', icon: List },
            ].map((option) => {
              const Icon = option.icon;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => { setViewMode(option.id); setOverdueOnly(false); }}
                  aria-pressed={viewMode === option.id}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold transition-all sm:flex-none sm:gap-2 sm:px-3 ${
                    viewMode === option.id
                      ? 'bg-accent-500/10 text-accent-600 dark:text-accent-400'
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>{allDeals.length} oportunidades</span>
            <span>Pipeline abierto: <strong className="text-slate-900 dark:text-white">{formatCurrency(totalValue)}</strong></span>
          </div>
        </div>

        {overdueDeals.length > 0 && (
          <div role="status" className="mb-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="text-sm"><strong>{overdueDeals.length}</strong> {overdueDeals.length === 1 ? 'oportunidad tiene' : 'oportunidades tienen'} una fecha de cierre vencida.</p>
            </div>
            <button type="button" onClick={() => { setViewMode('all'); setOverdueOnly(!overdueOnly); }} aria-pressed={overdueOnly} className="shrink-0 self-start rounded-lg px-2 py-1 text-xs font-bold underline underline-offset-2 hover:bg-amber-500/10 sm:self-auto">
              {overdueOnly ? 'Mostrar todas las oportunidades' : 'Revisar vencidas'}
            </button>
          </div>
        )}

        {allDeals.length === 0 ? (
          <EmptyState
            icon={Kanban}
            title="El pipeline todavía está vacío"
            description="Registra una oportunidad para empezar a organizar el proceso comercial por etapas."
            actionLabel={canManageCrm ? 'Crear oportunidad' : undefined}
            onAction={canManageCrm ? () => setShowModal(true) : undefined}
          />
        ) : viewMode === 'all' ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <DataTable
              columns={columns}
              data={overdueOnly && overdueDeals.length ? overdueDeals : allDeals}
              emptyMessage="Todavía no hay deals registrados"
            />
          </div>
        ) : viewMode === 'horizontal' ? (
          <div className="flex gap-4 overflow-x-auto pb-4">
            {pipeline.map((stage) => {
              const deals = stage.deals || [];
              const stageTotal = deals.reduce((sum: number, deal: any) => sum + Number(deal.value || 0), 0);
              return (
                <div
                  key={stage.id}
                  {...stageDropProps(stage)}
                  className={`w-[19rem] flex-shrink-0 rounded-2xl border border-slate-200 bg-slate-100/70 p-4 transition-shadow dark:border-slate-700 dark:bg-slate-800/60 sm:w-80 ${stageDropClass(stage)}`}
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: stage.color }} />
                      <h3 className={LIST_PRIMARY}>{stage.name}</h3>
                    </div>
                    <span className={`${LIST_SECONDARY} rounded-full bg-white px-2 py-1 font-bold dark:bg-slate-700`}>
                      {deals.length}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {deals.map(renderDealCard)}
                    {deals.length === 0 && (
                      <div className={`py-8 text-center ${LIST_SECONDARY}`}>
                        No hay deals en esta etapa
                      </div>
                    )}
                  </div>

                  <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700">
                    <div className="flex items-center justify-between gap-3">
                      <span className={LIST_SECONDARY}>Total etapa:</span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{formatCurrency(stageTotal)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            {pipeline.map((stage, index) => {
              const deals = stage.deals || [];
              const stageTotal = deals.reduce((sum: number, deal: any) => sum + Number(deal.value || 0), 0);
              return (
                <section
                  key={stage.id}
                  {...stageDropProps(stage)}
                  className={`overflow-hidden rounded-2xl border border-slate-200 bg-slate-100/70 transition-shadow dark:border-slate-700 dark:bg-slate-800/60 ${stageDropClass(stage)}`}
                >
                  <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-700 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-black text-slate-500 shadow-sm dark:bg-slate-700 dark:text-slate-300">
                        {index + 1}
                      </span>
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: stage.color }} />
                      <h3 className={LIST_PRIMARY}>{stage.name}</h3>
                      <span className={`${LIST_SECONDARY} rounded-full bg-white px-2 py-1 font-bold dark:bg-slate-700`}>
                        {deals.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className={LIST_SECONDARY}>Total etapa</span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{formatCurrency(stageTotal)}</span>
                    </div>
                  </div>

                  {deals.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-2 2xl:grid-cols-3">
                      {deals.map(renderDealCard)}
                    </div>
                  ) : (
                    <div className={`px-4 py-8 text-center ${LIST_SECONDARY}`}>
                      No hay deals en esta etapa
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}

        <Modal open={closingId !== null} onClose={() => setClosingId(null)} title="Resultado de la oportunidad" size="sm">
          <div className="flex flex-wrap gap-3">
            {stageOptions.filter(option => stageGroup(option.value) === 'closed').map(option => (
              <HeaderButton key={option.value} onClick={() => {
                if (closingId) void handleMoveDeal(closingId, option.value);
                setClosingId(null);
              }}>{option.label}</HeaderButton>
            ))}
          </div>
        </Modal>
        <Modal
          open={showModal}
          onClose={() => { setShowModal(false); setEditingDeal(null); setFormData({ client_id: '', name: '', value: 0, stage: 'prospecting', probability: 10, expected_close_date: '', notes: '' }); }}
          title={editingDeal ? 'Editar oportunidad' : 'Nueva oportunidad'}
          icon={<div className="w-10 h-10 bg-gradient-to-br from-accent-500 to-accent-600 rounded-xl flex items-center justify-center shadow-lg"><Goal className="w-5 h-5 text-black" /></div>}
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => { setShowModal(false); setEditingDeal(null); setFormData({ client_id: '', name: '', value: 0, stage: 'prospecting', probability: 10, expected_close_date: '', notes: '' }); }}
                className="flex-1 h-11 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-200 dark:hover:bg-slate-700 transition-all">
                Cancelar
              </button>
              <button type="submit" form="deal-form"
                className="flex-1 h-11 bg-gradient-to-r from-accent-500 to-accent-600 hover:from-accent-600 hover:to-accent-700 text-black rounded-xl font-black text-[10px] uppercase tracking-widest transition-all shadow-md">
                {editingDeal ? 'Actualizar' : 'Crear'}
              </button>
            </div>
          }
        >
          <form id="deal-form" onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Cliente <span className="text-red-400">*</span></label>
              <Dropdown
                value={formData.client_id}
                onChange={(v) => setFormData({ ...formData, client_id: v })}
                placeholder="Seleccionar cliente"
                options={clientOptions}
                searchable
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Nombre de la oportunidad <span className="text-red-400">*</span></label>
              <input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all" />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Valor (S/.)</label>
              <input type="number" value={formData.value} onChange={(e) => setFormData({ ...formData, value: parseFloat(e.target.value) || 0 })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all" />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Etapa</label>
              <Dropdown
                value={formData.stage}
                onChange={(v) => setFormData({ ...formData, stage: v })}
                options={stageOptions}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Probabilidad (%)</label>
                <input type="number" min="0" max="100" value={formData.probability} onChange={(e) => setFormData({ ...formData, probability: parseInt(e.target.value) || 0 })}
                  className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all" />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Fecha cierre</label>
                <DatePicker
                  value={formData.expected_close_date ? dayjs(formData.expected_close_date) : null}
                  onChange={(v) => setFormData({ ...formData, expected_close_date: v?.format('YYYY-MM-DD') || '' })}
                  slotProps={{ textField: { size: 'small', sx: { '& .MuiInputBase-root': { height: '40px', borderRadius: '12px', backgroundColor: '#fff', border: '1px solid #e2e8f0', fontSize: '14px' } } } }}
                  sx={{ width: '100%' }}
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Notas</label>
              <textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={3}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all resize-none" />
            </div>
          </form>
          {editingDeal && (
            <div className="mt-4 border-t border-slate-200 dark:border-slate-700 pt-4">
              <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Notas internas</h4>
              <div className="max-h-[40vh] overflow-y-auto custom-scrollbar pr-1">
                <InternalNotesPanel entityType="deal" entityId={editingDeal.id} />
              </div>
            </div>
          )}
        </Modal>

        <ConfirmDialog
          open={!!deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
          title="¿Eliminar esta oportunidad?"
          message={`Se eliminará "${deleteTarget?.name}" del pipeline. Esta acción no se puede deshacer.`}
          confirmText="Eliminar definitivamente"
          variant="danger"
          isLoading={isDeleting}
        />

        <ClientConversationModal
          open={!!chatTarget}
          onClose={() => setChatTarget(null)}
          client={chatTarget?.client || null}
          conversations={chatTarget?.conversations || []}
          onAddToPipeline={chatTarget?.clientId ? handleAddDealFromChat : undefined}
        />
      </PageBody>
    </PageContainer>
  );
};

