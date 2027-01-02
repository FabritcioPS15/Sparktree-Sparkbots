import { useQuery } from '@tanstack/react-query';
import { Phone, Video, Mail, MessageSquare, FileText, GitBranch, CircleDot } from 'lucide-react';
import { getActivities } from '../../../services/domains/tasks';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';

const TYPE_ICONS: Record<string, any> = {
  call: Phone,
  meeting: Video,
  email: Mail,
  follow_up: MessageSquare,
  note: FileText,
  status_change: GitBranch,
  other: CircleDot,
};

const TYPE_LABELS: Record<string, string> = {
  call: 'Llamada',
  meeting: 'Reunión',
  email: 'Correo',
  follow_up: 'Seguimiento',
  note: 'Nota',
  status_change: 'Cambio de estado',
  other: 'Otro',
};

interface Props {
  contactId?: string | null;
  contactIds?: string[];
  clientId?: string | null;
  conversationId?: string | null;
  dealId?: string | null;
  taskId?: string | null;
  limit?: number;
}

/** Línea de tiempo de actividades históricas vinculadas a una entidad del CRM. */
export const EntityActivityTimeline = ({ contactId, contactIds, clientId, conversationId, dealId, taskId, limit = 20 }: Props) => {
  const { organizationId } = useAuth();
  const uniqueContactIds = [...new Set((contactIds || (contactId ? [contactId] : [])).filter(Boolean))];
  const filters = { contact_ids: uniqueContactIds, client_id: clientId, conversation_id: conversationId, deal_id: dealId, task_id: taskId, limit };
  const hasFilter = Boolean(uniqueContactIds.length || clientId || conversationId || dealId || taskId);

  const query = useQuery({
    queryKey: queryKeys.activities.list(organizationId, filters),
    queryFn: async () => {
      if (uniqueContactIds.length <= 1) return getActivities({ contact_id: uniqueContactIds[0], client_id: clientId, conversation_id: conversationId, deal_id: dealId, task_id: taskId, limit });
      const pages = await Promise.all(uniqueContactIds.map(id => getActivities({ contact_id: id, limit })));
      const activities = new Map<string, any>();
      pages.flatMap(page => page.activities || []).forEach((activity: any) => activities.set(activity.id, activity));
      const sorted = [...activities.values()].sort((a: any, b: any) => new Date(b.occurred_at || 0).getTime() - new Date(a.occurred_at || 0).getTime());
      return { activities: sorted.slice(0, limit), total: pages.reduce((sum, page) => sum + (page.total || 0), 0) };
    },
    enabled: hasFilter,
  });

  if (!hasFilter) return null;
  if (query.isLoading) return <p className="text-sm text-gray-500 py-4">Cargando actividad…</p>;
  if (query.isError) return (
    <div role="alert" className="py-4 text-center">
      <p className="text-sm text-red-500">No se pudo cargar la actividad.</p>
      <button type="button" onClick={() => { void query.refetch(); }} className="mt-2 text-xs font-semibold underline">Reintentar</button>
    </div>
  );

  const activities = query.data?.activities || [];
  if (activities.length === 0) {
    return <p className="text-sm text-gray-500 py-4">Sin actividad registrada.</p>;
  }

  return (
    <div className="space-y-3">
      {activities.map((a: any) => {
        const Icon = TYPE_ICONS[a.type] || CircleDot;
        return (
          <div key={a.id} className="flex gap-3 items-start">
            <div className="mt-0.5 w-7 h-7 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
              <Icon className="w-3.5 h-3.5 text-gray-500" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{a.title}</p>
                <span className="text-xs text-gray-400 shrink-0">
                  {new Date(a.occurred_at).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-xs text-gray-500">
                {TYPE_LABELS[a.type] || a.type}
                {a.description ? ` · ${a.description}` : ''}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
