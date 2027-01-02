import { EmojiText } from '../../../components/ui/EmojiText';
import { Button } from '../../../components/ui/Button';
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus, CheckCircle2, RotateCcw, XCircle, Trash2, Pencil,
  Phone, Video, Mail, MessageSquare, FileText, ListTodo, Columns3, List,
} from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { DataTable } from '../../../components/ui/DataTable';
import { Badge } from '../../../components/ui/Badge';
import { Dropdown } from '../../../components/ui/Dropdown';
import { Modal } from '../../../components/ui/Modal';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { PageLoader } from '../../../components/layout/PageLoader';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { Can } from '../../../components/auth/Can';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { queryKeys } from '../../../services/queryKeys';
import {
  getTasks, getMyTasks, createTask, updateTask, assignTask,
  completeTask, reopenTask, cancelTask, deleteTask,
} from '../../../services/domains/tasks';
import { getTeamUsers } from '../../../services/domains/users';
import { getCrmClients, getCrmDeals } from '../../../services/domains/crm';
import { getContacts, getConversations } from '../../../services/domains/conversations';
import { EntityActivityTimeline } from '../components/EntityActivityTimeline';
import { InternalNotesPanel } from '../../notes/components/InternalNotesPanel';
import { CollectionToolbar } from '../../../components/ui/CollectionToolbar';

const TASK_TYPES = [
  { value: 'general', label: 'General' },
  { value: 'call', label: 'Llamada' },
  { value: 'meeting', label: 'Reunión' },
  { value: 'follow_up', label: 'Seguimiento' },
  { value: 'email', label: 'Correo' },
  { value: 'other', label: 'Otro' },
];
const PRIORITIES = [
  { value: 'low', label: 'Baja' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'Alta' },
  { value: 'urgent', label: 'Urgente' },
];
const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pendiente' },
  { value: 'in_progress', label: 'En progreso' },
  { value: 'completed', label: 'Completada' },
  { value: 'cancelled', label: 'Cancelada' },
];

const TYPE_ICONS: Record<string, any> = {
  call: Phone, meeting: Video, email: Mail, follow_up: MessageSquare,
  general: ListTodo, other: FileText,
};

const PRIORITY_VARIANT: Record<string, any> = {
  low: 'default', normal: 'info', high: 'warning', urgent: 'danger',
};
const PRIORITY_LABEL: Record<string, string> = {
  low: 'Baja', normal: 'Normal', high: 'Alta', urgent: 'Urgente',
};
const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente', in_progress: 'En progreso', completed: 'Completada', cancelled: 'Cancelada',
};
const STATUS_VARIANT: Record<string, any> = {
  pending: 'warning', in_progress: 'info', completed: 'success', cancelled: 'danger',
};
const TYPE_LABEL: Record<string, string> = Object.fromEntries(TASK_TYPES.map(t => [t.value, t.label]));

const isOverdue = (task: any) =>
  task.due_at && ['pending', 'in_progress'].includes(task.status) && new Date(task.due_at) < new Date();

const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const EMPTY_FORM = {
  title: '', description: '', type: 'general', priority: 'normal',
  assigned_to: '', due_at: '', contact_id: '', client_id: '', conversation_id: '', deal_id: '',
};

export const Tasks = () => {
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const { user, organizationId } = useAuth();
  const queryClient = useQueryClient();

  const [view, setView] = useState<'list' | 'kanban'>('list');
  const [scope, setScope] = useState<'all' | 'mine' | 'unassigned' | 'overdue'>('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [sort, setSort] = useState('due_at');
  const [page, setPage] = useState(1);
  const limit = 20;

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const canManage = can('tasks.manage');
  const canAssign = can('tasks.assign');

  const filters = useMemo(() => ({
    search: search || undefined,
    status: statusFilter || undefined,
    priority: priorityFilter || undefined,
    assigned_to: assigneeFilter || undefined,
    unassigned: scope === 'unassigned' || undefined,
    overdue: scope === 'overdue' || undefined,
    page,
    limit,
    sort,
  }), [search, statusFilter, priorityFilter, assigneeFilter, scope, page, sort]);

  const tasksQuery = useQuery({
    queryKey: scope === 'mine'
      ? queryKeys.tasks.mine(organizationId, filters)
      : queryKeys.tasks.list(organizationId, filters),
    queryFn: () => scope === 'mine' ? getMyTasks(filters) : getTasks(filters),
  });
  const tasks = tasksQuery.data?.tasks || [];
  const total = tasksQuery.data?.total || 0;
  const totalPages = Math.ceil(total / limit) || 1;

  const teamQuery = useQuery({
    queryKey: queryKeys.users.team(organizationId),
    queryFn: getTeamUsers,
    staleTime: 60_000,
  });
  const team: any[] = Array.isArray(teamQuery.data) ? teamQuery.data : [];
  // Selectores del formulario (solo se cargan datos reales)
  const lookupsQuery = useQuery({
    queryKey: queryKeys.tasks.list(organizationId, 'lookups'),
    queryFn: async () => {
      const [clients, deals, contacts, conversations] = await Promise.all([
        getCrmClients().catch(() => []),
        getCrmDeals().catch(() => []),
        getContacts().catch(() => []),
        getConversations({ limit: 100 }).catch(() => ({} as any)),
      ]);
      return { clients, deals, contacts, conversations };
    },
    staleTime: 60_000,
    enabled: showForm,
  });
  const lookups = lookupsQuery.data;
  const clientOptions = useMemo(() => [
    { value: '', label: 'Ninguno' },
    ...(Array.isArray(lookups?.clients) ? lookups.clients : []).map((c: any) => ({
      value: c.id, label: c.name || c.email || 'Cliente',
    })),
  ], [lookups]);
  const dealOptions = useMemo(() => [
    { value: '', label: 'Ninguno' },
    ...(Array.isArray(lookups?.deals) ? lookups.deals : []).map((d: any) => ({
      value: d.id, label: d.name || 'Negocio',
    })),
  ], [lookups]);
  const contactOptions = useMemo(() => [
    { value: '', label: 'Ninguno' },
    ...(Array.isArray(lookups?.contacts) ? lookups.contacts : []).map((c: any) => ({
      value: c.id, label: c.profile_name || c.name || c.phone_number || 'Contacto',
    })),
  ], [lookups]);
  const conversationOptions = useMemo(() => {
    const rows = Array.isArray(lookups?.conversations)
      ? lookups.conversations
      : (lookups?.conversations?.conversations || []);
    return [
      { value: '', label: 'Ninguna' },
      ...rows.map((c: any) => ({
        value: c.id,
        label: c.contact?.profile_name || c.contact?.name || c.title || 'Conversación',
      })),
    ];
  }, [lookups]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['tenant', organizationId, 'tasks'] });
    queryClient.invalidateQueries({ queryKey: ['tenant', organizationId, 'activities'] });
  };

  const notifyError = (fallback: string) =>
    addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: fallback });

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, assigned_to: canAssign ? '' : (user?.id || '') });
    setShowForm(true);
  };

  const openEdit = (task: any) => {
    setEditing(task);
    setForm({
      title: task.title || '',
      description: task.description || '',
      type: task.type || 'general',
      priority: task.priority || 'normal',
      assigned_to: task.assigned_to || '',
      due_at: task.due_at ? task.due_at.slice(0, 16) : '',
      contact_id: task.contact_id || '',
      client_id: task.client_id || '',
      conversation_id: task.conversation_id || '',
      deal_id: task.deal_id || '',
    });
    setShowForm(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload: any = {
        title: form.title.trim(),
        description: form.description || null,
        type: form.type,
        priority: form.priority,
        due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
        contact_id: form.contact_id || null,
        client_id: form.client_id || null,
        conversation_id: form.conversation_id || null,
        deal_id: form.deal_id || null,
      };
      if (editing) {
        // El PATCH genérico no cambia assigned_to: la asignación va por /assign
        const { assigned_to, ...rest } = payload as any;
        void assigned_to;
        return updateTask(editing.id, rest);
      }
      payload.assigned_to = form.assigned_to || null;
      return createTask(payload);
    },
    onSuccess: async () => {
      // Si se editó y cambió el responsable, usar el endpoint de asignación
      if (editing && canAssign && form.assigned_to !== (editing.assigned_to || '')) {
        try { await assignTask(editing.id, form.assigned_to || null); } catch { /* la edición ya se guardó */ }
      }
      setShowForm(false);
      invalidate();
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Guardado', message: editing ? 'Tarea actualizada.' : 'Tarea creada.' });
    },
    onError: (err: any) => notifyError(err?.response?.data?.error || 'No se pudo guardar la tarea.'),
    onSettled: () => setSaving(false),
  });

  const actionMutation = useMutation({
    mutationFn: async ({ action, id }: { action: string; id: string }) => {
      if (action === 'complete') return completeTask(id);
      if (action === 'reopen') return reopenTask(id);
      if (action === 'cancel') return cancelTask(id);
      if (action === 'delete') return deleteTask(id);
      throw new Error('Acción desconocida');
    },
    onSuccess: (_d, vars) => {
      if (vars.action === 'delete') setDeleteTarget(null);
      invalidate();
      if (vars.action === 'delete') setDetail(null);
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Listo', message: 'La tarea se actualizó.' });
    },
    onError: () => notifyError('No se pudo completar la acción.'),
  });

  const assigneeName = (id?: string | null) => {
    if (!id) return 'Sin asignar';
    const m = team.find((t: any) => t.id === id);
    return m?.name || m?.full_name || m?.email || 'Miembro';
  };

  const relatedLabel = (task: any) => {
    const parts: string[] = [];
    if (task.contact_id) parts.push('Contacto');
    if (task.client_id) parts.push('Cliente');
    if (task.conversation_id) parts.push('Conversación');
    if (task.deal_id) parts.push('Negocio');
    return parts.join(' · ') || '—';
  };

  const taskActions = (task: any) => {
    const actions: any[] = [];
    if (canManage) {
      actions.push({ label: 'Editar', icon: <Pencil className="w-3.5 h-3.5" />, onClick: () => openEdit(task) });
      if (task.status !== 'completed') {
        actions.push({ label: 'Completar', icon: <CheckCircle2 className="w-3.5 h-3.5" />, onClick: () => actionMutation.mutate({ action: 'complete', id: task.id }) });
      }
      if (task.status === 'completed' || task.status === 'cancelled') {
        actions.push({ label: 'Reabrir', icon: <RotateCcw className="w-3.5 h-3.5" />, onClick: () => actionMutation.mutate({ action: 'reopen', id: task.id }) });
      }
      if (!['completed', 'cancelled'].includes(task.status)) {
        actions.push({ label: 'Cancelar', icon: <XCircle className="w-3.5 h-3.5" />, onClick: () => actionMutation.mutate({ action: 'cancel', id: task.id }) });
      }
      actions.push({ label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, variant: 'danger', onClick: () => setDeleteTarget(task) });
    }
    return actions;
  };

  const columns = [
    {
      key: 'title', header: 'Tarea',
      render: (_v: unknown, row: any) => {
        const Icon = TYPE_ICONS[row.type] || ListTodo;
        return (
          <button className="text-left" onClick={() => setDetail(row)}>
            <span className={`${LIST_PRIMARY} flex items-center gap-2`}>
              <Icon className="w-4 h-4 text-gray-400 shrink-0" />
              {row.title}
            </span>
            <span className={`${LIST_SECONDARY} block`}>{TYPE_LABEL[row.type] || row.type}</span>
          </button>
        );
      },
    },
    {
      key: 'priority', header: 'Prioridad',
      render: (v: string) => <Badge variant={PRIORITY_VARIANT[v] || 'default'}>{PRIORITY_LABEL[v] || v}</Badge>,
    },
    { key: 'status', header: 'Estado', render: (v: string) => <Badge variant={STATUS_VARIANT[v] || 'default'}>{STATUS_LABEL[v] || v}</Badge> },
    { key: 'assigned_to', header: 'Responsable', render: (v: string | null) => assigneeName(v) },
    {
      key: 'due_at', header: 'Vence',
      render: (v: string | null, row: any) => (
        <span className={isOverdue(row) ? 'text-red-500 font-medium' : ''}>
          {formatDate(v)}{isOverdue(row) ? ' · Vencida' : ''}
        </span>
      ),
    },
    { key: 'related', header: 'Vinculada a', render: (_v: unknown, row: any) => relatedLabel(row) },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (_v: unknown, row: any) => taskActions(row).length > 0 ? <KebabMenu actions={taskActions(row)} /> : null,
    },
  ];

  const kanbanGroups = ['pending', 'in_progress', 'completed', 'cancelled'];

  const taskFilters = [
    {
      label: 'Mostrar', value: scope,
      options: [
        { value: 'all', label: 'Todas las tareas' },
        { value: 'mine', label: 'Mis tareas' },
        { value: 'unassigned', label: 'Sin asignar' },
        { value: 'overdue', label: 'Vencidas' },
      ],
      onChange: (value: string) => { setScope(value as typeof scope); setPage(1); },
    },
    {
      label: 'Estado', value: statusFilter || 'all',
      options: [{ value: 'all', label: 'Todos los estados' }, ...STATUS_OPTIONS],
      onChange: (value: string) => { setStatusFilter(value === 'all' ? '' : value); setPage(1); },
    },
    {
      label: 'Prioridad', value: priorityFilter || 'all',
      options: [{ value: 'all', label: 'Todas las prioridades' }, ...PRIORITIES],
      onChange: (value: string) => { setPriorityFilter(value === 'all' ? '' : value); setPage(1); },
    },
    ...(canAssign ? [{
      label: 'Responsable', value: assigneeFilter || 'all',
      options: [{ value: 'all', label: 'Todos los responsables' }, ...team.map((m: any) => ({ value: m.id, label: m.name || m.full_name || m.email || 'Miembro' }))],
      onChange: (value: string) => { setAssigneeFilter(value === 'all' ? '' : value); setPage(1); },
    }] : []),
  ];
  const taskOrder = {
    label: 'Ordenar por', value: sort,
    options: [
      { value: 'due_at', label: 'Fecha límite: próximas' },
      { value: 'created_at', label: 'Más recientes' },
      { value: 'updated_at', label: 'Última actualización' },
    ],
    onChange: (value: string) => { setSort(value); setPage(1); },
  };

  const handleSubmit = () => {
    if (saving) return;
    if (!form.title.trim()) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'El título es obligatorio.' });
      return;
    }
    setSaving(true);
    saveMutation.mutate();
  };

  return (
    <PageContainer>
      <PageHeader
        title="Tareas"
        description="Gestiona el trabajo pendiente y el seguimiento del equipo"
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={total} />
            <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
              <button
                type="button"
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
                className={`px-3 py-1.5 text-sm flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 ${view === 'list' ? 'bg-accent-500 text-black' : 'text-gray-600 dark:text-gray-300'}`}
              >
                <List className="w-4 h-4" /> Lista
              </button>
              <button
                type="button"
                aria-pressed={view === 'kanban'}
                onClick={() => setView('kanban')}
                className={`px-3 py-1.5 text-sm flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 ${view === 'kanban' ? 'bg-accent-500 text-black' : 'text-gray-600 dark:text-gray-300'}`}
              >
                <Columns3 className="w-4 h-4" /> Kanban
              </button>
            </div>
            <Can permission="tasks.manage">
              <HeaderButton onClick={openCreate} icon={<Plus className="w-4 h-4" />}>
                Nueva tarea
              </HeaderButton>
            </Can>
          </div>
        }
      />
      <PageBody>
        <CollectionToolbar
          search={search}
          placeholder="Buscar tareas…"
          onSearch={value => { setSearch(value); setPage(1); }}
          filters={taskFilters}
          order={taskOrder}
          count={total}
        />

        {tasksQuery.isLoading ? (
          <PageLoader sectionName="Tareas" />
        ) : tasksQuery.isError ? (
          <ErrorState message="No se pudieron cargar las tareas." onRetry={() => tasksQuery.refetch()} />
        ) : view === 'kanban' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {kanbanGroups.map(status => {
              const items = tasks.filter((t: any) => t.status === status);
              return (
                <div key={status} className="bg-gray-50 dark:bg-gray-900/50 rounded-xl p-3 min-h-[200px]">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200">{STATUS_LABEL[status]}</h3>
                    <CountBadge count={items.length} />
                  </div>
                  <div className="space-y-2">
                    {items.map((task: any) => (
                      <div key={task.id} className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                        <button className="text-left w-full" onClick={() => setDetail(task)}>
                          <p className={`${LIST_PRIMARY}`}><EmojiText>{task.title}</EmojiText></p>
                          <p className={`${LIST_SECONDARY} mt-1`}>
                            {TYPE_LABEL[task.type] || task.type} · {assigneeName(task.assigned_to)}
                          </p>
                          <div className="flex items-center gap-2 mt-2">
                            <Badge variant={PRIORITY_VARIANT[task.priority] || 'default'} size="sm">{PRIORITY_LABEL[task.priority]}</Badge>
                            {isOverdue(task) && <Badge variant="danger" size="sm">Vencida</Badge>}
                          </div>
                        </button>
                        {taskActions(task).length > 0 && (
                          <div className="mt-2 flex justify-end">
                            <KebabMenu actions={taskActions(task)} />
                          </div>
                        )}
                      </div>
                    ))}
                    {items.length === 0 && (
                      <p className="text-xs text-gray-400 text-center py-6">Sin tareas</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : tasks.length === 0 ? (
          <EmptyState
            title="No hay tareas"
            description={scope === 'mine'
              ? 'No tienes tareas asignadas ni creadas.'
              : scope === 'unassigned'
                ? 'Todas las tareas pendientes tienen responsable.'
                : scope === 'overdue'
                  ? 'No hay tareas pendientes con fecha límite vencida.'
                  : search || statusFilter || priorityFilter || assigneeFilter
                    ? 'No hay tareas que coincidan con los filtros seleccionados.'
                    : 'Crea la primera tarea del equipo.'}
            actionLabel={canManage && scope === 'all' && !search && !statusFilter && !priorityFilter && !assigneeFilter ? 'Nueva tarea' : undefined}
            onAction={canManage && scope === 'all' && !search && !statusFilter && !priorityFilter && !assigneeFilter ? openCreate : undefined}
          />
        ) : (
          <DataTable
            data={tasks}
            columns={columns}
            pagination={{ currentPage: page, totalPages, onPageChange: setPage }}
          />
        )}
      </PageBody>

      {/* Formulario crear/editar */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editing ? 'Editar tarea' : 'Nueva tarea'}
        size="lg"
        loading={saving}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={saving} onClick={() => setShowForm(false)}>Cancelar</Button>
            <Button type="submit" form="task-editor" isLoading={saving}>{editing ? 'Guardar cambios' : 'Crear tarea'}</Button>
          </div>
        }
      >
        <form id="task-editor" onSubmit={event => { event.preventDefault(); handleSubmit(); }}>
        <fieldset disabled={saving} className="grid min-w-0 grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label htmlFor="task-field-0" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Título *</label>
            <input id="task-field-0" data-autofocus required
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm"
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
              maxLength={255}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="task-field-1" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Descripción</label>
            <textarea id="task-field-1"
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm"
              rows={2}
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="task-field-2" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Tipo</label>
            <Dropdown id="task-field-2" value={form.type} onChange={(v: string) => setForm({ ...form, type: v })} options={TASK_TYPES} />
          </div>
          <div>
            <label htmlFor="task-field-3" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Prioridad</label>
            <Dropdown id="task-field-3" value={form.priority} onChange={(v: string) => setForm({ ...form, priority: v })} options={PRIORITIES} />
          </div>
          <div>
            <label htmlFor="task-field-4" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Responsable</label>
            <Dropdown id="task-field-4" disabled={!canAssign} searchable
              value={form.assigned_to}
              onChange={(v: string) => setForm({ ...form, assigned_to: v })}
              options={[{ value: '', label: 'Sin asignar' }, ...team.map((m: any) => ({ value: m.id, label: m.name || m.full_name || m.email }))]}
            />
          </div>
          <div>
            <label htmlFor="task-field-5" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Fecha límite</label>
            <input id="task-field-5"
              type="datetime-local"
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm"
              value={form.due_at}
              onChange={e => setForm({ ...form, due_at: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="task-field-6" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Cliente (CRM)</label>
            <Dropdown id="task-field-6" searchable value={form.client_id} onChange={(v: string) => setForm({ ...form, client_id: v })} options={clientOptions} />
          </div>
          <div>
            <label htmlFor="task-field-7" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Negocio</label>
            <Dropdown id="task-field-7" searchable value={form.deal_id} onChange={(v: string) => setForm({ ...form, deal_id: v })} options={dealOptions} />
          </div>
          <div>
            <label htmlFor="task-field-8" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Contacto</label>
            <Dropdown id="task-field-8" searchable value={form.contact_id} onChange={(v: string) => setForm({ ...form, contact_id: v })} options={contactOptions} />
          </div>
          <div>
            <label htmlFor="task-field-9" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">Conversación</label>
            <Dropdown id="task-field-9" searchable value={form.conversation_id} onChange={(v: string) => setForm({ ...form, conversation_id: v })} options={conversationOptions} />
          </div>
        </fieldset>
        </form>
      </Modal>

      {/* Detalle */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.title || 'Tarea'}
        subtitle={detail ? `${TYPE_LABEL[detail.type] || detail.type} · ${STATUS_LABEL[detail.status] || detail.status}` : undefined}
        size="xl"
        footer={
          <div className="flex justify-end">
            <HeaderButton variant="secondary" onClick={() => setDetail(null)}>Cerrar</HeaderButton>
          </div>
        }
      >
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
              <div><span className="text-gray-500">Prioridad:</span> <Badge variant={PRIORITY_VARIANT[detail.priority]}>{PRIORITY_LABEL[detail.priority]}</Badge></div>
              <div><span className="text-gray-500">Estado:</span> <Badge variant={STATUS_VARIANT[detail.status]}>{STATUS_LABEL[detail.status]}</Badge></div>
              <div><span className="text-gray-500">Responsable:</span> {assigneeName(detail.assigned_to)}</div>
              <div><span className="text-gray-500">Vence:</span> {formatDate(detail.due_at)}{isOverdue(detail) ? ' (vencida)' : ''}</div>
              <div><span className="text-gray-500">Creada:</span> {formatDate(detail.created_at)}</div>
              <div><span className="text-gray-500">Completada:</span> {formatDate(detail.completed_at)}</div>
            </div>
            {detail.description && <p className="text-sm text-gray-600 dark:text-gray-300 whitespace-pre-wrap">{detail.description}</p>}
            {canManage && (
              <div className="flex flex-wrap gap-2">
                {detail.status !== 'completed' && (
                  <HeaderButton onClick={() => actionMutation.mutate({ action: 'complete', id: detail.id })} icon={<CheckCircle2 className="w-4 h-4" />}>Completar</HeaderButton>
                )}
                {(detail.status === 'completed' || detail.status === 'cancelled') && (
                  <HeaderButton onClick={() => actionMutation.mutate({ action: 'reopen', id: detail.id })} icon={<RotateCcw className="w-4 h-4" />}>Reabrir</HeaderButton>
                )}
                {!['completed', 'cancelled'].includes(detail.status) && (
                  <HeaderButton variant="secondary" onClick={() => actionMutation.mutate({ action: 'cancel', id: detail.id })} icon={<XCircle className="w-4 h-4" />}>Cancelar</HeaderButton>
                )}
                <HeaderButton variant="secondary" onClick={() => { setDetail(null); openEdit(detail); }} icon={<Pencil className="w-4 h-4" />}>Editar</HeaderButton>
              </div>
            )}
            <div>
              <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">Actividad</h4>
              <EntityActivityTimeline taskId={detail.id} />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">Notas internas</h4>
              <InternalNotesPanel entityType="task" entityId={detail.id} />
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        isLoading={actionMutation.isLoading}
        onConfirm={() => actionMutation.mutate({ action: 'delete', id: deleteTarget.id })}
        title="Eliminar tarea"
        message={`¿Eliminar "${deleteTarget?.title}"? El historial de actividad se conserva.`}
        confirmText="Eliminar"
        variant="danger"
      />
    </PageContainer>
  );
};
