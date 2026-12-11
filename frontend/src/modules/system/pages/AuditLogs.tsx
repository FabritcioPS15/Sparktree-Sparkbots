import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, RefreshCw, ListFilter, PlusCircle, Pencil, Trash2, LogIn, UserPlus, UserMinus, ArrowRightLeft, Bot, Download, MoreHorizontal } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { DataTable } from '../../../components/ui/DataTable';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Dropdown } from '../../../components/ui/Dropdown';
import { ViewToggle, ViewMode } from '../../../components/ui/ViewToggle';
import { TableCard } from '../../../components/ui/TableCard';
import { GridCard } from '../../../components/ui/GridCard';
import { Badge } from '../../../components/ui/Badge';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { getAuditLogs } from '../../../services/api';

interface AuditLog {
  id: string;
  user: string;
  action: string;
  resource: string;
  details: string;
  timestamp: string;
  ip: string;
}

const ACTION_VARIANTS: Record<string, 'success' | 'info' | 'danger' | 'default'> = {
  CREATE: 'success',
  UPDATE: 'info',
  DELETE: 'danger',
  LOGIN: 'default',
  ASSIGN: 'info',
  UNASSIGN: 'danger',
  TRANSFER: 'info',
  REACTIVATE_BOT: 'info',
  EXPORT: 'default',
  OTHER: 'default',
};

const ACTION_LABELS: Record<string, string> = {
  CREATE: 'Crear',
  UPDATE: 'Actualizar',
  DELETE: 'Eliminar',
  LOGIN: 'Login',
  ASSIGN: 'Asignar',
  UNASSIGN: 'Desasignar',
  TRANSFER: 'Transferir',
  REACTIVATE_BOT: 'Bot',
  EXPORT: 'Exportar',
  OTHER: 'Otro',
};

const ACTION_ICONS: Record<string, any> = {
  CREATE: PlusCircle,
  UPDATE: Pencil,
  DELETE: Trash2,
  LOGIN: LogIn,
  ASSIGN: UserPlus,
  UNASSIGN: UserMinus,
  TRANSFER: ArrowRightLeft,
  REACTIVATE_BOT: Bot,
  EXPORT: Download,
  OTHER: MoreHorizontal,
};

const formatTimestamp = (ts: string) => {
  if (!ts) return '';
  const date = new Date(ts);
  if (isNaN(date.getTime())) return ts;
  return date.toLocaleString('es-ES', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const AuditLogs = ({ embedded = false }: { embedded?: boolean }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterAction, setFilterAction] = useState('all');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const { data, isLoading: loading, isFetching, refetch } = useQuery({
    queryKey: ['audit-logs', searchTerm, filterAction, currentPage],
    queryFn: async () => {
      try {
        const data = await getAuditLogs({
          search: searchTerm || undefined,
          action: filterAction,
          page: currentPage,
          pageSize,
        });
        const items = Array.isArray(data?.logs) ? data.logs : [];
        return {
          total: data?.total ?? items.length,
          logs: items.map((l: any) => ({
            id: l.id || '',
            user: l.user_email || 'system',
            action: l.action || 'OTHER',
            resource: l.resource_type ? `${l.resource_type}${l.resource_id ? ' · ' + l.resource_id.substring(0, 8) : ''}` : '-',
            details: l.details || '-',
            timestamp: formatTimestamp(l.created_at),
            ip: l.ip || '-',
          })),
        };
      } catch (err) {
        return { total: 0, logs: [] as AuditLog[] };
      }
    },
  });

  const logs = data?.logs ?? [];
  const total = data?.total ?? 0;
  const fetchLogs = () => refetch();

  const columns = [
    { key: 'timestamp', header: 'Fecha/Hora' },
    { key: 'user', header: 'Usuario' },
    { key: 'action', header: 'Acción' },
    { key: 'resource', header: 'Recurso' },
    { key: 'details', header: 'Detalles', render: (value: string) => value.substring(0, 40) + (value.length > 40 ? '...' : '') },
    { key: 'ip', header: 'IP' },
  ];

  const Wrapper = embedded ? ({ children }: { children: ReactNode }) => <div className="space-y-4">{children}</div> : PageContainer;
  const BodyWrapper = embedded ? ({ children }: { children: ReactNode }) => <>{children}</> : PageBody;

  return (
    <Wrapper>
      {!embedded ? (
        <PageHeader
          title="Auditoría"
          description="Logs de acciones por usuario/empresa"
        />
      ) : (
        <div>
          <h2 className="text-base md:text-lg font-bold text-slate-900 dark:text-white">Auditoría</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Logs de acciones por usuario/empresa.</p>
        </div>
      )}
      <BodyWrapper>
        <TableCard>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="flex-1">
              <SearchBar
                placeholder="Buscar por usuario o acción..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Dropdown
                value={filterAction}
                onChange={(v) => { setFilterAction(v); setCurrentPage(1); }}
                options={[
                  { value: 'all', label: 'Todas las Acciones', icon: ListFilter },
                  ...Object.entries(ACTION_LABELS).map(([value, label]) => ({ value, label, icon: ACTION_ICONS[value] })),
                ]}
              />
              <ViewToggle value={viewMode} onChange={setViewMode} />
              <button
                onClick={fetchLogs}
                disabled={loading}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                title="Actualizar"
              >
                <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {loading && logs.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-400">Cargando registros de auditoría...</div>
          ) : logs.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-400">
              No hay registros de auditoría todavía. Las acciones como asignaciones, transferencias y reactivaciones del bot quedarán registradas aquí.
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {logs.map((log) => (
                <GridCard
                  key={log.id}
                  icon={<Activity className="w-5 h-5" />}
                  title={log.resource}
                  subtitle={log.details}
                  status={
                    <Badge variant={ACTION_VARIANTS[log.action] || 'default'} size="xs">
                      {ACTION_LABELS[log.action] || log.action}
                    </Badge>
                  }
                  actions={
                    <>
                      <span className={`font-medium truncate max-w-[120px] ${LIST_SECONDARY}`}>{log.user}</span>
                      <span className={LIST_SECONDARY}>{log.timestamp}</span>
                    </>
                  }
                />
              ))}
            </div>
          ) : (
            <DataTable
              data={logs}
              columns={columns.map(c => c.key === 'action'
                ? { ...c, render: (value: string) => <Badge variant={ACTION_VARIANTS[value] || 'default'} size="xs">{ACTION_LABELS[value] || value}</Badge> }
                : c)}
              pagination={{ currentPage, totalPages: Math.ceil(total / pageSize) || 1, onPageChange: setCurrentPage }}
            />
          )}
        </TableCard>
      </BodyWrapper>
    </Wrapper>
  );
};