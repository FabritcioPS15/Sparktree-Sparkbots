import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  GitBranch, Users, Hand, Shuffle, Scale, Power, UserCheck, Plus, Pencil,
  Copy, Trash2, ArrowUp, ArrowDown, Play, RefreshCcw, History,
  AlertTriangle, CheckCircle2,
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
  getAssignmentAgents,
  getAssignmentRules,
  createAssignmentRule,
  updateAssignmentRule,
  deleteAssignmentRule,
  duplicateAssignmentRule,
  reorderAssignmentRules,
  simulateAssignment,
  rebalanceAssignments,
  getAssignmentHistory,
  setAgentAvailability,
  setAgentOnlineStatus,
  setAgentStatus,
  getTeamUsers,
  getDepartments,
  AssignmentRule,
} from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';

const STRATEGIES = [
  { key: 'manual', title: 'Manual', description: 'Un agente o supervisor asigna cada conversación.' },
  { key: 'round_robin', title: 'Round Robin', description: 'Rotación equitativa con cursor persistente por regla.' },
  { key: 'load_balance', title: 'Balanceo de carga', description: 'Menor carga relativa a la capacidad máxima.' },
  { key: 'least_active', title: 'Menos activo', description: 'Menor número de conversaciones activas.' },
  { key: 'priority_based', title: 'Por prioridad', description: 'Mayor rango del agente y luego menor carga.' },
];

const STRATEGY_LABELS: Record<string, string> = {
  round_robin: 'Round Robin',
  load_balance: 'Balanceo',
  least_active: 'Menos activo',
  manual: 'Manual',
  priority_based: 'Por prioridad',
  priority: 'Por prioridad',
  skill_based: 'Menos activo',
};

const CHANNELS = [
  { value: '', label: 'Todos los canales' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'whatsapp_cloud', label: 'WhatsApp Cloud' },
  { value: 'telegram', label: 'Telegram' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook_messenger', label: 'Facebook Messenger' },
  { value: 'tiktok', label: 'TikTok' },
];

const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const AVAILABILITY_STATES = [
  { value: 'online', label: 'En línea' },
  { value: 'busy', label: 'Ocupado' },
  { value: 'away', label: 'Ausente' },
  { value: 'offline', label: 'Desconectado' },
];

interface AgentRow {
  id: string;
  name: string;
  email: string;
  isOnline: boolean;
  isAvailable: boolean;
  availabilityStatus?: string;
  activeConversations: number;
  maxCapacity?: number | null;
  lastAssignedAt: string | null;
}

const fetchAssignmentData = async (): Promise<AgentRow[]> => {
  const [workloads, team] = await Promise.all([
    getAssignmentAgents().catch(() => []),
    getTeamUsers().catch(() => []),
  ]);

  const teamById = new Map<string, any>();
  (Array.isArray(team) ? team : []).forEach((m: any) => teamById.set(m.id, m));

  const rows: AgentRow[] = (Array.isArray(workloads) ? workloads : []).map((w: any) => {
    const userId = w.user_id || w.userId;
    const member = teamById.get(userId) || w.users || {};
    return {
      id: userId,
      name: member.name || member.full_name || w.users?.name || w.users?.email || 'Sin nombre',
      email: member.email || w.users?.email || '',
      isOnline: Boolean(w.is_online ?? w.isOnline),
      isAvailable: Boolean(w.is_available ?? w.isAvailable),
      availabilityStatus: w.availability_status || w.availabilityStatus || undefined,
      activeConversations: Number(w.active_conversations ?? w.activeConversations ?? 0),
      maxCapacity: w.max_capacity ?? w.maxCapacity ?? null,
      lastAssignedAt: w.last_assigned_at || w.lastAssignedAt || null,
    };
  });

  const knownIds = new Set(rows.map(r => r.id));
  (Array.isArray(team) ? team : []).forEach((m: any) => {
    if (!knownIds.has(m.id)) {
      rows.push({
        id: m.id,
        name: m.name || m.full_name || m.email || 'Sin nombre',
        email: m.email || '',
        isOnline: false,
        isAvailable: false,
        activeConversations: 0,
        lastAssignedAt: null,
      });
    }
  });

  return rows;
};

const formatLastAssigned = (value?: string | null) => {
  if (!value) return 'Nunca';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Nunca';
  return date.toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const availabilityLabel = (a: AgentRow) =>
  a.availabilityStatus
    ? (AVAILABILITY_STATES.find(s => s.value === a.availabilityStatus)?.label || a.availabilityStatus)
    : a.isOnline ? 'En línea' : 'Desconectado';

const TABS = [
  { key: 'rules', label: 'Reglas', icon: GitBranch },
  { key: 'agents', label: 'Agentes', icon: Users },
  { key: 'simulate', label: 'Simulador', icon: Play },
  { key: 'history', label: 'Historial', icon: History },
] as const;

type TabKey = typeof TABS[number]['key'];

export const AssignmentRules = () => {
  const { user, organizationId } = useAuth();
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const canAssign = can('conversations.assign');
  const canRead = can('conversations.read');

  const [tab, setTab] = useState<TabKey>('rules');
  const [toggling, setToggling] = useState(false);

  // ---------- queries ----------
  const agentsQuery = useQuery({
    queryKey: queryKeys.assignment.agents(organizationId),
    queryFn: fetchAssignmentData,
  });
  const agents = agentsQuery.data || [];

  const rulesQuery = useQuery({
    queryKey: queryKeys.assignment.rules(organizationId),
    queryFn: () => getAssignmentRules(true),
    enabled: canAssign,
  });
  const rules = (rulesQuery.data || []) as AssignmentRule[];

  const departmentsQuery = useQuery({
    queryKey: queryKeys.assignment.departments(organizationId),
    queryFn: getDepartments,
    enabled: canAssign,
  });
  const departments = departmentsQuery.data || [];

  const historyQuery = useQuery({
    queryKey: queryKeys.assignment.history(organizationId, { page: 1, limit: 30 }),
    queryFn: () => getAssignmentHistory({ page: 1, limit: 30 }),
    enabled: tab === 'history' && canRead,
  });

  const teamQuery = useQuery({
    queryKey: queryKeys.users.team(organizationId),
    queryFn: getTeamUsers,
    enabled: canAssign,
  });
  const team = (teamQuery.data || []) as any[];

  // ---------- rule form ----------
  const emptyForm = {
    name: '', description: '', rule_type: 'round_robin', priority: 0,
    channel: '', department_id: '', fallback_strategy: '',
    agent_ids: [] as string[], conditionPriorities: [] as string[],
  };
  const [formOpen, setFormOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AssignmentRule | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<AssignmentRule | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.assignment.rules(organizationId) });
    queryClient.invalidateQueries({ queryKey: queryKeys.assignment.agents(organizationId) });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const conditions: Record<string, any> = {};
      if (form.conditionPriorities.length === 1) conditions.priority = form.conditionPriorities[0];
      if (form.conditionPriorities.length > 1) conditions.priority = form.conditionPriorities;
      const payload: any = {
        name: form.name,
        description: form.description || null,
        rule_type: form.rule_type,
        priority: Number(form.priority) || 0,
        channel: form.channel || null,
        department_id: form.department_id || null,
        fallback_strategy: form.fallback_strategy || null,
        agent_ids: form.agent_ids.length ? form.agent_ids : null,
        conditions,
      };
      if (editingRule) return updateAssignmentRule(editingRule.id, payload);
      return createAssignmentRule(payload);
    },
    onSuccess: () => {
      addNotification({ type: 'success', title: 'Regla guardada', message: editingRule ? 'Regla actualizada.' : 'Regla creada.' });
      setFormOpen(false);
      setEditingRule(null);
      invalidate();
    },
    onError: (err: any) => {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo guardar la regla' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAssignmentRule(id),
    onSuccess: () => {
      addNotification({ type: 'success', title: 'Regla eliminada', message: 'La regla fue eliminada.' });
      setDeleteTarget(null);
      invalidate();
    },
    onError: (err: any) => {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo eliminar la regla' });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicateAssignmentRule(id),
    onSuccess: () => {
      addNotification({ type: 'success', title: 'Regla duplicada', message: 'Copia creada como inactiva.' });
      invalidate();
    },
    onError: (err: any) => {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo duplicar' });
    },
  });

  const moveRule = async (index: number, dir: -1 | 1) => {
    const ids = rules.map(r => r.id);
    const target = index + dir;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      await reorderAssignmentRules(ids);
      invalidate();
    } catch (err: any) {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo reordenar' });
    }
  };

  const toggleRule = async (rule: AssignmentRule) => {
    try {
      await updateAssignmentRule(rule.id, { is_active: !rule.is_active });
      invalidate();
    } catch (err: any) {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo actualizar la regla' });
    }
  };

  const openCreate = () => {
    setEditingRule(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (rule: AssignmentRule) => {
    setEditingRule(rule);
    const condPrio = rule.conditions?.priority;
    setForm({
      name: rule.name,
      description: rule.description || '',
      rule_type: rule.rule_type,
      priority: rule.priority ?? 0,
      channel: rule.channel || '',
      department_id: rule.department_id || '',
      fallback_strategy: rule.fallback_strategy || '',
      agent_ids: rule.agent_ids || [],
      conditionPriorities: condPrio ? (Array.isArray(condPrio) ? condPrio : [condPrio]) : [],
    });
    setFormOpen(true);
  };

  // ---------- availability ----------
  const myRow = agents.find(a => a.id === user?.id);

  const availabilityMutation = useMutation({
    mutationFn: async ({ online, available, status }: { online: boolean; available: boolean; status?: string }) => {
      if (status) {
        await setAgentStatus(status as any);
      } else if (online) {
        await setAgentOnlineStatus(true);
        await setAgentAvailability(available);
      } else {
        await setAgentAvailability(available);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assignment.agents(organizationId) });
    },
  });

  const toggleMyAvailability = async () => {
    if (!myRow || toggling) return;
    setToggling(true);
    try {
      const status = myRow.availabilityStatus || (myRow.isOnline ? (myRow.isAvailable ? 'online' : 'busy') : 'offline');
      const next = status === 'online' ? 'busy' : 'online';
      await availabilityMutation.mutateAsync({ online: true, available: true, status: next });
    } catch (err: any) {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo actualizar tu disponibilidad' });
    } finally {
      setToggling(false);
    }
  };

  // ---------- simulator ----------
  const [simForm, setSimForm] = useState({ channel: '', department: '', priority: 'normal' });
  const [simResult, setSimResult] = useState<any>(null);
  const simulateMutation = useMutation({
    mutationFn: () => simulateAssignment({
      channel: simForm.channel || undefined,
      department: simForm.department || undefined,
      priority: simForm.priority || undefined,
    }),
    onSuccess: (data) => setSimResult(data),
    onError: (err: any) => {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo simular' });
    },
  });

  const rebalanceMutation = useMutation({
    mutationFn: () => rebalanceAssignments(),
    onSuccess: (data) => {
      addNotification({ type: 'success', title: 'Rebalanceo completado', message: `${data?.reassigned ?? 0} conversaciones reasignadas.` });
      invalidate();
    },
    onError: (err: any) => {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo rebalancear' });
    },
  });

  // ---------- tables ----------
  const agentName = useMemo(() => {
    const map = new Map<string, string>();
    agents.forEach(a => map.set(a.id, a.name));
    team.forEach((m: any) => map.set(m.id, m.name || m.full_name || m.email));
    return (id?: string | null) => (id ? map.get(id) || id.slice(0, 8) : '—');
  }, [agents, team]);

  const ruleColumns = [
    {
      key: 'order',
      header: '',
      render: (_: any, r: AssignmentRule) => {
        const idx = rules.findIndex(x => x.id === r.id);
        return (
          <div className="flex items-center gap-1">
            <button onClick={() => moveRule(idx, -1)} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800" title="Subir prioridad"><ArrowUp className="w-3.5 h-3.5" /></button>
            <button onClick={() => moveRule(idx, 1)} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800" title="Bajar prioridad"><ArrowDown className="w-3.5 h-3.5" /></button>
          </div>
        );
      },
    },
    {
      key: 'name',
      header: 'Regla',
      render: (_: any, r: AssignmentRule) => (
        <div>
          <p className={LIST_PRIMARY}>{r.name}</p>
          {r.description && <p className={LIST_SECONDARY}>{r.description}</p>}
        </div>
      ),
    },
    {
      key: 'rule_type',
      header: 'Estrategia',
      render: (v: string) => <Badge variant="info" size="sm">{STRATEGY_LABELS[v] || v}</Badge>,
    },
    { key: 'priority', header: 'Prioridad', render: (v: number) => <span className={LIST_CELL}>{v}</span> },
    {
      key: 'scope',
      header: 'Alcance',
      render: (_: any, r: AssignmentRule) => {
        const dept = departments.find((d: any) => d.id === r.department_id);
        const parts = [
          r.channel ? CHANNELS.find(c => c.value === r.channel)?.label || r.channel : null,
          dept?.name || null,
          r.agent_ids?.length ? `${r.agent_ids.length} agentes` : null,
          r.fallback_strategy ? `fallback: ${STRATEGY_LABELS[r.fallback_strategy] || r.fallback_strategy}` : null,
        ].filter(Boolean);
        return <span className={LIST_SECONDARY}>{parts.length ? parts.join(' · ') : 'Toda la organización'}</span>;
      },
    },
    {
      key: 'is_active',
      header: 'Estado',
      render: (v: boolean, r: AssignmentRule) => canAssign ? (
        <button onClick={() => toggleRule(r)} className="cursor-pointer">
          <StatusBadge status={v ? 'active' : 'inactive'} />
        </button>
      ) : <StatusBadge status={v ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: '',
      render: (_: any, r: AssignmentRule) => canAssign && (
        <div className="flex items-center gap-1 justify-end">
          <button onClick={() => openEdit(r)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800" title="Editar"><Pencil className="w-4 h-4" /></button>
          <button onClick={() => duplicateMutation.mutate(r.id)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800" title="Duplicar"><Copy className="w-4 h-4" /></button>
          <button onClick={() => setDeleteTarget(r)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500" title="Eliminar"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
    },
  ];

  const agentColumns = [
    {
      key: 'name',
      header: 'Agente',
      render: (_: any, a: AgentRow) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent-500/10 flex items-center justify-center text-accent-500 font-black text-xs shrink-0">
            {a.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-bold text-slate-900 dark:text-white truncate">
              {a.name}
              {a.id === user?.id && <span className="ml-2 text-[9px] font-black uppercase text-accent-500">(Tú)</span>}
            </p>
            <p className={LIST_SECONDARY}>{a.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'presence',
      header: 'Presencia',
      render: (_: any, a: AgentRow) => (
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${a.isOnline ? 'bg-emerald-500' : 'bg-slate-400'}`} />
          <span className="text-sm text-slate-600 dark:text-slate-300">{availabilityLabel(a)}</span>
        </div>
      ),
    },
    {
      key: 'activeConversations',
      header: 'Carga',
      render: (_: any, a: AgentRow) => (
        <span className={LIST_CELL}>
          {a.activeConversations}{a.maxCapacity ? ` / ${a.maxCapacity}` : ''}
        </span>
      ),
    },
    { key: 'lastAssignedAt', header: 'Última asignación', render: (v: string | null) => formatLastAssigned(v) },
  ];

  const historyRows = (historyQuery.data?.transfers || []) as any[];
  const historyColumns = [
    {
      key: 'conversation_id',
      header: 'Conversación',
      render: (v: string) => <span className={LIST_SECONDARY}>{v?.slice(0, 8)}…</span>,
    },
    {
      key: 'from_user_id',
      header: 'De',
      render: (v: string | null) => <span className={LIST_CELL}>{agentName(v)}</span>,
    },
    {
      key: 'to_user_id',
      header: 'A',
      render: (v: string | null) => <span className={LIST_CELL}>{v ? agentName(v) : 'Sin asignar'}</span>,
    },
    { key: 'reason', header: 'Motivo', render: (v: string | null) => <span className={LIST_SECONDARY}>{v || '—'}</span> },
    {
      key: 'trigger_type',
      header: 'Tipo',
      render: (v: string) => <Badge variant="info" size="sm">{v || 'manual'}</Badge>,
    },
    {
      key: 'transferred_at',
      header: 'Fecha',
      render: (v: string) => <span className={LIST_SECONDARY}>{formatLastAssigned(v)}</span>,
    },
  ];

  const loading = agentsQuery.isLoading || (canAssign && rulesQuery.isLoading);
  const loadError = agentsQuery.isError
    ? ((agentsQuery.error as any)?.response?.data?.error || 'No se pudo cargar la información de asignación')
    : null;

  if (loading) return <PageLoader sectionName="Asignación" />;

  const simAgent = simResult?.selectedAgentId ? agentName(simResult.selectedAgentId) : null;

  return (
    <PageContainer>
      <PageHeader
        title="Reglas de Asignación"
        description="Motor de distribución de conversaciones: reglas, agentes, simulación e historial"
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

        {/* ============ REGLAS ============ */}
        {tab === 'rules' && (
          <>
            {canAssign && (
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <p className={LIST_SECONDARY}>
                  Las reglas se evalúan de arriba hacia abajo: la primera que coincida asigna la conversación.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => rebalanceMutation.mutate()}
                    disabled={rebalanceMutation.isLoading}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-700 transition-all disabled:opacity-60"
                  >
                    <RefreshCcw className="w-3.5 h-3.5" />
                    {rebalanceMutation.isLoading ? 'Rebalanceando…' : 'Rebalancear'}
                  </button>
                  <button
                    onClick={openCreate}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Nueva regla
                  </button>
                </div>
              </div>
            )}

            <Card>
              {!canAssign ? (
                <EmptyState icon={GitBranch} title="Sin permisos" description="Necesitas el permiso conversations.assign para gestionar reglas." />
              ) : rulesQuery.isError ? (
                <ErrorState message="No se pudieron cargar las reglas" onRetry={() => rulesQuery.refetch()} />
              ) : rules.length === 0 ? (
                <EmptyState icon={GitBranch} title="Sin reglas" description="Crea tu primera regla de asignación para distribuir conversaciones automáticamente." />
              ) : (
                <DataTable data={rules} columns={ruleColumns} />
              )}
            </Card>
          </>
        )}

        {/* ============ AGENTES ============ */}
        {tab === 'agents' && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              {STRATEGIES.map((s) => {
                const Icon = s.key === 'manual' ? Hand : s.key === 'round_robin' ? Shuffle : s.key === 'load_balance' ? Scale : s.key === 'priority_based' ? UserCheck : GitBranch;
                return (
                  <Card key={s.key} className="p-5">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="p-2.5 bg-accent-500/10 rounded-xl text-accent-500">
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{s.title}</h3>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{s.description}</p>
                  </Card>
                );
              })}
            </div>

            {myRow && canRead && (
              <Card className="mb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-accent-500/10 rounded-xl text-accent-500">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Tu disponibilidad</p>
                      <p className={LIST_SECONDARY}>
                        {availabilityLabel(myRow) === 'Desconectado'
                          ? 'Estás desconectado: no recibirás asignaciones automáticas.'
                          : availabilityLabel(myRow) === 'Ocupado'
                            ? 'Estás ocupado: no recibirás nuevas asignaciones automáticas.'
                            : 'Estás disponible para recibir nuevas conversaciones.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={myRow.availabilityStatus || (myRow.isOnline ? (myRow.isAvailable ? 'online' : 'busy') : 'offline')}
                      onChange={async (e) => {
                        try {
                          await setAgentStatus(e.target.value as any);
                          queryClient.invalidateQueries({ queryKey: queryKeys.assignment.agents(organizationId) });
                        } catch (err: any) {
                          addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo actualizar' });
                        }
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                    >
                      {AVAILABILITY_STATES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                    <button
                      onClick={toggleMyAvailability}
                      disabled={toggling}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 transition-all disabled:opacity-60"
                    >
                      <Power className="w-3.5 h-3.5" />
                      {toggling ? 'Actualizando...' : 'Alternar'}
                    </button>
                  </div>
                </div>
              </Card>
            )}

            <Card>
              {loadError ? (
                <ErrorState message={loadError} onRetry={() => agentsQuery.refetch()} />
              ) : agents.length === 0 ? (
                <EmptyState icon={Users} title="Sin agentes" description="No hay miembros en el equipo de esta organización." />
              ) : (
                <DataTable data={agents} columns={agentColumns} />
              )}
            </Card>
          </>
        )}

        {/* ============ SIMULADOR ============ */}
        {tab === 'simulate' && canAssign && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                <Play className="w-4 h-4 text-accent-500" /> Simular asignación
              </h3>
              <div className="space-y-4">
                <div>
                  <label className={LIST_HEADER}>Canal</label>
                  <select
                    value={simForm.channel}
                    onChange={e => setSimForm(f => ({ ...f, channel: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                  >
                    {CHANNELS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className={LIST_HEADER}>Departamento (texto)</label>
                  <input
                    value={simForm.department}
                    onChange={e => setSimForm(f => ({ ...f, department: e.target.value }))}
                    placeholder="Ej: Ventas"
                    className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                  />
                </div>
                <div>
                  <label className={LIST_HEADER}>Prioridad de conversación</label>
                  <select
                    value={simForm.priority}
                    onChange={e => setSimForm(f => ({ ...f, priority: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                  >
                    {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <button
                  onClick={() => simulateMutation.mutate()}
                  disabled={simulateMutation.isLoading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 transition-all disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5" />
                  {simulateMutation.isLoading ? 'Simulando…' : 'Simular'}
                </button>
                <p className="text-[11px] text-slate-400 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  La simulación es de solo lectura: no crea conversaciones ni modifica cursores.
                </p>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Resultado</h3>
              {!simResult ? (
                <p className="text-sm text-slate-500">Ejecuta una simulación para ver qué regla coincidiría y qué agente recibiría la conversación.</p>
              ) : (
                <div className="space-y-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className={LIST_SECONDARY}>Regla coincidente</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {simResult.matchedRule ? `${simResult.matchedRule.name} (${STRATEGY_LABELS[simResult.matchedRule.strategy] || simResult.matchedRule.strategy})` : 'Ninguna'}
                    </span>
                  </div>
                  {simResult.fallbackUsed && (
                    <div className="flex items-center justify-between">
                      <span className={LIST_SECONDARY}>Fallback aplicado</span>
                      <span className="font-bold text-amber-500">{STRATEGY_LABELS[simResult.fallbackUsed] || simResult.fallbackUsed}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className={LIST_SECONDARY}>Agente seleccionado</span>
                    <span className="font-bold text-emerald-500 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> {simAgent || 'Ninguno'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={LIST_SECONDARY}>Agentes elegibles</span>
                    <span className={LIST_CELL}>{simResult.eligibleAgents?.length ?? 0}</span>
                  </div>
                  {(simResult.discardedAgents || []).length > 0 && (
                    <div>
                      <p className={`${LIST_HEADER} mb-2`}>Descartados</p>
                      <div className="space-y-1">
                        {simResult.discardedAgents.slice(0, 8).map((d: any) => (
                          <div key={d.userId} className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-300">{agentName(d.userId)}</span>
                            <span className="text-slate-400">{d.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {(simResult.ruleEvaluations || []).length > 0 && (
                    <div>
                      <p className={`${LIST_HEADER} mb-2`}>Evaluación de reglas</p>
                      <div className="space-y-1">
                        {simResult.ruleEvaluations.map((e: any) => (
                          <div key={e.rule.id} className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-300">{e.rule.name}</span>
                            <span className={e.matches ? 'text-emerald-500 font-bold' : 'text-slate-400'}>
                              {e.matches ? 'Coincide' : `No coincide (${e.eligibleCount} elegibles)`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* ============ HISTORIAL ============ */}
        {tab === 'history' && canRead && (
          <Card>
            {historyQuery.isError ? (
              <ErrorState message="No se pudo cargar el historial" onRetry={() => historyQuery.refetch()} />
            ) : historyRows.length === 0 ? (
              <EmptyState icon={History} title="Sin movimientos" description="Aún no hay transferencias ni reasignaciones registradas." />
            ) : (
              <DataTable data={historyRows} columns={historyColumns} />
            )}
          </Card>
        )}
      </PageBody>

      {/* ============ FORM REGLA ============ */}
      <Modal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingRule(null); }}
        title={editingRule ? 'Editar regla' : 'Nueva regla de asignación'}
        subtitle="Configura estrategia, alcance y fallback"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <button onClick={() => { setFormOpen(false); setEditingRule(null); }} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-gray-100 dark:hover:bg-gray-800">Cancelar</button>
            <button
              onClick={() => saveMutation.mutate()}
              disabled={!form.name.trim() || saveMutation.isLoading}
              className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 disabled:opacity-50"
            >
              {saveMutation.isLoading ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={LIST_HEADER}>Nombre *</label>
            <input
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
              placeholder="Ej: WhatsApp → Ventas round robin"
            />
          </div>
          <div>
            <label className={LIST_HEADER}>Descripción</label>
            <input
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={LIST_HEADER}>Estrategia</label>
              <select
                value={form.rule_type}
                onChange={e => setForm(f => ({ ...f, rule_type: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
              >
                {STRATEGIES.map(s => <option key={s.key} value={s.key}>{s.title}</option>)}
              </select>
            </div>
            <div>
              <label className={LIST_HEADER}>Prioridad (mayor = primero)</label>
              <input
                type="number" min={0} max={1000}
                value={form.priority}
                onChange={e => setForm(f => ({ ...f, priority: Number(e.target.value) }))}
                className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={LIST_HEADER}>Canal</label>
              <select
                value={form.channel}
                onChange={e => setForm(f => ({ ...f, channel: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
              >
                {CHANNELS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className={LIST_HEADER}>Departamento</label>
              <select
                value={form.department_id}
                onChange={e => setForm(f => ({ ...f, department_id: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
              >
                <option value="">Todos</option>
                {departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={LIST_HEADER}>Prioridades de conversación (condición)</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {PRIORITIES.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setForm(f => ({
                    ...f,
                    conditionPriorities: f.conditionPriorities.includes(p)
                      ? f.conditionPriorities.filter(x => x !== p)
                      : [...f.conditionPriorities, p],
                  }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    form.conditionPriorities.includes(p)
                      ? 'bg-accent-500 text-black border-accent-500'
                      : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={LIST_HEADER}>Agentes elegibles (vacío = todos los del alcance)</label>
            <div className="mt-1 max-h-40 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 p-2 space-y-1">
              {team.length === 0 && <p className={LIST_SECONDARY}>No se pudo cargar el equipo.</p>}
              {team.map((m: any) => (
                <label key={m.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.agent_ids.includes(m.id)}
                    onChange={e => setForm(f => ({
                      ...f,
                      agent_ids: e.target.checked ? [...f.agent_ids, m.id] : f.agent_ids.filter(id => id !== m.id),
                    }))}
                  />
                  <span className="text-sm text-slate-700 dark:text-slate-200">{m.name || m.full_name || m.email}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className={LIST_HEADER}>Estrategia de fallback</label>
            <select
              value={form.fallback_strategy}
              onChange={e => setForm(f => ({ ...f, fallback_strategy: e.target.value }))}
              className="mt-1 w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
            >
              <option value="">Ninguna (dejar sin asignar)</option>
              {['round_robin', 'load_balance', 'least_active'].map(s => (
                <option key={s} value={s}>{STRATEGY_LABELS[s]}</option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">Se usa sobre todos los agentes elegibles de la organización si la regla no encuentra candidato.</p>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title="Eliminar regla"
        message={`¿Eliminar la regla "${deleteTarget?.name}"? Las conversaciones ya asignadas no se ven afectadas.`}
        confirmText="Eliminar"
        variant="danger"
      />
    </PageContainer>
  );
};
