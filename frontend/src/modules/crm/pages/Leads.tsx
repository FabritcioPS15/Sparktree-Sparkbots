import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Phone, Mail, MessageSquare, TrendingUp, Eye, Tag, UserPlus, ListFilter, Sparkles, Target, CheckCircle2, Flame, CircleDot, Snowflake, UserRoundCheck } from 'lucide-react';
import { getLeads, updateLead, getCrmClients, convertLeadToCrmClient } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { formatPhoneNumber } from '../../../utils/phone';
import { PageHeader } from '../../../components/layout/PageHeader';
import { ErrorState } from '../../../components/ui/ErrorState';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ResponsiveList, ResponsiveColumn } from '../../../components/ui/ResponsiveList';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Dropdown } from '../../../components/ui/Dropdown';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { ViewToggle, ViewMode } from '../../../components/ui/ViewToggle';
import { Badge } from '../../../components/ui/Badge';
import { TagChip } from '../../../components/ui/TagChip';
import { TableCard } from '../../../components/ui/TableCard';
import { Modal } from '../../../components/ui/Modal';
import { LIST_CELL, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';

interface Lead {
  id: string;
  _id?: string;
  name: string;
  email?: string;
  phone: string;
  company?: string;
  status: 'new' | 'contacted' | 'qualified' | 'converted' | 'lost';
  priority: 'low' | 'medium' | 'high';
  source: 'website' | 'whatsapp' | 'referral' | 'social' | 'other';
  score: number;
  scoreBreakdown: Array<{ key: string; label: string; points: number; max: number }>;
  lastInteraction: string;
  notes: string;
  assignedTo?: string;
  tags: string[];
  conversationsCount: number;
  avgResponseTime?: number;
  budget?: string;
  timeline?: string;
  isHappyPath: boolean;
  flowCompleted: string[];
  currentStage: string;
  conversationId?: string | null;
}

const mapLead = (contact: any): Lead => {
  const attrs = contact.custom_attributes || {};
  return {
    ...contact,
    id: contact.id || contact._id,
    name: contact.profile_name || contact.name || 'Sin nombre',
    phone: contact.phone_number || contact.phone || 'Sin número',
    company: contact.company || attrs.company,
    email: contact.email || attrs.email,
    status: contact.status || attrs.status || 'new',
    priority: contact.priority || attrs.priority || 'medium',
    score: Number.isFinite(Number(contact.score)) ? Math.max(0, Math.min(100, Math.round(Number(contact.score)))) : 0,
    scoreBreakdown: Array.isArray(contact.breakdown) ? contact.breakdown : [],
    notes: attrs.notes || '',
    budget: attrs.budget,
    timeline: attrs.timeline,
    currentStage: attrs.currentStage || attrs.stage || 'Interesado',
    lastInteraction: contact.last_active_at || contact.created_at,
    isHappyPath: true,
    tags: Array.isArray(attrs.tags) ? attrs.tags : [],
    conversationsCount: contact.conversations_count || 0,
    conversationId: contact.conversation_id || null,
  };
};

const fetchLeads = async (): Promise<Lead[]> => {
  const data = await getLeads();
  return (Array.isArray(data) ? data : []).map(mapLead);
};

export const Leads = () => {
  const navigate = useNavigate();
  const { addNotification } = useNotifications();
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();
  const { can } = usePermissions();
  const canManageCrm = can('leads.update') && can('crm.manage');
  const leadsQuery = useQuery({
    queryKey: queryKeys.crm.leads(organizationId),
    queryFn: fetchLeads,
    refetchInterval: 15_000,
  });
  const leads = leadsQuery.data || [];
  const loading = leadsQuery.isLoading;
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '', email: '', company: '', budget: '', timeline: '', status: 'new' as Lead['status'] });
  const [savingEdit, setSavingEdit] = useState(false);
  const [convertingLead, setConvertingLead] = useState<Lead | null>(null);
  const [conversionClientId, setConversionClientId] = useState('new');
  const [createOpportunity, setCreateOpportunity] = useState(false);
  const [opportunityName, setOpportunityName] = useState('');
  const [opportunityValue, setOpportunityValue] = useState('');
  const [savingConversion, setSavingConversion] = useState(false);
  const itemsPerPage = 10;

  const crmClientsQuery = useQuery({
    queryKey: queryKeys.crm.clients(organizationId),
    queryFn: () => getCrmClients({ limit: 1000 }),
    enabled: !!convertingLead,
    staleTime: 60_000,
  });

  const updateLeadMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { name?: string; phone?: string; email?: string; company?: string; budget?: string; timeline?: string; status?: Lead['status'] } }) => updateLead(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.crm.leads(organizationId) });
    },
  });

  const filteredLeads = leads.filter(lead => {
    if (!lead.isHappyPath) return false;
    const matchesSearch = lead.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      lead.company?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      lead.phone.includes(searchTerm);
    const matchesStatus = statusFilter === 'all' || lead.status === statusFilter;
    const matchesPriority = priorityFilter === 'all' || lead.priority === priorityFilter;
    return matchesSearch && matchesStatus && matchesPriority;
  });

  const getStatusVariant = (status: string) => {
    switch (status) {
      case 'new': return 'info';
      case 'contacted': return 'warning';
      case 'qualified': return 'success';
      case 'converted': return 'success';
      case 'lost': return 'danger';
      default: return 'default';
    }
  };

  const getPriorityVariant = (priority: string) => {
    switch (priority) {
      case 'high': return 'danger';
      case 'medium': return 'warning';
      case 'low': return 'success';
      default: return 'default';
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-slate-800 bg-slate-100 dark:text-slate-200 dark:bg-slate-700/60';
    if (score >= 60) return 'text-slate-700 bg-slate-100 dark:text-slate-300 dark:bg-slate-700/60';
    return 'text-slate-600 bg-slate-100 dark:text-slate-400 dark:bg-slate-700/60';
  };

  const getScoreBand = (score: number) => {
    if (score >= 80) return 'Alto';
    if (score >= 60) return 'Medio';
    return 'Bajo';
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'new': return 'Nuevo';
      case 'contacted': return 'Contactado';
      case 'qualified': return 'Calificado';
      case 'converted': return 'Convertido';
      case 'lost': return 'Perdido';
      default: return status;
    }
  };

  const getPriorityText = (priority: string) => {
    switch (priority) {
      case 'high': return 'Alta';
      case 'medium': return 'Media';
      case 'low': return 'Baja';
      default: return priority;
    }
  };

  const openLeadChat = (lead: Lead) => {
    if (lead.conversationId) {
      navigate(`/conversations?conversationId=${lead.conversationId}`);
    } else {
      addNotification({
        type: 'info',
        title: 'Sin conversación',
        message: `${lead.name} aún no tiene un chat activo.`,
      });
    }
  };

  const handleEditLead = (lead: Lead) => {
    setEditingLead(lead);
    setEditForm({ name: lead.name, phone: lead.phone, email: lead.email || '', company: lead.company || '', budget: lead.budget || '', timeline: lead.timeline || '', status: lead.status });
  };

  const handleSaveEdit = async () => {
    if (!editingLead) return;
    setSavingEdit(true);
    try {
      await updateLeadMutation.mutateAsync({
        id: editingLead.id,
        data: { ...editForm },
      });
      addNotification({ type: 'success', title: 'Lead actualizado', message: `${editForm.name} fue actualizado.` });
      setEditingLead(null);
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo guardar.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const startConversion = (lead: Lead) => {
    setConvertingLead(lead);
    setConversionClientId('new');
    setCreateOpportunity(false);
    setOpportunityName(`Seguimiento de ${lead.name}`);
    setOpportunityValue(lead.budget && Number.isFinite(Number(lead.budget)) ? String(Number(lead.budget)) : '');
  };

  const handleConvertLead = async () => {
    if (!convertingLead) return;
    if (createOpportunity && (!opportunityValue || !Number.isFinite(Number(opportunityValue)) || Number(opportunityValue) < 0)) {
      addNotification({ type: 'warning', title: 'Revisa el valor', message: 'Ingresa un valor estimado válido para la oportunidad.' });
      return;
    }
    setSavingConversion(true);
    try {
      await convertLeadToCrmClient(convertingLead.id, {
        clientId: conversionClientId === 'new' ? undefined : conversionClientId,
        createOpportunity,
        opportunityName: opportunityName.trim(),
        opportunityValue: createOpportunity ? Number(opportunityValue) : undefined,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.crm.leads(organizationId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.crm.leadSummary(organizationId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.crm.clients(organizationId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.crm.deals(organizationId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.crm(organizationId) }),
      ]);
      addNotification({ type: 'success', title: 'Lead convertido', message: createOpportunity ? 'Se vinculó el cliente y se creó la oportunidad.' : 'El contacto ahora figura como cliente del CRM.' });
      setConvertingLead(null);
    } catch (error: any) {
      addNotification({ type: 'error', title: 'No se pudo convertir', message: error?.response?.data?.error || 'Inténtalo de nuevo.' });
    } finally {
      setSavingConversion(false);
    }
  };

  const totalPages = Math.ceil(filteredLeads.length / itemsPerPage);
  const paginatedLeads = filteredLeads.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const responsiveColumns: ResponsiveColumn<Lead>[] = [
    {
      key: 'lead',
      header: 'Lead',
      mobilePriority: 'high',
      render: (_value, lead) => (
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 text-sm shrink-0">
            {lead.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className={`${LIST_CELL} truncate`}>{lead.name}</div>
            {lead.company && <div className={`${LIST_SECONDARY} truncate`}>{lead.company}</div>}
          </div>
        </div>
      )
    },
    {
      key: 'contact',
      header: 'Contacto',
      mobilePriority: 'high',
      render: (_value, lead) => (
        <div className="space-y-0.5 min-w-0">
          <div className={`${LIST_SECONDARY} flex items-center gap-1.5 min-w-0`}>
            <Mail className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{lead.email || 'Sin correo'}</span>
          </div>
          <div className={`${LIST_SECONDARY} flex items-center gap-1.5 min-w-0`}>
            <Phone className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{(() => { const p = formatPhoneNumber(lead.phone); return p.prefix ? `${p.prefix} ${p.number}` : lead.phone; })()}</span>
          </div>
        </div>
      )
    },
    {
      key: 'status',
      header: 'Estado',
      mobilePriority: 'medium',
      render: (_value, lead) => (
        <div className="flex flex-col items-start gap-1">
          <div className="space-y-1">
            <Badge variant={getStatusVariant(lead.status)} size="xs" dot>
              {getStatusText(lead.status)}
            </Badge>
            <div className="flex items-center gap-1">
              <Badge variant={getPriorityVariant(lead.priority)} size="xs" shape="rounded">
                {getPriorityText(lead.priority)}
              </Badge>
            </div>
          </div>
        </div>
      )
    },
    {
      key: 'score',
      header: 'Score',
      mobilePriority: 'medium',
      render: (_value, lead) => (
        <span className={`inline-flex min-w-9 justify-center rounded-full px-2.5 py-1 ${LIST_CELL} ${getScoreColor(lead.score)}`}>
          {lead.score}
        </span>
      )
    },
    {
      key: 'currentStage',
      header: 'Etapa',
      mobilePriority: 'low',
      render: (_value, lead) => <span className={LIST_CELL}>{lead.currentStage || 'Sin etapa'}</span>
    },
    {
      key: 'lastInteraction',
      header: 'Última actividad',
      mobilePriority: 'low',
      render: (_value, lead) => (
        <span className={LIST_SECONDARY}>
          {lead.lastInteraction ? new Date(lead.lastInteraction).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Sin actividad'}
        </span>
      )
    }
  ];

  if (loading) return <PageLoader sectionName="Todos los leads" />;
  if (leadsQuery.isError) return (
    <PageContainer>
      <PageHeader title="Leads" description="Consulta y da seguimiento a tus leads y prospectos." />
      <PageBody><ErrorState message="No se pudieron cargar los leads." onRetry={() => leadsQuery.refetch()} /></PageBody>
    </PageContainer>
  );

  return (
    <PageContainer>
      <PageHeader
        title="Todos los"
        highlight="leads"
        description="Administra tus leads desde una sola vista. Prospecto es una etapa del cliente; aquí puedes calificar, dar seguimiento y convertir oportunidades."
        icon={TrendingUp}
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={leads.length} />

          </div>
        }
      />

      <PageBody>
        <TableCard>
          {/* ── Barra de filtros unificada ── */}
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <SearchBar
              placeholder="Buscar por nombre, empresa o teléfono..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Dropdown
                value={statusFilter}
                onChange={(v) => { setStatusFilter(v); setCurrentPage(1); }}
                options={[
                  { value: 'all', label: 'Todos los Estados', icon: ListFilter },
                  { value: 'new', label: 'Nuevos', icon: Sparkles },
                  { value: 'contacted', label: 'Contactados', icon: Phone },
                  { value: 'qualified', label: 'Calificados', icon: Target },
                  { value: 'converted', label: 'Convertidos', icon: CheckCircle2 },
                ]}
              />
              <Dropdown
                value={priorityFilter}
                onChange={(v) => { setPriorityFilter(v); setCurrentPage(1); }}
                options={[
                  { value: 'all', label: 'Todas las prioridades', icon: ListFilter },
                  { value: 'high', label: 'Prioridad Alta', icon: Flame },
                  { value: 'medium', label: 'Prioridad Media', icon: CircleDot },
                  { value: 'low', label: 'Prioridad Baja', icon: Snowflake },
                ]}
              />
              <ViewToggle value={viewMode} onChange={setViewMode} />
            </div>
          </div>

          {viewMode === 'table' ? (
            <ResponsiveList
              columns={responsiveColumns}
              data={paginatedLeads}
              onRowClick={(lead) => setSelectedLead(lead)}
              getId={(lead) => lead.id}
              actions={(lead) => [
                {
                  element: (
                    <KebabMenu actions={[
                      { label: 'Ver Detalle', icon: <Eye className="w-3.5 h-3.5" />, onClick: () => setSelectedLead(lead) },
                      { label: 'Enviar Mensaje', icon: <MessageSquare className="w-3.5 h-3.5" />, onClick: () => openLeadChat(lead) },
                      ...(canManageCrm && lead.status !== 'converted' ? [{ label: 'Convertir en cliente', icon: <UserRoundCheck className="w-3.5 h-3.5" />, onClick: () => startConversion(lead) }] : []),
                    ]} />
                  )
                }
              ]}
              emptyMessage="No hay leads que coincidan con los filtros."
              pagination={{
                currentPage,
                totalPages,
                onPageChange: setCurrentPage
              }}
            />
          ) : (
            <>
              {paginatedLeads.length === 0 ? (
                <div className="text-center py-16 text-slate-400">
                  <TrendingUp className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p className="font-semibold">Sin leads</p>
                  <p className="text-sm">Ajusta los filtros para ver resultados.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {paginatedLeads.map((lead) => (
                    <div
                      key={lead.id}
                      onClick={() => setSelectedLead(lead)}
                      className="group bg-white dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 rounded-2xl p-4 hover:border-accent-500/40 hover:shadow-lg hover:shadow-accent-500/5 transition-all cursor-pointer"
                    >
                      {/* Header */}
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 text-sm">
                            {lead.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm text-slate-900 dark:text-white truncate">{lead.name}</p>
                            {lead.company && <p className="text-xs text-slate-500 truncate">{lead.company}</p>}
                          </div>
                        </div>
                        <div className="flex flex-col items-center shrink-0">
                          <div className={`min-w-9 h-8 px-2 rounded-lg flex items-center justify-center text-sm ${getScoreColor(lead.score)}`}>
                            {lead.score}
                          </div>
                          <span className="text-[10px] text-slate-500 mt-0.5">Score</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mb-3">
                        <span>{lead.email || 'Sin correo'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatPhoneNumber(lead.phone).full || lead.phone}</span>
                      </div>

                      {/* Tags */}
                      {lead.tags.length > 0 && (
                        <div className="flex gap-1.5 flex-wrap mb-3">
                          {lead.tags.slice(0, 2).map((tag, i) => (
                            <span key={i} className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300 rounded-md">{tag}</span>
                          ))}
                          {lead.tags.length > 2 && <span className="text-xs text-slate-500 px-1 py-0.5">+{lead.tags.length - 2}</span>}
                        </div>
                      )}

                      {/* Status & Priority */}
                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-700/50">
                        <Badge variant={getStatusVariant(lead.status)} size="xs" dot>
                          {getStatusText(lead.status)}
                        </Badge>
                        <span className="text-xs text-slate-500 dark:text-slate-400">Prioridad {getPriorityText(lead.priority).toLowerCase()}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-6">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`w-8 h-8 rounded-lg text-sm font-bold transition-all ${
                        page === currentPage
                          ? 'bg-accent-500 text-black'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {page}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </TableCard>

        <Modal
          open={!!selectedLead}
          onClose={() => setSelectedLead(null)}
          title={selectedLead?.name || 'Detalle del lead'}
          subtitle={selectedLead?.company || 'Información y seguimiento'}
          size="xl"
          icon={selectedLead ? <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-sm text-slate-600 dark:text-slate-300">{selectedLead.name.charAt(0).toUpperCase()}</div> : undefined}
          footer={selectedLead ? (
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button type="button" onClick={() => { openLeadChat(selectedLead); setSelectedLead(null); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-accent-400 transition-colors">
                <MessageSquare className="w-4 h-4" /> Abrir conversación
              </button>
              {canManageCrm && selectedLead.status !== 'converted' && (
                <button type="button" onClick={() => { startConversion(selectedLead); setSelectedLead(null); }} className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-200 px-4 py-2.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300 dark:hover:bg-emerald-950/30">
                  <UserRoundCheck className="w-4 h-4" /> Convertir en cliente
                </button>
              )}
              {canManageCrm && (
                <button type="button" onClick={() => { handleEditLead(selectedLead); setSelectedLead(null); }} className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                  Editar lead
                </button>
              )}
            </div>
          ) : undefined}
        >
          {selectedLead && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={getStatusVariant(selectedLead.status)} size="sm" dot>{getStatusText(selectedLead.status)}</Badge>
                <Badge variant={getPriorityVariant(selectedLead.priority)} size="sm">Prioridad {getPriorityText(selectedLead.priority)}</Badge>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <section className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Contacto</h3>
                  <div className="space-y-2">
                    <div className="flex items-start gap-2.5"><Mail className="w-4 h-4 mt-0.5 text-slate-400" /><div className="min-w-0"><p className="text-xs text-slate-500">Correo</p><p className="text-sm text-slate-800 dark:text-slate-200 break-all">{selectedLead.email || 'Sin correo'}</p></div></div>
                    <div className="flex items-start gap-2.5"><Phone className="w-4 h-4 mt-0.5 text-slate-400" /><div><p className="text-xs text-slate-500">Teléfono</p><p className="text-sm text-slate-800 dark:text-slate-200">{(() => { const p = formatPhoneNumber(selectedLead.phone); return p.prefix ? `${p.prefix} ${p.number}` : selectedLead.phone; })()}</p></div></div>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Calificación</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div><p className="text-xs text-slate-500">Score automático</p><p className="text-sm text-slate-800 dark:text-slate-200">{selectedLead.score} / 100 · {getScoreBand(selectedLead.score)}</p></div>
                    <div><p className="text-xs text-slate-500">Etapa</p><p className="text-sm text-slate-800 dark:text-slate-200">{selectedLead.currentStage || 'Sin etapa'}</p></div>
                    <div><p className="text-xs text-slate-500">Presupuesto</p><p className="text-sm text-slate-800 dark:text-slate-200">{selectedLead.budget || 'Sin definir'}</p></div>
                    <div><p className="text-xs text-slate-500">Plazo</p><p className="text-sm text-slate-800 dark:text-slate-200">{selectedLead.timeline || 'Sin definir'}</p></div>
                    <p className="col-span-2 text-xs text-slate-500 dark:text-slate-400">Se calcula con los datos de contacto (30 puntos), calificación (50) y actividad (20). La automatización por sí sola no suma puntos.</p>
                  </div>
                </section>
              </div>

              <section className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Desglose del score</h3>
                  <span className="text-xs text-slate-500">Bajo 0–59 · Medio 60–79 · Alto 80–100</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
                  {selectedLead.scoreBreakdown.map(item => (
                    <div key={item.key} className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-slate-600 dark:text-slate-300">{item.label}</span>
                      <span className="tabular-nums text-slate-500">{item.points} / {item.max}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Notas</h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{selectedLead.notes || 'No hay notas registradas.'}</p>
              </section>

              {selectedLead.tags.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Etiquetas</h3>
                  <div className="flex flex-wrap gap-2">
                    {selectedLead.tags.map((tag, index) => <TagChip key={index} color="slate" size="sm" icon={<Tag className="w-3 h-3" />}>{tag}</TagChip>)}
                  </div>
                </section>
              )}
            </div>
          )}
        </Modal>

        <Modal
          open={!!convertingLead}
          onClose={() => setConvertingLead(null)}
          title="Convertir lead en cliente"
          subtitle="Vincula el contacto con el CRM y, si corresponde, abre una oportunidad comercial."
          size="lg"
          loading={savingConversion}
          icon={<UserRoundCheck className="h-5 w-5 text-emerald-600" />}
          footer={(
            <div className="flex justify-end gap-2">
              <button type="button" disabled={savingConversion} onClick={() => setConvertingLead(null)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Cancelar</button>
              <button type="button" disabled={savingConversion || crmClientsQuery.isLoading || crmClientsQuery.isError} onClick={() => { void handleConvertLead(); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                <UserRoundCheck className="h-4 w-4" /> {savingConversion ? 'Convirtiendo…' : 'Confirmar conversión'}
              </button>
            </div>
          )}
        >
          {convertingLead && (
            <div className="space-y-5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800/60">
                <p className="font-semibold text-slate-900 dark:text-white">{convertingLead.name}</p>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">{convertingLead.phone}{convertingLead.email ? ` · ${convertingLead.email}` : ''}</p>
              </div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Perfil de cliente en CRM
                <select value={conversionClientId} onChange={(event) => setConversionClientId(event.target.value)} disabled={crmClientsQuery.isLoading || crmClientsQuery.isError} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                  <option value="new">Crear un nuevo cliente con este contacto</option>
                  {(crmClientsQuery.data || []).map((client: any) => <option key={client.id} value={client.id}>{client.name}{client.phone ? ` · ${client.phone}` : ''}</option>)}
                </select>
              </label>
              {crmClientsQuery.isLoading && <p role="status" className="text-sm text-slate-500">Cargando clientes del CRM…</p>}
              {crmClientsQuery.isError && <p role="alert" className="text-sm text-rose-600">No se pudieron cargar los clientes. Cierra y vuelve a abrir esta ventana.</p>}
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <input type="checkbox" checked={createOpportunity} onChange={(event) => setCreateOpportunity(event.target.checked)} className="mt-1 accent-emerald-600" />
                <span><span className="block text-sm font-medium text-slate-800 dark:text-slate-100">Crear una oportunidad</span><span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">Se agregará al pipeline en etapa de prospectación y quedará vinculada al cliente.</span></span>
              </label>
              {createOpportunity && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 sm:col-span-2">Nombre de oportunidad
                    <input value={opportunityName} onChange={(event) => setOpportunityName(event.target.value)} maxLength={120} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Valor estimado (PEN)
                    <input type="number" min="0" step="0.01" value={opportunityValue} onChange={(event) => setOpportunityValue(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white" />
                  </label>
                </div>
              )}
            </div>
          )}
        </Modal>

        {/* Modal Editar Lead */}
        <Modal
          open={editingLead !== null}
          onClose={() => setEditingLead(null)}
          title="Editar lead"
          subtitle="Actualiza la información de contacto."
          size="md"
          loading={savingEdit}
          icon={<div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center"><UserPlus className="w-4 h-4 text-slate-600 dark:text-slate-300" /></div>}
          footer={(
            <div className="flex justify-end gap-2">
              <button type="button" disabled={savingEdit} onClick={() => setEditingLead(null)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50">Cancelar</button>
              <button type="button" onClick={handleSaveEdit} disabled={savingEdit} className="rounded-lg bg-accent-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-accent-400 disabled:opacity-50">{savingEdit ? 'Guardando…' : 'Guardar cambios'}</button>
            </div>
          )}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Nombre
              <input type="text" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="mt-1.5 w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg focus:border-accent-500/50 focus:ring-2 focus:ring-accent-500/10 outline-none transition-colors text-sm text-slate-900 dark:text-white" />
            </label>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Teléfono
              <input type="tel" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} className="mt-1.5 w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg focus:border-accent-500/50 focus:ring-2 focus:ring-accent-500/10 outline-none transition-colors text-sm text-slate-900 dark:text-white" />
            </label>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Correo
              <input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="mt-1.5 w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg focus:border-accent-500/50 focus:ring-2 focus:ring-accent-500/10 outline-none transition-colors text-sm text-slate-900 dark:text-white" />
            </label>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Empresa
              <input type="text" value={editForm.company} onChange={(e) => setEditForm({ ...editForm, company: e.target.value })} className="mt-1.5 w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg focus:border-accent-500/50 focus:ring-2 focus:ring-accent-500/10 outline-none transition-colors text-sm text-slate-900 dark:text-white" />
            </label>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Presupuesto estimado
              <input type="text" value={editForm.budget} onChange={(e) => setEditForm({ ...editForm, budget: e.target.value })} className="mt-1.5 w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg focus:border-accent-500/50 focus:ring-2 focus:ring-accent-500/10 outline-none transition-colors text-sm text-slate-900 dark:text-white" />
            </label>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Plazo estimado
              <input type="text" value={editForm.timeline} onChange={(e) => setEditForm({ ...editForm, timeline: e.target.value })} className="mt-1.5 w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg focus:border-accent-500/50 focus:ring-2 focus:ring-accent-500/10 outline-none transition-colors text-sm text-slate-900 dark:text-white" />
            </label>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Estado de calificación</label>
              <Dropdown
                value={editForm.status}
                onChange={(status) => setEditForm({ ...editForm, status: status as Lead['status'] })}
                options={[
                  { value: 'new', label: 'Nuevo' },
                  { value: 'contacted', label: 'Contactado' },
                  { value: 'qualified', label: 'Calificado' },
                  { value: 'lost', label: 'Perdido' },
                ]}
              />
            </div>
          </div>
        </Modal>
      </PageBody>
    </PageContainer>
  );
};
