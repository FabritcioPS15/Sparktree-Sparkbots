import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Contact,
  CreditCard,
  Database,
  Globe,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { checkLimits, getUsage } from '../../../services/api';

type MetricKey =
  | 'messages'
  | 'channels'
  | 'contacts'
  | 'users'
  | 'workflows'
  | 'aiTokens'
  | 'apiCalls'
  | 'storageGb';

type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info';

interface UsageState {
  current: number;
  limit: number;
  percentage: number;
  exceeded: boolean;
  unlimited: boolean;
}

interface OrganizationEntitlement {
  planType: string;
  status: string;
  limits: Record<MetricKey, number>;
  subscriptionId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  usage: Record<MetricKey, UsageState>;
}

interface UsageRecord {
  id: string;
  subscription_id?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  created_at?: string | null;
  metrics: Record<MetricKey, number>;
}

interface MetricDefinition {
  key: MetricKey;
  label: string;
  icon: LucideIcon;
}

const METRICS: MetricDefinition[] = [
  { key: 'messages', label: 'Mensajes', icon: MessageSquare },
  { key: 'channels', label: 'Canales', icon: Globe },
  { key: 'contacts', label: 'Contactos', icon: Contact },
  { key: 'users', label: 'Usuarios', icon: Users },
  { key: 'workflows', label: 'Flujos de trabajo', icon: Workflow },
  { key: 'aiTokens', label: 'Tokens de IA', icon: Sparkles },
  { key: 'apiCalls', label: 'Llamadas a la API', icon: BarChart3 },
  { key: 'storageGb', label: 'Almacenamiento', icon: Database },
];

const PLAN_LABELS: Record<string, string> = {
  free: 'Gratis',
  starter: 'Starter',
  professional: 'Profesional',
  enterprise: 'Empresa',
};

const numberFormatter = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 });
const storageFormatter = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const formatMetric = (value: number, key: MetricKey) =>
  key === 'storageGb'
    ? `${storageFormatter.format(value)} GB`
    : numberFormatter.format(value);

const formatDate = (value?: string | null) => {
  if (!value) return 'No disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No disponible' : dateFormatter.format(date);
};

const formatDateTime = (value?: string | null) => {
  if (!value) return 'Fecha no disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Fecha no disponible' : dateTimeFormatter.format(date);
};

const getStatusPresentation = (status: string): { label: string; variant: BadgeVariant } => {
  switch (status) {
    case 'active':
      return { label: 'Activo', variant: 'success' };
    case 'trialing':
      return { label: 'En prueba', variant: 'info' };
    case 'past_due':
      return { label: 'Pago pendiente', variant: 'warning' };
    case 'cancelled':
      return { label: 'Cancelado', variant: 'danger' };
    case 'unpaid':
      return { label: 'Sin pago', variant: 'danger' };
    case 'fallback':
      return { label: 'Plan de respaldo', variant: 'default' };
    case 'none':
      return { label: 'Sin suscripción', variant: 'default' };
    case 'expired':
      return { label: 'Vencido', variant: 'warning' };
    case 'inactive':
      return { label: 'Inactivo', variant: 'default' };
    default:
      return { label: 'Estado no reconocido', variant: 'default' };
  }
};

const getProgressColor = (state: UsageState) => {
  if (state.exceeded) return 'bg-rose-500';
  if (state.percentage >= 80) return 'bg-amber-500';
  return 'bg-blue-600 dark:bg-blue-500';
};

export const Usage = () => {
  const { organizationId } = useAuth();
  const [entitlement, setEntitlement] = useState<OrganizationEntitlement | null>(null);
  const [usageRecords, setUsageRecords] = useState<UsageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const fetchUsage = async () => {
      setLoading(true);
      setError(null);
      setEntitlement(null);
      setUsageRecords([]);

      if (!organizationId) {
        setLoading(false);
        setError('No se pudo identificar la organización. Vuelve a iniciar sesión.');
        return;
      }

      try {
        const [usageData, entitlementData] = await Promise.all([
          getUsage(organizationId),
          checkLimits(organizationId),
        ]);

        if (!Array.isArray(usageData)) {
          throw new Error('La API devolvió un formato de uso inválido');
        }
        if (!entitlementData || typeof entitlementData !== 'object' || !entitlementData.usage || !entitlementData.limits) {
          throw new Error('La API devolvió un formato de límites inválido');
        }
        if (cancelled) return;

        setUsageRecords(usageData as UsageRecord[]);
        setEntitlement(entitlementData as OrganizationEntitlement);
      } catch {
        if (!cancelled) {
          setError('No se pudo cargar el uso y los límites. Inténtalo de nuevo.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchUsage();
    return () => { cancelled = true; };
  }, [organizationId, refreshKey]);

  const exceededCount = entitlement
    ? Object.values(entitlement.usage).filter((state) => state.exceeded).length
    : 0;
  const recentRecords = usageRecords.slice(0, 5);
  const status = entitlement ? getStatusPresentation(entitlement.status) : null;

  return (
    <PageContainer>
      <PageHeader
        title="Uso y"
        highlight="Facturación"
        description="Consulta el consumo real, los límites y el estado de tu suscripción."
        icon={BarChart3}
        action={
          <HeaderButton
            onClick={() => setRefreshKey((value) => value + 1)}
            disabled={loading || !organizationId}
            icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />}
          >
            Actualizar
          </HeaderButton>
        }
      />
      <PageBody>
        {loading ? (
          <PageLoader sectionName="Uso y facturación" />
        ) : error ? (
          <Card role="alert" className="flex flex-col items-center justify-center gap-4 py-12 text-center">
            <div className="p-3 bg-rose-500/10 rounded-xl">
              <AlertTriangle className="w-6 h-6 text-rose-500" />
            </div>
            <div className="max-w-md space-y-1">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">No se pudo cargar la información</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">{error}</p>
            </div>
            {organizationId && (
              <HeaderButton
                onClick={() => setRefreshKey((value) => value + 1)}
                icon={<RefreshCw className="w-4 h-4" />}
              >
                Reintentar
              </HeaderButton>
            )}
          </Card>
        ) : entitlement && status ? (
          <div className="space-y-6">
            <Card>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2.5 bg-blue-50 dark:bg-blue-500/10 rounded-xl shrink-0">
                    <CreditCard className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0">
                    <p className={LIST_HEADER}>Suscripción actual</p>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                      Plan {PLAN_LABELS[entitlement.planType] || entitlement.planType}
                    </h2>
                  </div>
                </div>
                <Badge variant={status.variant} dot className="self-start sm:self-auto">
                  {status.label}
                </Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5 pt-5 border-t border-slate-200 dark:border-slate-700">
                <div>
                  <p className={LIST_HEADER}>Período actual</p>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                    {formatDate(entitlement.currentPeriodStart)} — {formatDate(entitlement.currentPeriodEnd)}
                  </p>
                </div>
                <div>
                  <p className={LIST_HEADER}>Estado de los límites</p>
                  <p className={`mt-1 text-sm font-medium ${exceededCount > 0 ? 'text-rose-500' : 'text-slate-700 dark:text-slate-300'}`}>
                    {exceededCount > 0
                      ? `${exceededCount} ${exceededCount === 1 ? 'límite excedido' : 'límites excedidos'}`
                      : 'Todos dentro de los límites'}
                  </p>
                </div>
              </div>
            </Card>

            <section aria-labelledby="current-usage-title">
              <div className="mb-4">
                <h2 id="current-usage-title" className="text-lg font-semibold text-slate-900 dark:text-white">
                  Consumo del período actual
                </h2>
                <p className={LIST_SECONDARY}>Métricas normalizadas y límites informados por la API.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {METRICS.map((metric) => {
                  const Icon = metric.icon;
                  const state = entitlement.usage[metric.key];
                  const progress = Math.min(100, Math.max(0, state.percentage));

                  return (
                    <Card key={metric.key} className="flex flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="p-2 bg-blue-50 dark:bg-blue-500/10 rounded-lg shrink-0">
                            <Icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                          </div>
                          <div className="min-w-0">
                            <p className={LIST_HEADER}>{metric.label}</p>
                            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 break-words">
                              {formatMetric(state.current, metric.key)}
                            </p>
                          </div>
                        </div>
                        {state.exceeded && <Badge variant="danger" size="xs">Excedido</Badge>}
                      </div>
                      <div className="mt-5">
                        <div
                          className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2 overflow-hidden"
                          role={state.unlimited ? undefined : 'progressbar'}
                          aria-label={state.unlimited ? undefined : `${metric.label}: ${state.percentage}% utilizado`}
                          aria-valuemin={state.unlimited ? undefined : 0}
                          aria-valuemax={state.unlimited ? undefined : 100}
                          aria-valuenow={state.unlimited ? undefined : progress}
                        >
                          {!state.unlimited && (
                            <div
                              className={`${getProgressColor(state)} h-2 rounded-full transition-all`}
                              style={{ width: `${progress}%` }}
                            />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                          <span className={LIST_SECONDARY}>
                            {state.unlimited ? 'Límite ilimitado' : `de ${formatMetric(state.limit, metric.key)}`}
                          </span>
                          <span className={`${LIST_SECONDARY} ${state.exceeded ? 'text-rose-500' : ''}`}>
                            {state.unlimited ? 'Sin límite de plan' : `${state.percentage}% utilizado`}
                          </span>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>

            <Card>
              <div className="mb-5">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Registros de uso recientes</h2>
                <p className={LIST_SECONDARY}>Hasta 5 registros devueltos por la API para tu organización.</p>
              </div>
              {recentRecords.length === 0 ? (
                <div className="py-8 text-center">
                  <BarChart3 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Aún no hay registros de uso para esta organización.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                  {recentRecords.map((record) => {
                    const recordedMetrics = METRICS.filter((metric) => record.metrics?.[metric.key] > 0);

                    return (
                      <li key={record.id} className="py-4 first:pt-0 last:pb-0">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                          <div>
                            <p className={LIST_PRIMARY}>{formatDateTime(record.created_at)}</p>
                            <p className={`${LIST_SECONDARY} mt-1`}>
                              Período: {formatDate(record.period_start)} — {formatDate(record.period_end)}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2 lg:justify-end">
                            {recordedMetrics.length === 0 ? (
                              <span className={LIST_SECONDARY}>Registro sin consumo</span>
                            ) : recordedMetrics.map((metric) => (
                              <span
                                key={metric.key}
                                className={`${LIST_SECONDARY} px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800`}
                              >
                                {metric.label}: {formatMetric(record.metrics[metric.key], metric.key)}
                              </span>
                            ))}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        ) : null}
      </PageBody>
    </PageContainer>
  );
};
