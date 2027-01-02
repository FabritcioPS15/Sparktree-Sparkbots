import { EmojiText } from '../../../components/ui/EmojiText';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MessageSquare, Timer, ListTodo, UserPlus, AlertTriangle,
  Clock, ArrowRight, Inbox, CheckCircle2, RefreshCw, MailOpen,
} from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LIST_SECONDARY, LIST_PRIMARY } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { getMyWorkQueue, completeTask, WorkQueueConversation, WorkQueueSlaAttention, WorkQueueTask } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useNotifications } from '../../../contexts/NotificationContext';

const SLA_STATUS_LABELS: Record<string, string> = {
  active: 'Activo', warning: 'Advertencia', breached: 'Incumplido', paused: 'Pausado',
};
const SLA_STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'default'> = {
  active: 'info', warning: 'warning', breached: 'danger', paused: 'default',
};

const PRIORITY_LABELS: Record<string, string> = {
  urgent: 'Urgente', high: 'Alta', normal: 'Normal', low: 'Baja',
};
const PRIORITY_VARIANTS: Record<string, 'danger' | 'warning' | 'info' | 'default'> = {
  urgent: 'danger', high: 'warning', normal: 'info', low: 'default',
};

const fmtRemaining = (seconds: number | null | undefined): string => {
  if (seconds == null) return '—';
  if (seconds < 0) return 'vencido';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  return `${Math.floor(seconds / 86400)}d`;
};

const fmtDateTime = (v?: string | null) => {
  if (!v) return '—';
  const date = new Date(v);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const convHref = (id: string) => `/conversations?conversationId=${id}`;

const isDueOnLocalToday = (value?: string | null) => {
  if (!value) return false;
  const due = new Date(value);
  const now = new Date();
  return !Number.isNaN(due.getTime())
    && due.getFullYear() === now.getFullYear()
    && due.getMonth() === now.getMonth()
    && due.getDate() === now.getDate();
};

const ChannelDot = ({ platform }: { platform?: string | null }) => {
  const p = (platform || '').toLowerCase();
  const color = p.includes('instagram') ? 'bg-pink-500'
    : p.includes('telegram') ? 'bg-sky-500'
    : p.includes('facebook') || p.includes('messenger') ? 'bg-blue-600'
    : p.includes('tiktok') ? 'bg-slate-900 dark:bg-slate-100'
    : 'bg-emerald-500';
  return <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${color}`} />;
};

const SlaPill = ({ item }: { item: WorkQueueSlaAttention }) => {
  const metrics = [item.firstResponse, item.nextResponse, item.resolution]
    .filter((value): value is NonNullable<typeof value> => Boolean(value))
    .map(value => ({ ...value, done: 'done' in value ? value.done : !value.pending }));
  const metric = metrics.find(value => value.breached && !value.done)
    || metrics.find(value => !value.done && value.targetSeconds != null)
    || metrics[0];
  const remaining = metric?.remainingSeconds ?? item.slaRemainingSeconds ?? null;
  const breached = item.slaStatus === 'breached' || metric?.breached;
  const overdueBy = metric?.targetSeconds != null
    ? Math.max(0, metric.elapsedSeconds - metric.targetSeconds)
    : 0;
  return (
    <span className="inline-flex items-center gap-1">
      <Badge variant={SLA_STATUS_VARIANTS[item.slaStatus || ''] || 'info'} size="xs">{SLA_STATUS_LABELS[item.slaStatus || ''] || item.slaStatus}</Badge>
      {remaining != null && (
        <span className={`text-[10px] font-bold ${breached ? 'text-red-500' : item.slaStatus === 'warning' ? 'text-amber-500' : 'text-slate-400'}`}>
          {breached ? `Vencido hace ${fmtRemaining(overdueBy)}` : fmtRemaining(remaining)}
        </span>
      )}
      {item.slaPaused && <span className="text-[10px] text-slate-400">(pausado)</span>}
    </span>
  );
};

const ConversationRow = ({ conv, sla }: { conv: WorkQueueConversation; sla?: WorkQueueSlaAttention }) => (
  <Link
    to={convHref(conv.id)}
    className={`flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors group ${conv.needsReply ? 'bg-emerald-50/60 dark:bg-emerald-500/5' : ''}`}
  >
    <ChannelDot platform={conv.platform} />
    <div className="flex-1 min-w-0">
      <p className={`${LIST_PRIMARY} truncate flex items-center gap-1.5`}>
        <span className="truncate">{conv.contactName}</span>
        {!!conv.unreadCount && (
          <span className="shrink-0 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-accent-500 text-white text-[9px] font-black">
            {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
          </span>
        )}
      </p>
      <p className={`${LIST_SECONDARY} truncate`}>
        {conv.platform || 'chat'} · {fmtDateTime(conv.lastMessageAt)}
      </p>
      {conv.lastMessage && (
        <p className={`${LIST_SECONDARY} truncate ${conv.lastMessageDirection === 'inbound' ? 'text-slate-600 dark:text-slate-300 font-medium' : 'text-slate-400'}`}>
          {conv.lastMessageDirection === 'outbound' ? 'Tú: ' : ''}{conv.lastMessage}
        </p>
      )}
    </div>
    <div className="flex items-center gap-2 shrink-0">
      {conv.needsReply && <Badge variant="success" size="xs">Responder</Badge>}
      {sla && <SlaPill item={sla} />}
      <Badge variant={PRIORITY_VARIANTS[conv.priority] || 'default'} size="xs">{PRIORITY_LABELS[conv.priority] || conv.priority}</Badge>
      <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-accent-500 transition-colors" />
    </div>
  </Link>
);

const TaskRow = ({ task, onComplete, completing }: { task: WorkQueueTask; onComplete?: (id: string) => void; completing?: boolean }) => {
  const dueToday = isDueOnLocalToday(task.dueAt);
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      {onComplete && (
        <button
          onClick={() => onComplete(task.id)}
          disabled={completing}
          title="Marcar como completada"
          className="group shrink-0 w-5 h-5 rounded-full border-2 border-slate-300 dark:border-slate-600 hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-all flex items-center justify-center disabled:opacity-50"
        >
          {completing ? <RefreshCw className="w-3 h-3 animate-spin text-slate-400" /> : <CheckCircle2 className="w-3.5 h-3.5 text-transparent group-hover:text-emerald-500" />}
        </button>
      )}
      <ListTodo className={`w-4 h-4 shrink-0 ${task.overdue ? 'text-red-500' : dueToday ? 'text-amber-500' : 'text-slate-400'}`} />
      <div className="flex-1 min-w-0">
        <p className={`${LIST_PRIMARY} truncate`}><EmojiText>{task.title}</EmojiText></p>
        <p className={`${LIST_SECONDARY}`}>
          {task.dueAt ? `Vence ${fmtDateTime(task.dueAt)}` : 'Sin fecha límite'}
          {task.status === 'in_progress' && ' · En curso'}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {task.overdue && <Badge variant="danger" size="xs">Vencida</Badge>}
        {dueToday && !task.overdue && <Badge variant="warning" size="xs">Hoy</Badge>}
        <Badge variant={PRIORITY_VARIANTS[task.priority] || 'default'} size="xs">{PRIORITY_LABELS[task.priority] || task.priority}</Badge>
        {task.conversationId && (
          <Link to={convHref(task.conversationId)} className="text-slate-300 hover:text-accent-500 transition-colors" title="Abrir conversación">
            <MessageSquare className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
};

const KpiCard = ({ icon: Icon, label, value, tone = 'default' }: { icon: any; label: string; value: number; tone?: 'default' | 'danger' | 'warning' | 'success' }) => {
  const tones = {
    default: 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-white/5',
    danger: 'text-red-500 bg-red-50 dark:bg-red-500/10',
    warning: 'text-amber-500 bg-amber-50 dark:bg-amber-500/10',
    success: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-500/10',
  };
  return (
    <Card className="p-4 flex items-center gap-3">
      <div className={`p-2.5 rounded-xl ${tones[tone]}`}><Icon className="w-5 h-5" /></div>
      <div>
        <p className="text-2xl font-black text-slate-900 dark:text-white leading-none">{value}</p>
        <p className={`${LIST_SECONDARY} mt-1`}>{label}</p>
      </div>
    </Card>
  );
};

const SectionError = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div role="alert" className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10">
    <span>{message}</span>
    <button type="button" onClick={onRetry} className="shrink-0 inline-flex items-center gap-1.5 font-medium hover:underline">
      <RefreshCw className="w-3.5 h-3.5" /> Reintentar
    </button>
  </div>
);

export const MyDay = () => {
  const { organizationId, user } = useAuth();
  const { can } = usePermissions();
  const canSeeTasks = can('tasks.read');
  const canAssign = can('conversations.assign');
  const queryClient = useQueryClient();
  const { addNotification } = useNotifications();
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);

  const queueQuery = useQuery({
    queryKey: queryKeys.workQueue.mine(organizationId),
    queryFn: getMyWorkQueue,
    enabled: !!organizationId,
    refetchInterval: 30000,
    retry: 1,
  });

  const handleCompleteTask = async (taskId: string) => {
    setCompletingTaskId(taskId);
    try {
      await completeTask(taskId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workQueue.mine(organizationId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tasks.mine(organizationId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tasks.list(organizationId) }),
      ]);
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo completar la tarea.' });
    } finally {
      setCompletingTaskId(null);
    }
  };

  const queue = queueQuery.data;
  const summary = queue?.summary;
  const slaByConv = useMemo(() => {
    const map = new Map<string, WorkQueueSlaAttention>();
    queue?.slaAttention.forEach((s) => map.set(s.id, s));
    return map;
  }, [queue]);

  const today = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });

  if (queueQuery.isLoading) return <PageLoader sectionName="Mi día" />;
  if (queueQuery.isError) {
    return (
      <PageContainer>
        <PageHeader title="Mi día" description="Tu cola de trabajo" />
        <PageBody>
          <ErrorState
            message={(queueQuery.error as any)?.response?.data?.error || 'No se pudo cargar tu cola de trabajo.'}
            onRetry={() => queueQuery.refetch()}
          />
        </PageBody>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title={`Hola, ${user?.full_name?.split(' ')[0] || 'equipo'}`}
        description={`${today} · Tu resumen del día`}
        action={
          <button
            onClick={() => queueQuery.refetch()}
            disabled={queueQuery.isFetching}
            title="Actualizar"
            className="p-2 rounded-xl text-slate-400 hover:text-accent-500 hover:bg-accent-500/10 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${queueQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        }
      />
      <PageBody>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3 mb-6">
          <KpiCard icon={MessageSquare} label="Conversaciones" value={summary?.openConversations ?? 0} />
          <KpiCard icon={MailOpen} label="Por responder" value={summary?.needsReply ?? 0} tone={(summary?.needsReply ?? 0) > 0 ? 'warning' : 'default'} />
          <KpiCard icon={Timer} label="SLA en advertencia" value={summary?.slaWarning ?? 0} tone="warning" />
          <KpiCard icon={AlertTriangle} label="SLA incumplidos" value={summary?.slaBreached ?? 0} tone={summary?.slaBreached ? 'danger' : 'default'} />
          {canSeeTasks && <KpiCard icon={ListTodo} label="Tareas pendientes" value={(summary?.tasksPending ?? 0) + (summary?.tasksInProgress ?? 0)} />}
          {canSeeTasks && <KpiCard icon={Clock} label="Tareas vencidas" value={summary?.tasksOverdue ?? 0} tone={summary?.tasksOverdue ? 'danger' : 'default'} />}
          {canAssign && <KpiCard icon={UserPlus} label="Sin asignar" value={summary?.unassignedOpen ?? 0} tone={(summary?.unassignedOpen ?? 0) > 0 ? 'warning' : 'default'} />}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-white/5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Timer className="w-4 h-4 text-amber-500" /> Atención SLA
              </h3>
              <Link to="/sla" className="text-[11px] font-bold text-accent-500 hover:underline">Panel SLA</Link>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {queue?.sectionErrors?.sla ? (
                <SectionError message={queue.sectionErrors.sla} onRetry={() => queueQuery.refetch()} />
              ) : (queue?.slaAttention || []).length === 0 ? (
                <EmptyState className="border-0 rounded-none" icon={CheckCircle2} title="Todo bajo control" description="No tienes conversaciones con SLA activo que requieran atención." />
              ) : (
                queue!.slaAttention.map((item) => <ConversationRow key={item.id} conv={item} sla={item} />)
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-white/5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-500" /> Mis conversaciones
              </h3>
              <Link to="/conversations" className="text-[11px] font-bold text-accent-500 hover:underline">Inbox</Link>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {queue?.sectionErrors?.messages && <SectionError message={queue.sectionErrors.messages} onRetry={() => queueQuery.refetch()} />}
              {(queue?.conversations || []).length === 0 ? (
                <EmptyState className="border-0 rounded-none" icon={Inbox} title="Sin conversaciones" description="No tienes conversaciones abiertas asignadas." />
              ) : (
                queue!.conversations.map((conv) => <ConversationRow key={conv.id} conv={conv} sla={slaByConv.get(conv.id)} />)
              )}
            </div>
          </Card>

          <div className="space-y-4">
            {canSeeTasks && (
              <Card className="overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-white/5">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ListTodo className="w-4 h-4 text-sky-500" /> Mis tareas
                  </h3>
                  <Link to="/tasks" className="text-[11px] font-bold text-accent-500 hover:underline">Ver todas</Link>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/5">
                  {queue?.sectionErrors?.tasks ? (
                    <SectionError message={queue.sectionErrors.tasks} onRetry={() => queueQuery.refetch()} />
                  ) : (queue?.tasks || []).length === 0 ? (
                    <EmptyState className="border-0 rounded-none" icon={ListTodo} title="Sin tareas" description="No tienes tareas pendientes ni en curso." />
                  ) : (
                    queue!.tasks.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        onComplete={can('tasks.manage') ? handleCompleteTask : undefined}
                        completing={completingTaskId === t.id}
                      />
                    ))
                  )}
                </div>
              </Card>
            )}

            {canAssign && ((queue?.unassigned || []).length > 0 || !!queue?.sectionErrors?.unassigned) && (
              <Card className="overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-white/5">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-violet-500" /> Sin asignar
                    <Badge variant="info" size="xs">{summary?.unassignedOpen ?? 0}</Badge>
                  </h3>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/5">
                  {queue?.sectionErrors?.unassigned && <SectionError message={queue.sectionErrors.unassigned} onRetry={() => queueQuery.refetch()} />}
                  {queue!.unassigned.map((conv) => <ConversationRow key={conv.id} conv={conv} />)}
                </div>
              </Card>
            )}
          </div>
        </div>
      </PageBody>
    </PageContainer>
  );
};

