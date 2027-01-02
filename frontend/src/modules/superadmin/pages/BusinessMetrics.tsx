import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Building2, CheckCircle2, CircleDollarSign, Users } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { Card } from '../../../components/ui/Card';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { getAdminOrganizations } from '../../../services/domains/admin';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';

const Metric = ({ label, value, detail, icon: Icon }: { label: string; value: string; detail: string; icon: typeof Building2 }) => (
  <Card className="p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><p className={LIST_SECONDARY}>{label}</p><p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p></div>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-500/10 text-accent-600 dark:text-accent-400"><Icon className="h-5 w-5" /></span>
    </div>
  </Card>
);

const formatDate = (value?: string) => value ? new Date(value).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export const BusinessMetrics = () => {
  const { organizationId } = useAuth();
  const organizationsQuery = useQuery({ queryKey: queryKeys.organizations.admin(organizationId), queryFn: getAdminOrganizations, staleTime: 30_000 });
  const organizations = Array.isArray(organizationsQuery.data) ? organizationsQuery.data : [];
  const metrics = useMemo(() => {
    const active = organizations.filter((org: any) => String(org.status || '').toLowerCase() === 'active').length;
    const users = organizations.reduce((sum: number, org: any) => sum + Number(org.userCount || 0), 0);
    const plans = organizations.reduce((counts: Record<string, number>, org: any) => {
      const plan = String(org.plan || 'Sin plan').toLowerCase(); counts[plan] = (counts[plan] || 0) + 1; return counts;
    }, {});
    const recent = [...organizations].sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()).slice(0, 6);
    return { active, users, plans, recent };
  }, [organizations]);

  return <PageContainer>
    <PageHeader title="Métricas del negocio" description="Actividad de organizaciones y usuarios de la plataforma." actions={<Link to="/superadmin/companies" className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"><Building2 className="h-4 w-4" /> Ver empresas <ArrowRight className="h-3.5 w-3.5" /></Link>} />
    <PageBody>
      {organizationsQuery.isLoading ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map(item => <div key={item} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800" />)}</div> : organizationsQuery.isError ? <ErrorState title="No se pudieron cargar las métricas" message="Revisa tu conexión e inténtalo de nuevo." onRetry={() => void organizationsQuery.refetch()} /> : <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Metric label="Organizaciones registradas" value={String(organizations.length)} detail="Total de espacios de trabajo" icon={Building2} />
          <Metric label="Organizaciones activas" value={String(metrics.active)} detail="Con estado activo en la plataforma" icon={CheckCircle2} />
          <Metric label="Usuarios asociados" value={String(metrics.users)} detail="Suma de usuarios por organización" icon={Users} />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Card className="p-4 sm:p-5"><div className="mb-4 flex items-center gap-2"><BarChart3 className="h-4 w-4 text-accent-600" /><h2 className="text-sm font-semibold text-slate-900 dark:text-white">Organizaciones por plan</h2></div>{Object.keys(metrics.plans).length ? <div className="space-y-3">{Object.entries(metrics.plans).sort(([a], [b]) => a.localeCompare(b)).map(([plan, count]) => <div key={plan} className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2 last:border-0 dark:border-slate-700"><span className="text-sm capitalize text-slate-600 dark:text-slate-300">{plan}</span><span className={LIST_PRIMARY}>{count}</span></div>)}</div> : <p className={LIST_SECONDARY}>Aún no hay organizaciones registradas.</p>}</Card>
          <Card className="overflow-hidden"><div className="flex items-center gap-2 px-4 pb-3 pt-4 sm:px-5"><Building2 className="h-4 w-4 text-accent-600" /><h2 className="text-sm font-semibold text-slate-900 dark:text-white">Altas recientes</h2></div>{metrics.recent.length ? <div className="divide-y divide-slate-100 dark:divide-slate-700">{metrics.recent.map((org: any) => <div key={org.id} className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5"><div className="min-w-0"><p className={`${LIST_PRIMARY} truncate`}>{org.name || 'Organización sin nombre'}</p><p className={LIST_SECONDARY}>{Number(org.userCount || 0)} usuarios · {String(org.plan || 'sin plan')}</p></div><span className="shrink-0 text-xs text-slate-500">{formatDate(org.created_at)}</span></div>)}</div> : <p className="px-5 pb-5 text-sm text-slate-500">Todavía no hay registros.</p>}</Card>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50"><CircleDollarSign className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" /><p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">Estos indicadores salen del registro actual de organizaciones. No mostramos MRR ni ingresos: el sistema aún no ofrece una fuente consolidada de pagos y suscripciones para calcularlos con precisión.</p></div>
      </div>}
    </PageBody>
  </PageContainer>;
};
