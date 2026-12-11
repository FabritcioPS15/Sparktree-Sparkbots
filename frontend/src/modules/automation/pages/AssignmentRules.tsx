import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { GitBranch, Users, Hand, Shuffle, Scale, Power, UserCheck } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { Card } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import {
  getAssignmentAgents,
  getTeamUsers,
  setAgentAvailability,
  setAgentOnlineStatus,
} from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';

const STRATEGIES = [
  {
    key: 'manual',
    title: 'Asignación manual',
    description: 'Un agente o supervisor asigna cada conversación desde la bandeja de entrada.',
    icon: Hand,
  },
  {
    key: 'round_robin',
    title: 'Round Robin',
    description: 'Las conversaciones nuevas se reparten en rotación entre los agentes conectados y disponibles.',
    icon: Shuffle,
  },
  {
    key: 'load_balance',
    title: 'Balanceo de carga',
    description: 'Cada conversación va al agente con menos conversaciones activas en ese momento.',
    icon: Scale,
  },
];

interface AgentRow {
  id: string;
  name: string;
  email: string;
  isOnline: boolean;
  isAvailable: boolean;
  activeConversations: number;
  lastAssignedAt: string | null;
}

const formatLastAssigned = (value?: string | null) => {
  if (!value) return 'Nunca';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Nunca';
  return date.toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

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
      activeConversations: Number(w.active_conversations ?? w.activeConversations ?? 0),
      lastAssignedAt: w.last_assigned_at || w.lastAssignedAt || null,
    };
  });

  // Incluir miembros del equipo aunque aún no tengan registro de workload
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

export const AssignmentRules = () => {
  const { user, organizationId } = useAuth();
  const { addNotification } = useNotifications();
  const queryClient = useQueryClient();
  const [toggling, setToggling] = useState(false);

  const agentsQuery = useQuery({
    queryKey: queryKeys.assignment.agents(organizationId),
    queryFn: fetchAssignmentData,
  });
  const agents = agentsQuery.data || [];
  const loading = agentsQuery.isLoading;
  const loadError = agentsQuery.isError
    ? ((agentsQuery.error as any)?.response?.data?.error || 'No se pudo cargar la información de asignación')
    : null;
  const fetchData = () => agentsQuery.refetch();

  const availabilityMutation = useMutation({
    mutationFn: async ({ online, available }: { online: boolean; available: boolean }) => {
      if (online) {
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

  const myRow = agents.find(a => a.id === user?.id);

  const toggleMyAvailability = async () => {
    if (!myRow || toggling) return;
    setToggling(true);
    try {
      await availabilityMutation.mutateAsync({
        online: !myRow.isOnline,
        available: myRow.isOnline ? !myRow.isAvailable : true,
      });
    } catch (err: any) {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo actualizar tu disponibilidad' });
    } finally {
      setToggling(false);
    }
  };

  const columns = [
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
          <span className="text-sm text-slate-600 dark:text-slate-300">{a.isOnline ? 'En línea' : 'Desconectado'}</span>
        </div>
      ),
    },
    {
      key: 'isAvailable',
      header: 'Disponible',
      render: (value: boolean) => <StatusBadge status={value ? 'available' : 'busy'} />,
    },
    { key: 'activeConversations', header: 'Conversaciones activas' },
    { key: 'lastAssignedAt', header: 'Última asignación', render: (v: string | null) => formatLastAssigned(v) },
  ];

  if (loading) return <PageLoader sectionName="Asignación" />;

  return (
    <PageContainer>
      <PageHeader
        title="Reglas de Asignación"
        description="Estrategias de distribución y estado de los agentes"
      />
      <PageBody>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          {STRATEGIES.map((s) => {
            const Icon = s.icon;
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

        {myRow && (
          <Card className="mb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-accent-500/10 rounded-xl text-accent-500">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Tu disponibilidad</p>
                  <p className={LIST_SECONDARY}>
                    {!myRow.isOnline
                      ? 'Estás desconectado: no recibirás asignaciones automáticas.'
                      : myRow.isAvailable
                        ? 'Estás disponible para recibir nuevas conversaciones.'
                        : 'Estás en línea pero marcado como no disponible.'}
                  </p>
                </div>
              </div>
              <button
                onClick={toggleMyAvailability}
                disabled={toggling}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-accent-500 text-black hover:bg-accent-600 transition-all disabled:opacity-60"
              >
                <Power className="w-3.5 h-3.5" />
                {toggling ? 'Actualizando...' : !myRow.isOnline ? 'Conectarme' : myRow.isAvailable ? 'Pausar asignaciones' : 'Reanudar asignaciones'}
              </button>
            </div>
          </Card>
        )}

        <Card>
          {loadError ? (
            <ErrorState message={loadError} onRetry={fetchData} />
          ) : agents.length === 0 ? (
            <EmptyState icon={Users} title="Sin agentes" description="No hay miembros en el equipo de esta organización." />
          ) : (
            <DataTable data={agents} columns={columns} />
          )}
        </Card>

        <div className="mt-4 flex items-start gap-3 p-4 rounded-xl bg-accent-500/5 border border-accent-500/10">
          <GitBranch className="w-4 h-4 text-accent-500 mt-0.5 shrink-0" />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Las reglas de enrutamiento avanzada (condiciones, prioridades y disparadores) se configuran
            dentro del Constructor de Flows, donde cada flujo puede asignar conversaciones según reglas personalizadas.
          </p>
        </div>
      </PageBody>
    </PageContainer>
  );
};
