import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Info, RefreshCw, ScrollText } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { TableCard } from '../../../components/ui/TableCard';
import { CountBadge } from '../../../components/ui/CountBadge';
import { DataTable } from '../../../components/ui/DataTable';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Badge } from '../../../components/ui/Badge';
import { PageLoader } from '../../../components/layout/PageLoader';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { getAuditLogs } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';

interface SystemLog {
  id: string;
  timestamp: string;
  level: 'error' | 'warning' | 'info';
  service: string;
  message: string;
  details: string;
}

const ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Inicio de sesión',
  LOGOUT: 'Cierre de sesión',
  REGISTER: 'Registro',
  CREATE: 'Creación',
  UPDATE: 'Actualización',
  DELETE: 'Eliminación',
};

const formatTimestamp = (ts?: string) => {
  if (!ts) return '-';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return ts;
  return date.toLocaleString('es-PE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
};

export const SystemLogs = () => {
  const { organizationId } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), searchTerm ? 350 : 0);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch]);

  const params = useMemo(
    () => ({ search: debouncedSearch || undefined, page: currentPage, pageSize }),
    [debouncedSearch, currentPage]
  );

  const logsQuery = useQuery({
    queryKey: queryKeys.users.auditLogs(organizationId, params),
    queryFn: async () => {
      const data = await getAuditLogs(params);
      const items = Array.isArray(data?.logs) ? data.logs : [];
      return {
        total: data?.total ?? items.length,
        logs: items.map((l: any) => {
          const action = String(l.action || 'OTHER').toUpperCase();
          const level: SystemLog['level'] = action.includes('DELETE') ? 'warning' : 'info';
          return {
            id: l.id || `${l.created_at}-${Math.random()}`,
            timestamp: formatTimestamp(l.created_at),
            level,
            service: l.resource_type || 'system',
            message: `${ACTION_LABELS[action] || action} · ${l.user_email || 'system'}`,
            details: l.details || l.ip || '-',
          };
        }),
      };
    },
    placeholderData: (prev) => prev,
  });

  const logs = logsQuery.data?.logs || [];
  const total = logsQuery.data?.total ?? 0;
  const loading = logsQuery.isLoading;
  const loadError = logsQuery.isError
    ? ((logsQuery.error as any)?.response?.data?.error || 'No se pudieron cargar los logs de auditoría')
    : null;
  const fetchLogs = () => logsQuery.refetch();

  const columns = [
    { key: 'timestamp', header: 'Fecha/Hora' },
    {
      key: 'level',
      header: 'Nivel',
      render: (value: string) => {
        const config: Record<string, { variant: 'warning' | 'info'; icon: any }> = {
          warning: { variant: 'warning', icon: AlertTriangle },
          info: { variant: 'info', icon: Info },
        };
        const { variant, icon: Icon } = config[value] || config.info;
        return (
          <Badge variant={variant} size="sm" icon={<Icon className="w-3 h-3" />}>
            {value}
          </Badge>
        );
      }
    },
    { key: 'service', header: 'Servicio' },
    { key: 'message', header: 'Mensaje' },
    { key: 'details', header: 'Detalles', render: (value: string) => value.length > 40 ? value.substring(0, 40) + '...' : value },
  ];

  if (loading && logs.length === 0) return <PageLoader sectionName="Logs del Sistema" />;

  return (
    <PageContainer>
      <PageHeader title="Logs del Sistema" description="Actividad y cambios registrados en la plataforma." action={<CountBadge count={total} label="Registros" />} />
      <PageBody>
        <TableCard>
          {loadError ? (
            <ErrorState message={loadError} onRetry={fetchLogs} />
          ) : logs.length === 0 && !loading ? (
            <EmptyState icon={ScrollText} title="Sin registros" description="No hay eventos de auditoría para mostrar." />
          ) : (
            <>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <SearchBar
                    placeholder="Buscar logs..."
                    value={searchTerm}
                    onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                    className="w-full sm:max-w-sm"
                  />
                <button type="button" onClick={fetchLogs} disabled={logsQuery.isFetching} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700" aria-label="Actualizar registros">
                  <RefreshCw className={`h-3.5 w-3.5 ${logsQuery.isFetching ? 'animate-spin' : ''}`} /> Actualizar
                </button>
              </div>
              <DataTable
                data={logs}
                columns={columns}
                pagination={{ currentPage, totalPages: Math.max(1, Math.ceil(total / pageSize)), onPageChange: setCurrentPage }}
              />
            </>
          )}
        </TableCard>
      </PageBody>
    </PageContainer>
  );
};
