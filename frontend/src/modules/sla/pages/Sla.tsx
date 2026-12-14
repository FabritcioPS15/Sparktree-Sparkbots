import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Timer, Gauge, AlertTriangle, CheckCircle2, PauseCircle, Plus, Pencil,
  Copy, Trash2, CalendarClock, Globe, ListTodo,
} from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { Card } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Modal } from '../../../components/ui/Modal';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Badge } from '../../../components/ui/Badge';
import { LIST_SECONDARY, LIST_HEADER, LIST_PRIMARY, LIST_CELL } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { usePermissions } from '../../../hooks/usePermissions';
import {
  getSlaPolicies, createSlaPolicy, updateSlaPolicy, deleteSlaPolicy,
  duplicateSlaPolicy, SlaPolicy, SlaPolicyInput,
  getSlaSummary, getSlaCompliance, getSlaBreakdown, getSlaAttention,
  getBusinessIntervals, createBusinessInterval, deleteBusinessInterval,
  getBusinessExceptions, saveBusinessException, deleteBusinessException,
  getOrgSchedule, setOrgTimezone,
  BusinessInterval, BusinessDayException, SlaDashboardFilters,
} from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';

const TABS = [
  { key: 'panel', label: 'Panel', icon: Gauge },
  { key: 'policies', label: 'Políticas', icon: Timer },
  { key: 'hours', label: 'Horarios', icon: CalendarClock },
] as const;
type TabKey = typeof TABS[number]['key'];

const DAY_NAMES = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const CHANNELS = ['whatsapp', 'whatsapp_cloud', 'instagram', 'facebook_messenger', 'telegram', 'tiktok', 'mercadolibre', 'email'];
const CONV_PRIORITIES = ['urgent', 'high', 'normal', 'low'];

const STATUS_LABELS: Record<string, string> = {
  active: 'Activo', warning: 'Advertencia', breached: 'Incumplido',
  paused: 'Pausado', completed: 'Completado', cancelled: 'Cancelado',
};
const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'default'> = {
  active: 'info', warning: 'warning', breached: 'danger',
  paused: 'default', completed: 'success', cancelled: 'default',
};

const fmtSecs = (s: number | null | undefined): string => {
  if (s == null) return '—';
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${(s / 3600).toFixed(1)}h`;
  return `${(s / 86400).toFixed(1)}d`;
};
const fmtDate = (v?: string | null) => v ? new Date(v).toLocaleString() : '—';

const emptyPolicyForm: SlaPolicyInput = {
  name: '', description: '', is_active: true, is_default: false, priority: 100,
  channel: null, department_id: null, conversation_priority: null,
  first_response_target_seconds: 3600,
  next_response_target_seconds: null,
  resolution_target_seconds: 28800,
  business_hours_mode: 'business',
  pause_outside_business_hours: true,
  pause_waiting_customer: false,
  warning_threshold_percent: 80,
  escalation_config: {},
};

export const Sla = () => {
  const { organizationId } = useAuth();
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const canRead = can('sla.read') || can('reports.read');
  const canManage = can('sla.manage');

  const [tab, setTab] = useState<TabKey>('panel');
  const [filters, setFilters] = useState<SlaDashboardFilters>({});
  const [breakdownBy, setBreakdownBy] = useState<'agent' | 'department' | 'channel' | 'priority'>('agent');

  // ---------- queries ----------
  const policiesQuery = useQuery({
    queryKey: queryKeys.sla.policies(organizationId, true),
    queryFn: () => getSlaPolicies(true),
    enabled: canRead,
  });
  const policies = (policiesQuery.data || []) as SlaPolicy[];

  const summaryQuery = useQuery({
    queryKey: queryKeys.sla.summary(organizationId, filters),
    queryFn: () => getSlaSummary(filters),
    enabled: canRead && tab === 'panel',
  });
  const complianceQuery = useQuery({
    queryKey: queryKeys.sla.compliance(organizationId, 30, filters),
    queryFn: () => getSlaCompliance(30, filters),
    enabled: canRead && tab === 'panel',
  });
  const breakdownQuery = useQuery({
    queryKey: queryKeys.sla.breakdown(organizationId, breakdownBy, filters),
    queryFn: () => getSlaBreakdown(breakdownBy, filters),
    enabled: canRead && tab === 'panel',
  });
  const attentionQuery = useQuery({
    queryKey: queryKeys.sla.attention(organizationId, filters),
    queryFn: () => getSlaAttention(filters, 50),
    enabled: canRead && tab === 'panel',
    refetchInterval: 60_000,
  });

  const intervalsQuery = useQuery({
    queryKey: queryKeys.sla.intervals(organizationId),
    queryFn: getBusinessIntervals,
    enabled: canRead && tab === 'hours',
  });
  const exceptionsQuery = useQuery({
    queryKey: queryKeys.sla.exceptions(organizationId),
    queryFn: getBusinessExceptions,
    enabled: canRead && tab === 'hours',
  });
  const scheduleQuery = useQuery({
    queryKey: queryKeys.sla.schedule(organizationId),
    queryFn: getOrgSchedule,
    enabled: canRead && tab === 'hours',
  });

  const intervals = (intervalsQuery.data || []) as BusinessInterval[];
  const exceptions = (exceptionsQuery.data || []) as BusinessDayException[];

  // ---------- mutations: políticas ----------
  const invalidateSla = () => {
    queryClient.invalidateQueries({ queryKey: ['sla'] });
    queryClient.invalidateQueries({ queryKey: queryKeys.sla.policies(organizationId, true) });
  };

  const saveMutation = useMutation({
    mutationFn: ({ id, data }: { id?: string; data: SlaPolicyInput }) =>
      id ? updateSlaPolicy(id, data) : createSlaPolicy(data),
    onSuccess: (res: any) => {
      invalidateSla();
      setPolicyModal(null);
      if (res?.warnings?.length) {
        addNotification({ type: 'warning', title: 'Advertencia de política', message: res.warnings[0] });
      } else {
        addNotification({ type: 'success', title: 'Política guardada' });
      }
    },
    onError: (e: any) => addNotification({ type: 'error', title: 'Error', message: e?.response?.data?.error || e.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSlaPolicy,
    onSuccess: () => { invalidateSla(); setDeleteTarget(null); addNotification({ type: 'success', title: 'Política desactivada' }); },
    onError: (e: any) => addNotification({ type: 'error', title: 'Error', message: e?.response?.data?.error || e.message }),
  });

  const duplicateMutation = useMutation({
    mutationFn: duplicateSlaPolicy,
    onSuccess: () => { invalidateSla(); addNotification({ type: 'success', title: 'Política duplicada (inactiva)' }); },
    onError: (e: any) => addNotification({ type: 'error', title: 'Error', message: e?.response?.data?.error || e.message }),
  });

  // ---------- mutations: horarios ----------
  const intervalMutation = useMutation({
    mutationFn: ({ id, data }: { id?: string; data: any }) =>
      id ? Promise.resolve() : createBusinessInterval(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sla.intervals(organizationId) });
      setIntervalForm(null);
      addNotification({ type: 'success', title: 'Intervalo guardado' });
    },
    onError: (e: any) => addNotification({ type: 'error', title: 'Error', message: e?.response?.data?.error || e.message }),
  });

  const deleteIntervalMutation = useMutation({
    mutationFn: deleteBusinessInterval,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sla.intervals(organizationId) });
      addNotification({ type: 'success', title: 'Intervalo eliminado' });
    },
    onError: (e: any) => addNotification({ type: 'error', title: 'Error', message: e?.response?.data?.error || e.message }),
  });

  const exceptionMutation = useMutation({
    mutationFn: saveBusinessException,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sla.exceptions(organizationId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.sla.schedule(organizationId) });
      setExceptionForm(null);
      addNotification({ type: 'success', title: 'Excepción guardada' });
    },
    onError: (e: any) => addNotification({ type: 'error', title: 'Error', message: e?.response?.data?.error || e.message }),
  });

  const deleteExceptionMutation = useMutation({
    mutationFn: deleteBusinessException,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sla.exceptions(organizationId) });
      addNotification({ type: 'success', title: 'Excepción eliminada' });
    },
    onError: (e: any) => addNotification({ type: 'error', title: 'Error', message: e?.response?.data?.error || e.message }),
  });

  const tzMutation = useMutation({
    mutationFn: setOrgTimezone,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sla.schedule(organizationId) });
      addNotification({ type: 'success', title: 'Zona horaria actualizada' });
    },
    onError: (e: any) => addNotification({ type: 'error', title: 'Error', message: e?.response?.data?.error || e.message }),
  });

  // ---------- estado formularios ----------
  const [policyModal, setPolicyModal] = useState<{ id?: string; form: SlaPolicyInput } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SlaPolicy | null>(null);
  const [intervalForm, setIntervalForm] = useState<{ day_of_week: number; start_time: string; end_time: string; label: string } | null>(null);
  const [exceptionForm, setExceptionForm] = useState<{ exception_date: string; is_closed: boolean; open_time: string; close_time: string; label: string } | null>(null);
  const [tzInput, setTzInput] = useState('');

  const openPolicyModal = (p?: SlaPolicy) => {
    setPolicyModal(p
      ? { id: p.id, form: { ...emptyPolicyForm, ...p, escalation_config: p.escalation_config || {} } }
      : { form: { ...emptyPolicyForm } });
  };

  const policyColumns = useMemo(() => [
    {
      key: 'name', header: 'Política',
      render: (_: any, p: SlaPolicy) => (
        <div>
          <p className={LIST_PRIMARY}>{p.name}</p>
          {p.description && <p className={LIST_SECONDARY}>{p.description}</p>}
        </div>
      ),
    },
    {
      key: 'priority', header: 'Prioridad',
      render: (v: number) => <span className={LIST_CELL}>{v}</span>,
    },
    {
      key: 'channel', header: 'Canal',
      render: (v: string | null) => <span className={LIST_SECONDARY}>{v || 'Todos'}</span>,
    },
    {
      key: 'targets', header: 'Objetivos',
      render: (_: any, p: SlaPolicy) => (
        <span className={LIST_SECONDARY}>
          1ª {fmtSecs(p.first_response_target_seconds)} · sig. {fmtSecs(p.next_response_target_seconds)} · res. {fmtSecs(p.resolution_target_seconds)}
        </span>
      ),
    },
    {
      key: 'business_hours_mode', header: 'Horario',
      render: (v: string) => <Badge variant={v === 'business' ? 'info' : 'default'} size="sm">{v === 'business' ? 'Laboral' : 'Calendario'}</Badge>,
    },
    {
      key: 'is_active', header: 'Estado',
      render: (v: boolean, p: SlaPolicy) => (
        <div className="flex items-center gap-2">
          <StatusBadge status={v ? 'active' : 'inactive'} />
          {p.is_default && <Badge variant="warning" size="sm">Default</Badge>}
        </div>
      ),
    },
    {
      key: 'actions', header: '',
      render: (_: any, p: SlaPolicy) => canManage && (
        <div className="flex items-center gap-1 justify-end">
          <button onClick={() => duplicateMutation.mutate(p.id)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800" title="Duplicar"><Copy className="w-4 h-4" /></button>
          <button onClick={() => openPolicyModal(p)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800" title="Editar"><Pencil className="w-4 h-4" /></button>
          <button onClick={() => setDeleteTarget(p)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 text-red-500" title="Desactivar"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
    },
  ], [canManage]);

  const intervalColumns = useMemo(() => [
    { key: 'day_of_week', header: 'Día', render: (v: number) => <span className={LIST_PRIMARY}>{DAY_NAMES[v] || v}</span> },
    { key: 'start_time', header: 'Inicio', render: (v: string) => <span className={LIST_CELL}>{String(v).slice(0, 5)}</span> },
    { key: 'end_time', header: 'Fin', render: (v: string) => <span className={LIST_CELL}>{String(v).slice(0, 5)}</span> },
    { key: 'label', header: 'Etiqueta', render: (v: string | null) => <span className={LIST_SECONDARY}>{v || '—'}</span> },
    {
      key: 'actions', header: '',
      render: (_: any, i: BusinessInterval) => canManage && (
        <div className="flex justify-end">
          <button onClick={() => deleteIntervalMutation.mutate(i.id)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 text-red-500"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
    },
  ], [canManage, intervals]);

  const exceptionColumns = useMemo(() => [
    { key: 'exception_date', header: 'Fecha', render: (v: string) => <span className={LIST_PRIMARY}>{v}</span> },
    {
      key: 'is_closed', header: 'Tipo',
      render: (v: boolean, e: BusinessDayException) => (
        <Badge variant={v ? 'danger' : 'success'} size="sm">
          {v ? 'Día libre' : `${String(e.open_time || '').slice(0, 5)}–${String(e.close_time || '').slice(0, 5)}`}
        </Badge>
      ),
    },
    { key: 'label', header: 'Etiqueta', render: (v: string | null) => <span className={LIST_SECONDARY}>{v || '—'}</span> },
    {
      key: 'actions', header: '',
      render: (_: any, e: BusinessDayException) => canManage && (
        <div className="flex justify-end">
          <button onClick={() => deleteExceptionMutation.mutate(e.id)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 text-red-500"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
    },
  ], [canManage]);

  const attentionColumns = useMemo(() => [
    {
      key: 'status', header: 'Estado',
      render: (v: string) => <Badge variant={STATUS_VARIANTS[v] || 'default'} size="sm">{STATUS_LABELS[v] || v}</Badge>,
    },
    { key: 'conversationId', header: 'Conversación', render: (v: string) => <span className={LIST_SECONDARY}>{v?.slice(0, 8)}…</span> },
    { key: 'priority', header: 'Prioridad', render: (v: string | null) => <span className={LIST_CELL}>{v || 'normal'}</span> },
    { key: 'channel', header: 'Canal', render: (v: string | null) => <span className={LIST_SECONDARY}>{v || '—'}</span> },
    { key: 'ageSeconds', header: 'Antigüedad', render: (v: number) => <span className={LIST_CELL}>{fmtSecs(v)}</span> },
    { key: 'cycleStartedAt', header: 'Inicio ciclo', render: (v: string) => <span className={LIST_SECONDARY}>{fmtDate(v)}</span> },
  ], []);

  const summary = summaryQuery.data;
  const compliance = complianceQuery.data || [];
  const breakdown = breakdownQuery.data || [];
  const attention = attentionQuery.data || [];
  const maxComplianceTotal = Math.max(1, ...compliance.map(c => c.total));
  const maxBreakdown = Math.max(1, ...breakdown.map(b => b.total));

  if (!canRead) {
    return (
      <PageContainer>
        <PageHeader title="SLA" description="Service Level Agreement" />
        <PageBody><EmptyState title="Sin permisos" description="No tienes acceso al módulo SLA." /></PageBody>
      </PageContainer>
    );
  }

  const loading = policiesQuery.isLoading || (tab === 'panel' && summaryQuery.isLoading);

  return (
    <PageContainer>
      <PageHeader
        title="SLA — Calidad de Atención"
        description="Políticas de nivel de servicio, horarios laborales y métricas de cumplimiento"
      />
      <PageBody>
        {/* Tabs */}
        <div className="flex gap-1 mb-6 border-b border-gray-200 dark:border-gray-800 overflow-x-auto">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-bold border-b-2 -mb-px whitespace-nowrap transition-colors ${
                tab === key
                  ? 'border-accent-500 text-accent-500'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {loading && <PageLoader sectionName="SLA" />}

        {/* ============ PANEL ============ */}
        {tab === 'panel' && !loading && (
          <>
            {/* Filtros */}
            <Card className="p-4 mb-6">
              <div className="flex flex-wrap gap-3 items-end">
                <div>
                  <label className={LIST_HEADER}>Desde</label>
                  <input type="date" className="mt-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    value={filters.from || ''} onChange={e => setFilters(f => ({ ...f, from: e.target.value || undefined }))} />
                </div>
                <div>
                  <label className={LIST_HEADER}>Hasta</label>
                  <input type="date" className="mt-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    value={filters.to || ''} onChange={e => setFilters(f => ({ ...f, to: e.target.value || undefined }))} />
                </div>
                <div>
                  <label className={LIST_HEADER}>Canal</label>
                  <select className="mt-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    value={filters.channel || ''} onChange={e => setFilters(f => ({ ...f, channel: e.target.value || undefined }))}>
                    <option value="">Todos</option>
                    {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className={LIST_HEADER}>Prioridad</label>
                  <select className="mt-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    value={filters.priority || ''} onChange={e => setFilters(f => ({ ...f, priority: e.target.value || undefined }))}>
                    <option value="">Todas</option>
                    {CONV_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className={LIST_HEADER}>Estado SLA</label>
                  <select className="mt-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    value={filters.status || ''} onChange={e => setFilters(f => ({ ...f, status: e.target.value || undefined }))}>
                    <option value="">Todos</option>
                    {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <button onClick={() => setFilters({})} className="px-3 py-2 text-xs font-bold uppercase tracking-widest text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">
                  Limpiar
                </button>
              </div>
            </Card>

            {/* KPIs */}
            {summaryQuery.isError ? (
              <ErrorState message="No se pudo cargar el resumen SLA" onRetry={() => summaryQuery.refetch()} />
            ) : !summary || summary.cyclesMeasured === 0 && summary.totalTracked === 0 ? (
              <EmptyState
                icon={Timer}
                title="Sin datos SLA todavía"
                description="Configura políticas SLA y espera a que el motor evalúe conversaciones. Las métricas aparecerán aquí."
              />
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
                  {[
                    { label: 'En seguimiento', value: summary.totalTracked, icon: ListTodo, color: 'text-sky-500' },
                    { label: 'Activas', value: summary.active, icon: CheckCircle2, color: 'text-emerald-500' },
                    { label: 'Advertencia', value: summary.warning, icon: AlertTriangle, color: 'text-amber-500' },
                    { label: 'Incumplidas', value: summary.breached, icon: AlertTriangle, color: 'text-red-500' },
                    { label: 'Pausadas', value: summary.paused, icon: PauseCircle, color: 'text-slate-400' },
                    { label: 'Completadas', value: summary.completed, icon: CheckCircle2, color: 'text-emerald-600' },
                  ].map(k => (
                    <Card key={k.label} className="p-4">
                      <div className="flex items-center gap-2 mb-1">
                        <k.icon className={`w-4 h-4 ${k.color}`} />
                        <span className={LIST_SECONDARY}>{k.label}</span>
                      </div>
                      <p className="text-2xl font-black text-slate-900 dark:text-white">{k.value}</p>
                    </Card>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
                  <Card className="p-5">
                    <h3 className={`${LIST_HEADER} mb-3`}>Cumplimiento</h3>
                    <p className="text-3xl font-black text-slate-900 dark:text-white mb-1">
                      {summary.compliancePct != null ? `${summary.compliancePct}%` : '—'}
                    </p>
                    <p className={LIST_SECONDARY}>de {summary.cyclesMeasured} ciclos medidos</p>
                  </Card>
                  <Card className="p-5">
                    <h3 className={`${LIST_HEADER} mb-3`}>Tiempo medio 1ª respuesta</h3>
                    <p className="text-3xl font-black text-slate-900 dark:text-white">{fmtSecs(summary.avgFirstResponseSeconds)}</p>
                  </Card>
                  <Card className="p-5">
                    <h3 className={`${LIST_HEADER} mb-3`}>Tiempo medio resolución</h3>
                    <p className="text-3xl font-black text-slate-900 dark:text-white">{fmtSecs(summary.avgResolutionSeconds)}</p>
                  </Card>
                </div>

                {/* Cumplimiento por día */}
                <Card className="p-5 mb-6">
                  <h3 className={`${LIST_HEADER} mb-4`}>Cumplimiento por día (30d)</h3>
                  {compliance.every(c => c.total === 0) ? (
                    <p className={LIST_SECONDARY}>Sin ciclos en el período.</p>
                  ) : (
                    <div className="flex items-end gap-1 h-32">
                      {compliance.map(c => (
                        <div key={c.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                          <div
                            className={`w-full rounded-t ${c.compliancePct == null ? 'bg-slate-200 dark:bg-slate-700' : c.compliancePct >= 90 ? 'bg-emerald-500' : c.compliancePct >= 70 ? 'bg-amber-500' : 'bg-red-500'}`}
                            style={{ height: `${Math.max(4, ((c.total || 0) / maxComplianceTotal) * 100)}%` }}
                            title={`${c.date}: ${c.total} ciclos, ${c.compliancePct ?? '—'}% cumplimiento`}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {/* Desglose */}
                <Card className="p-5 mb-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className={`${LIST_HEADER}`}>Rendimiento por {breakdownBy === 'agent' ? 'agente' : breakdownBy === 'department' ? 'departamento' : breakdownBy === 'channel' ? 'canal' : 'prioridad'}</h3>
                    <select value={breakdownBy} onChange={e => setBreakdownBy(e.target.value as any)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold">
                      <option value="agent">Agente</option>
                      <option value="department">Departamento</option>
                      <option value="channel">Canal</option>
                      <option value="priority">Prioridad</option>
                    </select>
                  </div>
                  {breakdown.length === 0 ? (
                    <p className={LIST_SECONDARY}>Sin datos para el desglose.</p>
                  ) : (
                    <div className="space-y-2">
                      {breakdown.slice(0, 10).map(b => (
                        <div key={b.key} className="flex items-center gap-3">
                          <span className={`${LIST_SECONDARY} w-36 truncate`} title={b.key}>{b.key === 'unassigned' ? 'Sin asignar' : b.key === 'none' ? 'Sin depto.' : b.key}</span>
                          <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div className="h-full bg-accent-500 rounded-full" style={{ width: `${(b.total / maxBreakdown) * 100}%` }} />
                          </div>
                          <span className={`${LIST_CELL} w-16 text-right`}>{b.total} ciclos</span>
                          <span className={`${LIST_SECONDARY} w-20 text-right`}>
                            {b.compliancePct != null ? `${b.compliancePct}%` : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {/* Atención prioritaria */}
                <Card className="p-5">
                  <h3 className={`${LIST_HEADER} mb-4`}>Conversaciones que requieren atención</h3>
                  {attentionQuery.isLoading ? (
                    <p className={LIST_SECONDARY}>Cargando…</p>
                  ) : attention.length === 0 ? (
                    <p className={LIST_SECONDARY}>No hay conversaciones con SLA pendiente de atención.</p>
                  ) : (
                    <DataTable data={attention} columns={attentionColumns} />
                  )}
                </Card>
              </>
            )}
          </>
        )}

        {/* ============ POLÍTICAS ============ */}
        {tab === 'policies' && !loading && (
          <>
            {canManage && (
              <div className="flex justify-end mb-4">
                <button
                  onClick={() => openPolicyModal()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 transition-all"
                >
                  <Plus className="w-3.5 h-3.5" /> Nueva política
                </button>
              </div>
            )}
            {policiesQuery.isError ? (
              <ErrorState message="No se pudieron cargar las políticas" onRetry={() => policiesQuery.refetch()} />
            ) : policies.length === 0 ? (
              <EmptyState
                icon={Timer}
                title="Sin políticas SLA"
                description={canManage ? 'Crea la primera política para empezar a medir tiempos de atención.' : 'No hay políticas configuradas.'}
              />
            ) : (
              <DataTable data={policies} columns={policyColumns} />
            )}
          </>
        )}

        {/* ============ HORARIOS ============ */}
        {tab === 'hours' && !policiesQuery.isLoading && (
          <div className="space-y-6">
            {/* Timezone */}
            <Card className="p-5">
              <div className="flex flex-wrap items-end gap-4">
                <div className="flex-1 min-w-[240px]">
                  <h3 className={`${LIST_HEADER} mb-1 flex items-center gap-2`}><Globe className="w-4 h-4" /> Zona horaria de la organización</h3>
                  <p className={LIST_SECONDARY}>
                    Actual: <Badge variant="info" size="sm">{scheduleQuery.data?.timezone || 'UTC'}</Badge>
                    {' '}— el cálculo de tiempo hábil usa esta zona (formato IANA, p. ej. America/Lima).
                  </p>
                </div>
                {canManage && (
                  <div className="flex gap-2">
                    <input
                      value={tzInput}
                      onChange={e => setTzInput(e.target.value)}
                      placeholder="America/Lima"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm w-44"
                    />
                    <button
                      onClick={() => tzInput && tzMutation.mutate(tzInput)}
                      disabled={!tzInput || tzMutation.isLoading}
                      className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 disabled:opacity-50"
                    >
                      Guardar
                    </button>
                  </div>
                )}
              </div>
            </Card>

            {/* Intervalos */}
            <Card className="p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className={`${LIST_HEADER}`}>Intervalos laborales</h3>
                  <p className={LIST_SECONDARY}>
                    Varios intervalos por día (ISO: 1=Lun…7=Dom). Si el fin es menor que el inicio, el turno cruza medianoche. Sin intervalos = 24/7.
                  </p>
                </div>
                {canManage && (
                  <button
                    onClick={() => setIntervalForm({ day_of_week: 1, start_time: '09:00', end_time: '18:00', label: '' })}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600"
                  >
                    <Plus className="w-3.5 h-3.5" /> Intervalo
                  </button>
                )}
              </div>
              {intervalsQuery.isLoading ? (
                <p className={LIST_SECONDARY}>Cargando…</p>
              ) : intervals.length === 0 ? (
                <p className={LIST_SECONDARY}>Sin intervalos configurados — el horario se considera 24/7 o se usa la tabla legacy de horarios.</p>
              ) : (
                <DataTable data={intervals} columns={intervalColumns} />
              )}
            </Card>

            {/* Excepciones */}
            <Card className="p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className={`${LIST_HEADER}`}>Feriados y días especiales</h3>
                  <p className={LIST_SECONDARY}>Días cerrados o con horario especial que reemplaza al habitual.</p>
                </div>
                {canManage && (
                  <button
                    onClick={() => setExceptionForm({ exception_date: '', is_closed: true, open_time: '', close_time: '', label: '' })}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600"
                  >
                    <Plus className="w-3.5 h-3.5" /> Excepción
                  </button>
                )}
              </div>
              {exceptionsQuery.isLoading ? (
                <p className={LIST_SECONDARY}>Cargando…</p>
              ) : exceptions.length === 0 ? (
                <p className={LIST_SECONDARY}>Sin excepciones configuradas.</p>
              ) : (
                <DataTable data={exceptions} columns={exceptionColumns} />
              )}
            </Card>
          </div>
        )}

        {/* ============ MODAL POLÍTICA ============ */}
        <Modal
          open={!!policyModal}
          onClose={() => setPolicyModal(null)}
          title={policyModal?.id ? 'Editar política SLA' : 'Nueva política SLA'}
          size="lg"
        >
          {policyModal && (
            <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              <div>
                <label className={LIST_HEADER}>Nombre *</label>
                <input
                  value={policyModal.form.name}
                  onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, name: e.target.value } })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  placeholder="Ej: SLA Urgente WhatsApp"
                />
              </div>
              <div>
                <label className={LIST_HEADER}>Descripción</label>
                <input
                  value={policyModal.form.description || ''}
                  onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, description: e.target.value } })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={LIST_HEADER}>Prioridad (menor = primero)</label>
                  <input type="number" value={policyModal.form.priority ?? 100}
                    onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, priority: Number(e.target.value) } })}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                </div>
                <div>
                  <label className={LIST_HEADER}>Canal (vacío = todos)</label>
                  <select value={policyModal.form.channel || ''}
                    onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, channel: e.target.value || null } })}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                    <option value="">Todos</option>
                    {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className={LIST_HEADER}>Prioridad de conversación</label>
                  <select value={policyModal.form.conversation_priority || ''}
                    onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, conversation_priority: e.target.value || null } })}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                    <option value="">Cualquiera</option>
                    {CONV_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className={LIST_HEADER}>Modo de tiempo</label>
                  <select value={policyModal.form.business_hours_mode}
                    onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, business_hours_mode: e.target.value as any } })}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                    <option value="business">Horario laboral</option>
                    <option value="calendar">Tiempo calendario</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {([
                  ['first_response_target_seconds', '1ª respuesta (seg)'],
                  ['next_response_target_seconds', 'Respuesta sig. (seg)'],
                  ['resolution_target_seconds', 'Resolución (seg)'],
                ] as const).map(([key, label]) => (
                  <div key={key}>
                    <label className={LIST_HEADER}>{label}</label>
                    <input type="number" min={0}
                      value={(policyModal.form as any)[key] ?? ''}
                      onChange={e => setPolicyModal({
                        ...policyModal,
                        form: { ...policyModal.form, [key]: e.target.value === '' ? null : Number(e.target.value) },
                      })}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-400">Ejemplos: 300 = 5 min · 3600 = 1 h · 28800 = 8 h · 86400 = 24 h.</p>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={LIST_HEADER}>Advertencia al (%)</label>
                  <input type="number" min={1} max={100} value={policyModal.form.warning_threshold_percent ?? 80}
                    onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, warning_threshold_percent: Number(e.target.value) } })}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                </div>
                <div className="flex items-end gap-4 pb-1">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={!!policyModal.form.is_default}
                      onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, is_default: e.target.checked } })} />
                    Política por defecto
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={policyModal.form.is_active !== false}
                      onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, is_active: e.target.checked } })} />
                    Activa
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={!!policyModal.form.pause_outside_business_hours}
                    onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, pause_outside_business_hours: e.target.checked } })} />
                  Pausar SLA fuera del horario laboral
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={!!policyModal.form.pause_waiting_customer}
                    onChange={e => setPolicyModal({ ...policyModal, form: { ...policyModal.form, pause_waiting_customer: e.target.checked } })} />
                  Pausar cuando el agente espera respuesta del cliente
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setPolicyModal(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">Cancelar</button>
                <button
                  onClick={() => policyModal.form.name.trim() && saveMutation.mutate({ id: policyModal.id, data: policyModal.form })}
                  disabled={!policyModal.form.name.trim() || saveMutation.isLoading}
                  className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 disabled:opacity-50"
                >
                  {saveMutation.isLoading ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
            </div>
          )}
        </Modal>

        {/* Modal intervalo */}
        <Modal open={!!intervalForm} onClose={() => setIntervalForm(null)} title="Nuevo intervalo laboral">
          {intervalForm && (
            <div className="space-y-4">
              <div>
                <label className={LIST_HEADER}>Día</label>
                <select value={intervalForm.day_of_week} onChange={e => setIntervalForm({ ...intervalForm, day_of_week: Number(e.target.value) })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                  {DAY_NAMES.slice(1).map((name, i) => <option key={i + 1} value={i + 1}>{name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={LIST_HEADER}>Inicio</label>
                  <input type="time" value={intervalForm.start_time} onChange={e => setIntervalForm({ ...intervalForm, start_time: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                </div>
                <div>
                  <label className={LIST_HEADER}>Fin</label>
                  <input type="time" value={intervalForm.end_time} onChange={e => setIntervalForm({ ...intervalForm, end_time: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                </div>
              </div>
              <div>
                <label className={LIST_HEADER}>Etiqueta (opcional)</label>
                <input value={intervalForm.label} onChange={e => setIntervalForm({ ...intervalForm, label: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setIntervalForm(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500">Cancelar</button>
                <button
                  onClick={() => intervalMutation.mutate({ data: {
                    day_of_week: intervalForm.day_of_week,
                    start_time: intervalForm.start_time,
                    end_time: intervalForm.end_time,
                    label: intervalForm.label || undefined,
                  } })}
                  disabled={intervalMutation.isLoading}
                  className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 disabled:opacity-50"
                >
                  Guardar
                </button>
              </div>
            </div>
          )}
        </Modal>

        {/* Modal excepción */}
        <Modal open={!!exceptionForm} onClose={() => setExceptionForm(null)} title="Día especial / feriado">
          {exceptionForm && (
            <div className="space-y-4">
              <div>
                <label className={LIST_HEADER}>Fecha</label>
                <input type="date" value={exceptionForm.exception_date} onChange={e => setExceptionForm({ ...exceptionForm, exception_date: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={exceptionForm.is_closed}
                  onChange={e => setExceptionForm({ ...exceptionForm, is_closed: e.target.checked })} />
                Día cerrado (feriado)
              </label>
              {!exceptionForm.is_closed && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={LIST_HEADER}>Apertura especial</label>
                    <input type="time" value={exceptionForm.open_time} onChange={e => setExceptionForm({ ...exceptionForm, open_time: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                  </div>
                  <div>
                    <label className={LIST_HEADER}>Cierre especial</label>
                    <input type="time" value={exceptionForm.close_time} onChange={e => setExceptionForm({ ...exceptionForm, close_time: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                  </div>
                </div>
              )}
              <div>
                <label className={LIST_HEADER}>Etiqueta</label>
                <input value={exceptionForm.label} onChange={e => setExceptionForm({ ...exceptionForm, label: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" placeholder="Ej: Fiestas Patrias" />
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setExceptionForm(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500">Cancelar</button>
                <button
                  onClick={() => exceptionForm.exception_date && exceptionMutation.mutate({
                    exception_date: exceptionForm.exception_date,
                    is_closed: exceptionForm.is_closed,
                    open_time: exceptionForm.is_closed ? null : exceptionForm.open_time || null,
                    close_time: exceptionForm.is_closed ? null : exceptionForm.close_time || null,
                    label: exceptionForm.label || undefined,
                  })}
                  disabled={!exceptionForm.exception_date || exceptionMutation.isLoading}
                  className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 disabled:opacity-50"
                >
                  Guardar
                </button>
              </div>
            </div>
          )}
        </Modal>

        <ConfirmDialog
          open={!!deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
          title="Desactivar política SLA"
          message={`La política "${deleteTarget?.name}" se desactivará. Las conversaciones ya medidas conservan su historial.`}
          confirmText="Desactivar"
          variant="warning"
          isLoading={deleteMutation.isLoading}
        />
      </PageBody>
    </PageContainer>
  );
};
