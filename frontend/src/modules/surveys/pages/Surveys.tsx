import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star, MessageSquareHeart, Users, TrendingUp } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Select } from '../../../components/ui/Select';
import { LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY, LIST_CELL } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { listSurveys, getCsatStats, CsatSurvey } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente', responded: 'Respondida', expired: 'Expirada', disabled: 'Deshabilitada',
};
const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'default'> = {
  pending: 'warning', responded: 'success', expired: 'default', disabled: 'danger',
};

const fmtDate = (v?: string | null) =>
  v ? new Date(v).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const Stars = ({ rating }: { rating: number | null }) => (
  <span className="inline-flex items-center gap-0.5">
    {[1, 2, 3, 4, 5].map((s) => (
      <Star key={s} className={`h-3.5 w-3.5 ${rating != null && s <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'}`} />
    ))}
  </span>
);

export function Surveys() {
  const { organizationId } = useAuth();
  const [status, setStatus] = useState('');
  const [days, setDays] = useState(30);

  const statsQuery = useQuery({
    queryKey: queryKeys.surveys.stats(organizationId, days),
    queryFn: () => getCsatStats(days),
    enabled: !!organizationId,
    refetchInterval: 60_000,
  });

  const listQuery = useQuery({
    queryKey: queryKeys.surveys.list(organizationId, { status: status || undefined, limit: 100 }),
    queryFn: () => listSurveys({ status: status || undefined, limit: 100 }),
    enabled: !!organizationId,
  });

  const stats = statsQuery.data;
  const surveys = listQuery.data?.surveys || [];
  const unavailable = stats?.unavailable || listQuery.data?.unavailable;

  return (
    <PageContainer>
      <PageHeader
        title="Encuestas CSAT"
        description="Satisfacción del cliente tras resolver conversaciones"
      />
      <PageBody>
        {statsQuery.isLoading || listQuery.isLoading ? (
          <PageLoader sectionName="Encuestas" />
        ) : statsQuery.isError || listQuery.isError ? (
          <ErrorState message="No pudimos cargar las encuestas" onRetry={() => { void statsQuery.refetch(); void listQuery.refetch(); }} />
        ) : unavailable ? (
          <EmptyState
            icon={MessageSquareHeart}
            title="Encuestas no disponibles"
            description="La migración de encuestas CSAT aún no está aplicada en esta organización."
          />
        ) : (
          <div className="space-y-6">
            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-4">
                <p className={LIST_SECONDARY}>Calificación promedio</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                  {stats?.avgRating != null ? `${stats.avgRating} / 5` : '—'}
                </p>
              </Card>
              <Card className="p-4">
                <p className={LIST_SECONDARY}>Respuestas</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                  {stats?.responded ?? 0}
                  <span className="text-sm font-normal text-slate-400"> / {stats?.total ?? 0}</span>
                </p>
              </Card>
              <Card className="p-4">
                <p className={LIST_SECONDARY}>Pendientes</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{stats?.pending ?? 0}</p>
              </Card>
              <Card className="p-4">
                <p className={LIST_SECONDARY}>Tasa de respuesta</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                  {stats && stats.total > 0 ? `${Math.round((stats.responded / stats.total) * 100)}%` : '—'}
                </p>
              </Card>
            </div>

            {/* Distribución + mejores agentes */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="p-5">
                <h3 className={`flex items-center gap-2 ${LIST_HEADER}`}>
                  <TrendingUp className="h-4 w-4" /> Distribución ({days} días)
                </h3>
                <div className="mt-4 space-y-2">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = stats?.distribution?.[String(star)] ?? 0;
                    const max = Math.max(1, ...Object.values(stats?.distribution ?? {}).map(Number));
                    return (
                      <div key={star} className="flex items-center gap-3">
                        <span className="text-xs text-slate-500 w-8">{star}★</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-amber-400"
                            style={{ width: `${(count / max) * 100}%` }}
                          />
                        </div>
                        <span className={`w-8 text-right ${LIST_SECONDARY}`}>{count}</span>
                      </div>
                    );
                  })}
                </div>
              </Card>

              <Card className="p-5">
                <h3 className={`flex items-center gap-2 ${LIST_HEADER}`}>
                  <Users className="h-4 w-4" /> Rendimiento por agente
                </h3>
                <div className="mt-4 space-y-3">
                  {(stats?.byAgent?.length ?? 0) === 0 && (
                    <p className={`py-6 text-center ${LIST_SECONDARY}`}>Sin respuestas todavía</p>
                  )}
                  {stats?.byAgent?.slice(0, 8).map((a) => (
                    <div key={a.agentId} className="flex items-center justify-between">
                      <div>
                        <p className={LIST_PRIMARY}>{a.agentId === 'unassigned' ? 'Sin asignar' : a.agentId}</p>
                        <p className={LIST_SECONDARY}>{a.responses} respuestas</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Stars rating={Math.round(a.avgRating)} />
                        <span className={`font-semibold ${LIST_CELL}`}>{a.avgRating}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            {/* Listado */}
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
                <h3 className={LIST_HEADER}>Encuestas</h3>
                <div className="flex items-center gap-2">
                  <Select
                    value={String(days)}
                    onChange={(e) => setDays(Number(e.target.value))}
                    options={[
                      { value: '7', label: '7 días' },
                      { value: '30', label: '30 días' },
                      { value: '90', label: '90 días' },
                    ]}
                    className="!h-8 !w-28 text-xs"
                  />
                  <Select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    options={[
                      { value: '', label: 'Todos los estados' },
                      { value: 'pending', label: 'Pendientes' },
                      { value: 'responded', label: 'Respondidas' },
                      { value: 'expired', label: 'Expiradas' },
                    ]}
                    className="!h-8 !w-40 text-xs"
                  />
                </div>
              </div>
              {surveys.length === 0 ? (
                <div className="p-8">
                  <EmptyState
                    icon={Star}
                    title="Sin encuestas"
                    description="Las encuestas se generan automáticamente al cerrar una conversación."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800">
                        <th className={`text-left px-5 py-3 ${LIST_HEADER}`}>Cliente</th>
                        <th className={`text-left px-5 py-3 ${LIST_HEADER}`}>Agente</th>
                        <th className={`text-left px-5 py-3 ${LIST_HEADER}`}>Calificación</th>
                        <th className={`text-left px-5 py-3 ${LIST_HEADER}`}>Comentario</th>
                        <th className={`text-left px-5 py-3 ${LIST_HEADER}`}>Estado</th>
                        <th className={`text-left px-5 py-3 ${LIST_HEADER}`}>Fecha</th>
                      </tr>
                    </thead>
                    <tbody>
                      {surveys.map((s: CsatSurvey) => (
                        <tr key={s.id} className="border-b border-slate-50 dark:border-slate-800/60 last:border-0 hover:bg-slate-50/60 dark:hover:bg-white/[0.02]">
                          <td className="px-5 py-3">
                            <p className={LIST_PRIMARY}>{s.contact?.profile_name || s.contact?.phone_number || '—'}</p>
                            {s.channel && <p className={LIST_SECONDARY}>{s.channel}</p>}
                          </td>
                          <td className="px-5 py-3">
                            <p className={LIST_CELL}>{s.agent?.name || s.agent?.email || '—'}</p>
                          </td>
                          <td className="px-5 py-3">
                            {s.rating != null ? <Stars rating={s.rating} /> : <span className={LIST_SECONDARY}>—</span>}
                          </td>
                          <td className="px-5 py-3 max-w-[240px]">
                            <p className={`${LIST_SECONDARY} truncate`} title={s.comment || ''}>{s.comment || '—'}</p>
                          </td>
                          <td className="px-5 py-3">
                            <Badge variant={STATUS_VARIANTS[s.status] || 'default'}>
                              {STATUS_LABELS[s.status] || s.status}
                            </Badge>
                          </td>
                          <td className="px-5 py-3">
                            <p className={LIST_SECONDARY}>{fmtDate(s.responded_at || s.created_at)}</p>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}
      </PageBody>
    </PageContainer>
  );
}

export default Surveys;
