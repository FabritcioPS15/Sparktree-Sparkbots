import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus, Users, ListFilter, CheckCircle2, Clock, XCircle, UserCheck } from 'lucide-react';
import { SearchBar } from '../../../components/ui/SearchBar';
import { ViewToggle, ViewMode } from '../../../components/ui/ViewToggle';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { DataTable } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Dropdown } from '../../../components/ui/Dropdown';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { getTeamUsers, getAssignmentAgents } from '../../../services/api';
import { tenantKey } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';

interface AgentRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'available' | 'busy' | 'offline';
  activeConversations: number;
  isOnline: boolean;
  isAvailable: boolean;
  lastAssignedAt: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  empresa: 'Empresa',
  staff: 'Staff',
  agent: 'Agente',
  supervisor: 'Supervisor',
};

const STATUS_DOT: Record<string, string> = { available: 'bg-emerald-500', busy: 'bg-amber-500', offline: 'bg-slate-400' };

const formatLastAssigned = (value?: string | null) => {
  if (!value) return 'Nunca';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Nunca';
  return date.toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export const Agents = () => {
  const navigate = useNavigate();
  const { organizationId } = useAuth();
  const { can, isSuperAdmin } = usePermissions();
  const canManageTeam = can('team.manage');
  const agentsQuery = useQuery({
    queryKey: tenantKey(organizationId, 'agents', 'overview'),
    queryFn: async () => {
      const [team, workloads] = await Promise.all([
        getTeamUsers().catch(() => []),
        getAssignmentAgents().catch(() => []),
      ]);

      const workloadByUser = new Map<string, any>();
      (Array.isArray(workloads) ? workloads : []).forEach((w: any) => {
        const userId = w.user_id || w.userId;
        if (userId) workloadByUser.set(userId, w);
      });

      return (Array.isArray(team) ? team : []).map((member: any): AgentRow => {
        const workload = workloadByUser.get(member.id) || {};
        const isOnline = Boolean(workload.is_online ?? workload.isOnline);
        const isAvailable = Boolean(workload.is_available ?? workload.isAvailable);
        const status: AgentRow['status'] = !isOnline ? 'offline' : isAvailable ? 'available' : 'busy';
        return {
          id: member.id,
          name: member.name || member.full_name || member.email || 'Sin nombre',
          email: member.email || '',
          role: member.role || 'agent',
          status,
          activeConversations: Number(workload.active_conversations ?? workload.activeConversations ?? 0),
          isOnline,
          isAvailable,
          lastAssignedAt: workload.last_assigned_at || workload.lastAssignedAt || null,
        };
      });
    },
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
  });
  const agents = agentsQuery.data || [];
  const loading = agentsQuery.isLoading;
  const loadError = agentsQuery.isError
    ? (agentsQuery.error as any)?.response?.data?.error || 'No se pudo cargar el equipo de agentes'
    : null;
  const fetchAgents = () => agentsQuery.refetch();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);

  const columns = [
    {
      key: 'name',
      header: 'Nombre',
      render: (_: any, agent: AgentRow) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent-500/10 flex items-center justify-center text-accent-500 font-black text-xs shrink-0">
            {agent.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-bold text-slate-900 dark:text-white truncate">{agent.name}</p>
            <p className={LIST_SECONDARY}>{agent.email}</p>
          </div>
        </div>
      ),
    },
    { key: 'role', header: 'Rol', render: (v: string) => ROLE_LABELS[v] || v },
    { key: 'status', header: 'Estado', render: (v: string) => <StatusBadge status={v} /> },
    { key: 'activeConversations', header: 'Conversaciones activas' },
    { key: 'lastAssignedAt', header: 'Última asignación', render: (v: string | null) => formatLastAssigned(v) },
  ];

  const filtered = agents.filter(a =>
    (a.name.toLowerCase().includes(searchTerm.toLowerCase()) || a.email.toLowerCase().includes(searchTerm.toLowerCase())) &&
    (filterStatus === 'all' || a.status === filterStatus)
  );

  if (loading) return <PageLoader sectionName="Agentes" />;

  return (
    <PageContainer>
      <PageHeader
        title="Agentes"
        description="Estado, carga de trabajo y métricas por agente"
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={agents.length} />
            {canManageTeam && (
              <HeaderButton onClick={() => navigate(isSuperAdmin ? '/admin/staff' : '/settings?tab=users')} icon={<Plus className="w-4 h-4" />}>
                Gestionar equipo
              </HeaderButton>
            )}
          </div>
        }
      />
      <PageBody>
        <div className="bg-white dark:bg-slate-900/95 rounded-xl border border-slate-100 dark:border-slate-600/60 shadow-sm overflow-hidden p-6">
          <div className="flex items-center gap-3 mb-4">
            <SearchBar value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} placeholder="Buscar agentes..." className="flex-1" />
            <Dropdown
              value={filterStatus}
              onChange={(v) => { setFilterStatus(v); setCurrentPage(1); }}
              options={[
                { value: 'all', label: 'Todos los estados', icon: ListFilter },
                { value: 'available', label: 'Disponible', icon: CheckCircle2 },
                { value: 'busy', label: 'Ocupado', icon: Clock },
                { value: 'offline', label: 'Desconectado', icon: XCircle },
              ]}
            />
            <ViewToggle value={viewMode} onChange={setViewMode} />
          </div>

          {loadError ? (
            <ErrorState message={loadError} onRetry={fetchAgents} />
          ) : viewMode === 'grid' ? (
            filtered.length === 0 ? (
              <EmptyState icon={Users} title="Sin agentes" description="No hay miembros en el equipo de esta organización." />
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((agent) => (
                <div key={agent.id} className="group bg-white dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/60 hover:border-accent-500/40 hover:shadow-lg hover:shadow-accent-500/5 transition-all">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-accent-500/10 rounded-xl flex items-center justify-center text-accent-500 font-black text-sm">
                        {agent.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="font-black text-slate-900 dark:text-white text-sm">{agent.name}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{agent.email}</p>
                      </div>
                    </div>
                    <div className={`w-2.5 h-2.5 rounded-full mt-1 ${STATUS_DOT[agent.status]}`} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center mb-4">
                    {[['Rol', ROLE_LABELS[agent.role] || agent.role], ['Activas', String(agent.activeConversations)], ['Estado', agent.status === 'available' ? 'Disponible' : agent.status === 'busy' ? 'Ocupado' : 'Offline']].map(([label, val]) => (
                      <div key={label} className="bg-white dark:bg-slate-900/40 rounded-xl py-2">
                        <p className="text-xs font-black text-slate-900 dark:text-white truncate px-1">{val}</p>
                        <p className="text-[9px] text-slate-400 uppercase tracking-wider">{label}</p>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={LIST_SECONDARY}>Última asignación: {formatLastAssigned(agent.lastAssignedAt)}</span>
                    <button
                      onClick={() => navigate('/conversations')}
                      className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-accent-500 hover:text-accent-600 transition-colors"
                    >
                      <UserCheck className="w-3.5 h-3.5" /> Ver inbox
                    </button>
                  </div>
                </div>
              ))}
            </div>
            )
          ) : (
            <DataTable data={filtered} columns={columns}
              pagination={{ currentPage, totalPages: Math.ceil(filtered.length / 10) || 1, onPageChange: setCurrentPage }}
            />
          )}
        </div>
      </PageBody>
    </PageContainer>
  );
};
