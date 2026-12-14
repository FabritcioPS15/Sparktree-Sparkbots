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
  clientId?: string | null;
  conversationId?: string | null;
  dealId?: string | null;
  taskId?: string | null;
  limit?: number;
}

/** Línea de tiempo de actividades históricas vinculadas a una entidad del CRM. */
export const EntityActivityTimeline = ({ contactId, clientId, conversationId, dealId, taskId, limit = 20 }: Props) => {
  const { organizationId } = useAuth();
  const filters = { contact_id: contactId, client_id: clientId, conversation_id: conversationId, deal_id: dealId, task_id: taskId, limit };
  const hasFilter = Boolean(contactId || clientId || conversationId || dealId || taskId);

  const query = useQuery({
    queryKey: queryKeys.activities.list(organizationId, filters),
    queryFn: () => getActivities(filters),
    enabled: hasFilter,
  });

  if (!hasFilter) return null;
  if (query.isLoading) return <p className="text-sm text-gray-500 py-4">Cargando actividad…</p>;
  if (query.isError) return <p className="text-sm text-red-500 py-4">No se pudo cargar la actividad.</p>;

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
