import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Users, MessageSquare, Activity, Box, Zap, ChevronRight, UserPlus, Share2, AlertCircle, LayoutDashboard, Play, ShoppingCart, FileText, Target, Wallet, Calendar, Gift, BellRing, CheckCircle2 } from 'lucide-react';
import { getAnalytics, getDashboardAnalytics, getCrmDashboard, getLeadSummary, getOrders, getQuotes, getPromotions, getCalendarEvents, getReminders } from '../../../services/api';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { queryKeys } from '../../../services/queryKeys';
import { getOrganizationInvitations, getOrganizationMembers } from '../../../services/api';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger } from 'react-icons/fa';
import { SiTiktok } from 'react-icons/si';

import { MetricCard } from '../components/MetricCard';
import { AIInsights } from '../components/AIInsights';
import { ActivityTimeline } from '../components/ActivityTimeline';
import { MainChart } from '../components/MainChart';
import { DashboardCard } from '../components/DashboardCard';
import { WorkspaceSetupChecklist } from '../components/WorkspaceSetupChecklist';

const formatCurrency = (value: number) =>
  value.toLocaleString('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 });

export const Dashboard = () => {
  const navigate = useNavigate();
  const { organizationId } = useAuth();
  const { can } = usePermissions();
  const { connections } = useConnections();
  const canInviteTeam = can('team.manage') && can('team.read');
  const [selectedTimeRange, setSelectedTimeRange] = useState('7d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showCustomRange, setShowCustomRange] = useState(false);

  // Analytics legado (mensajes de hoy)
  const analyticsQuery = useQuery({
    queryKey: queryKeys.dashboard.legacy(organizationId),
    queryFn: () => getAnalytics().catch(() => null),
    staleTime: 60_000,
  });
  const messagesToday = (() => {
    const analytics = analyticsQuery.data;
    if (!analytics) return 0;
    const isConnected = analytics?.whatsapp?.connected || false;
    return isConnected ? (analytics.stats?.whatsappMessagesToday || 0) : (analytics.stats?.messagesToday || 0);
  })();

  // Métricas CRM
  const crmQuery = useQuery({
    queryKey: queryKeys.dashboard.crm(organizationId),
    queryFn: getCrmDashboard,
    enabled: can('crm.read') && !!organizationId,
    staleTime: 60_000,
  });
  const leadSummaryQuery = useQuery({
    queryKey: queryKeys.crm.leadSummary(organizationId),
    queryFn: getLeadSummary,
    enabled: can('leads.read') && !!organizationId,
    staleTime: 60_000,
  });
  const crm = {
    totalClients: crmQuery.data?.totalClients || 0,
    totalDeals: crmQuery.data?.totalDeals || 0,
    openDeals: crmQuery.data?.openDeals || 0,
    pipelineValue: crmQuery.data?.pipelineValue || 0,
    wonDeals: crmQuery.data?.wonDeals || 0,
    wonValue: crmQuery.data?.wonValue || 0,
  };

  const teamSetupQuery = useQuery({
    queryKey: ['dashboard', organizationId, 'team-setup'],
    queryFn: async () => {
      const [members, invitations] = await Promise.all([getOrganizationMembers(), getOrganizationInvitations()]);
      return (Array.isArray(members) && members.length > 1) ||
        (Array.isArray(invitations) && invitations.some((invitation: any) => invitation.status === 'pending'));
    },
    enabled: canInviteTeam && !!organizationId,
    staleTime: 60_000,
  });

  // Conteos de módulos (una sola query compuesta)
  const modulesQuery = useQuery({
    queryKey: queryKeys.dashboard.modules(organizationId),
    queryFn: async () => {
      const [orders, quotes, promotions, events, reminders] = await Promise.all([
        getOrders().catch(() => []),
        getQuotes().catch(() => []),
        getPromotions().catch(() => []),
        getCalendarEvents().catch(() => []),
        getReminders().catch(() => [])
      ]);
      return {
        orders: (orders || []).length,
        quotes: (quotes || []).length,
        promotions: (promotions || []).length,
        events: (events || []).filter((ev: any) => new Date(ev.event_date).getTime() >= new Date().setHours(0, 0, 0, 0)).length,
        reminders: (reminders || []).length,
      };
    },
    staleTime: 60_000,
  });
  const moduleCounts = modulesQuery.data || { orders: 0, quotes: 0, promotions: 0, events: 0, reminders: 0 };

  // Gráfico + stats del rango seleccionado. refetchInterval mantiene los
  // AI Insights frescos (equivale al polling de 60s anterior).
  const rangeQuery = useQuery({
    queryKey: queryKeys.dashboard.analytics(organizationId, selectedTimeRange),
    queryFn: () => getDashboardAnalytics(selectedTimeRange),
    refetchInterval: 60_000,
  });
  const dash = rangeQuery.data;
  const messagesData = dash?.chart || [];
  const sparklines = dash?.sparklines || {};
  const dashboardStats = dash?.stats || {
    totalMessages: 0, messageTrend: 0, totalContacts: 0, contactTrend: 0,
    openConversations: 0, activeFlows: 0, completionRate: 0, avgResponseTime: 0,
  };
  const dashboardActivity = dash?.activity || [];
  const dashboardInsights = dash?.insights || [];
  const chartLoading = rangeQuery.isLoading;

  const platformData = [
    { id: 'whatsapp', name: 'WhatsApp', icon: FaWhatsapp, color: 'text-emerald-500', route: '/whatsapp-qr' },
    { id: 'instagram', name: 'Instagram', icon: FaInstagram, color: 'text-pink-500', route: '/instagram-config' },
    { id: 'tiktok', name: 'TikTok', icon: SiTiktok, color: 'text-slate-900 dark:text-white', route: '/tiktok-config' },
    { id: 'telegram', name: 'Telegram', icon: FaTelegram, color: 'text-blue-500', route: '/telegram-config' },
    { id: 'messenger', name: 'Messenger', icon: FaFacebookMessenger, color: 'text-blue-600', route: '/facebook-config' }
  ];

  const handleRangeChange = (range: string) => {
    setSelectedTimeRange(range);
    setShowCustomRange(range === 'custom');
  };

  const loading = analyticsQuery.isLoading || crmQuery.isLoading || leadSummaryQuery.isLoading || modulesQuery.isLoading || rangeQuery.isLoading;
  if (loading) return <PageLoader sectionName="Dashboard" />;
  if (rangeQuery.isError) return (
    <PageContainer>
      <PageHeader title="Dashboard" description="Este es el resumen de actividad y rendimiento de tu espacio de trabajo." icon={LayoutDashboard} />
      <PageBody><ErrorState message="No se pudo cargar el resumen del dashboard." onRetry={() => { void rangeQuery.refetch(); }} /></PageBody>
    </PageContainer>
  );

  const connectedChannels = connections.filter(c => c.status === 'connected').length;
  const quickActions = [
    { name: 'Nuevo Cliente', path: '/clients', icon: UserPlus, color: 'text-primary-500' },
    { name: 'Nueva Cotización', path: '/cotizaciones', icon: FileText, color: 'text-violet-500' },
    { name: 'Nuevo Pedido', path: '/orders', icon: ShoppingCart, color: 'text-emerald-500' },
    { name: 'Crear Promoción', path: '/promotions', icon: Gift, color: 'text-pink-500' },
    { name: 'Agendar Evento', path: '/calendar', icon: Calendar, color: 'text-amber-500' },
    { name: 'Ver Analíticas', path: '/analytics', icon: Activity, color: 'text-sky-500' },
  ];

  return (
    <PageContainer>
      <PageBody>
        <div className="space-y-5">
          <section className="relative isolate overflow-hidden rounded-xl border border-slate-800 bg-[#0b1d2a] text-white shadow-sm dark:border-slate-700" aria-label="Resumen del espacio de trabajo">
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_45%,rgba(17,120,103,.36),transparent_42%),linear-gradient(115deg,#0b1d2a,#112c3a)]" />
            <div className="relative flex min-h-[150px] flex-col justify-between gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-7">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-emerald-200/80">SparkBot · Resumen operativo</p>
                <h2 className="mt-2 max-w-xl text-xl font-semibold leading-tight tracking-tight sm:text-2xl">Todo tu CRM, conectado.</h2>
                <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-slate-300 sm:text-sm">
                  Revisa clientes, conversaciones y resultados desde un mismo lugar.
                </p>
                <div className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-slate-200">
                  <span className={`h-2 w-2 rounded-full ${connectedChannels ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  {connectedChannels ? `${connectedChannels} canal${connectedChannels === 1 ? '' : 'es'} conectado${connectedChannels === 1 ? '' : 's'}` : 'Conecta tu primer canal para comenzar'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => navigate('/analytics')}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Activity className="h-4 w-4" /> Ver analíticas
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/flow-manager')}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 bg-accent-500 px-3 text-sm font-semibold text-black transition-colors hover:bg-accent-600"
                >
                  <Play className="h-4 w-4" /> Crear automatización
                </button>
              </div>
            </div>
          </section>

          {/* KPIs Grid */}
          <div data-tour="dashboard-kpis" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5 gap-5">
            <MetricCard
              title="Clientes"
              value={dashboardStats.totalContacts.toLocaleString()}
              icon={<Users className="w-5 h-5" />}
              sparkline={sparklines.contacts || [0]}
              delay={0.1}
            />
            <MetricCard
              title="Leads activos"
              value={can('leads.read') ? (leadSummaryQuery.isError ? '—' : (leadSummaryQuery.data?.active || 0).toLocaleString()) : '—'}
              description={can('leads.read') ? (leadSummaryQuery.isError ? 'No se pudieron cargar los datos.' : `${leadSummaryQuery.data?.converted || 0} convertidos · ${leadSummaryQuery.data?.conversionRate || 0}% de conversión histórica.`) : 'Sin permiso para ver Leads.'}
              icon={<Target className="w-5 h-5" />}
              delay={0.2}
            />
            <MetricCard
              title="Mensajes"
              value={dashboardStats.totalMessages.toLocaleString()}
              icon={<MessageSquare className="w-5 h-5" />}
              trend={{ value: dashboardStats.messageTrend, label: 'vs período anterior', direction: dashboardStats.messageTrend > 0 ? 'up' : dashboardStats.messageTrend < 0 ? 'down' : 'neutral' }}
              sparkline={sparklines.messages || [0]}
              delay={0.3}
            />
            <MetricCard
              title="Valor del pipeline"
              value={can('crm.read') ? (crmQuery.isError ? '—' : formatCurrency(crm.pipelineValue)) : '—'}
              description={can('crm.read') ? (crmQuery.isError ? 'No se pudieron cargar los datos.' : `${crm.openDeals} oportunidades abiertas; suma estimada, sin gasto en mensajes.`) : 'Sin permiso para ver el pipeline.'}
              icon={<Wallet className="w-5 h-5" />}
              delay={0.4}
            />
            <MetricCard
              title="Ventas ganadas"
              value={can('crm.read') ? (crmQuery.isError ? '—' : formatCurrency(crm.wonValue)) : '—'}
              description={can('crm.read') ? (crmQuery.isError ? 'No se pudieron cargar los datos.' : `${crm.wonDeals} oportunidades marcadas como ganadas.`) : 'Sin permiso para ver el CRM.'}
              icon={<CheckCircle2 className="w-5 h-5" />}
              delay={0.5}
            />
          </div>

          {can('crm.read') && crmQuery.isError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
              <span>No se pudieron cargar las métricas del pipeline. Los guiones indican datos no disponibles, no un valor de cero.</span>
              <button type="button" onClick={() => { void crmQuery.refetch(); }} className="font-semibold underline underline-offset-2">Reintentar</button>
            </div>
          )}
          {can('leads.read') && leadSummaryQuery.isError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
              <span>No se pudo cargar el resumen de Leads. La cifra no disponible no se muestra como cero.</span>
              <button type="button" onClick={() => { void leadSummaryQuery.refetch(); }} className="font-semibold underline underline-offset-2">Reintentar</button>
            </div>
          )}

          <WorkspaceSetupChecklist
            connectedChannels={connectedChannels}
            clients={crm.totalClients}
            opportunities={crm.totalDeals}
            canInviteTeam={canInviteTeam && teamSetupQuery.data !== undefined}
            teamReady={teamSetupQuery.data || false}
            onNavigate={navigate}
          />

          {/* Main Chart */}
          <div data-tour="dashboard-chart">
            <MainChart
              data={messagesData}
              loading={chartLoading}
              selectedRange={selectedTimeRange}
              onRangeChange={handleRangeChange}
              showCustomRange={showCustomRange}
              startDate={startDate}
              endDate={endDate}
              onStartDateChange={setStartDate}
              onEndDateChange={setEndDate}
            />
          </div>

          {/* Insights + Activity */}
          <div data-tour="dashboard-insights" className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <AIInsights insights={dashboardInsights} />
            <ActivityTimeline activities={dashboardActivity} />
          </div>

          {/* Bottom Grids */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Canales */}
            <DashboardCard data-tour="dashboard-channels" title="Estado de Canales" icon={<Box className="w-4 h-4" />}>
              <div className="space-y-3 mt-4">
                {platformData.map((platform) => {
                  const connection = connections.find(c => c.platform_type === platform.id);
                  const isConnected = connection?.status === 'connected';
                  const PlatformIcon = platform.icon;
                  return (
                    <div
                      key={platform.id}
                      onClick={() => navigate(platform.route)}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-slate-800/20 hover:border-slate-300 dark:hover:border-white/10 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`p-2 bg-white dark:bg-[#1a1a1a] rounded-lg border border-slate-100 dark:border-white/5 ${platform.color}`}>
                          <PlatformIcon size={18} />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white leading-none">{platform.name}</p>
                          <p className="text-xs font-medium text-slate-500 mt-1">{isConnected ? 'Conectado' : 'Desconectado'}</p>
                        </div>
                      </div>
                      <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-slate-300 dark:bg-slate-700'}`} />
                    </div>
                  );
                })}
              </div>
            </DashboardCard>

            {/* Quick Actions */}
            <DashboardCard data-tour="dashboard-quick-actions" title="Acciones Rápidas" icon={<Zap className="w-4 h-4" />}>
              <div className="grid grid-cols-2 gap-3 mt-4">
                {quickActions.map(action => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.name}
                      onClick={() => navigate(action.path)}
                      className="flex flex-col items-start gap-2 p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-white/5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left group"
                    >
                      <Icon className={`w-4 h-4 ${action.color}`} />
                      <span className="text-sm font-semibold text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white transition-colors">{action.name}</span>
                    </button>
                  );
                })}
              </div>
            </DashboardCard>

            {/* Resumen de Módulos */}
            <DashboardCard title="Resumen de Módulos" icon={<Activity className="w-4 h-4" />}>
              <div className="mt-4 space-y-2.5">
                {[
                  { name: 'Cotizaciones', count: moduleCounts.quotes, path: '/cotizaciones', icon: FileText, color: 'text-violet-500', bg: 'bg-violet-500/10' },
                  { name: 'Pedidos', count: moduleCounts.orders, path: '/orders', icon: ShoppingCart, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
                  { name: 'Promociones', count: moduleCounts.promotions, path: '/promotions', icon: Gift, color: 'text-pink-500', bg: 'bg-pink-500/10' },
                  { name: 'Próximos eventos', count: moduleCounts.events, path: '/calendar', icon: Calendar, color: 'text-amber-500', bg: 'bg-amber-500/10' },
                  { name: 'Recordatorios', count: moduleCounts.reminders, path: '/reminders', icon: BellRing, color: 'text-sky-500', bg: 'bg-sky-500/10' },
                ].map(item => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.name}
                      onClick={() => navigate(item.path)}
                      className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-slate-800/20 hover:border-slate-300 dark:hover:border-white/10 transition-colors group"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${item.bg} ${item.color}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white transition-colors">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{item.count}</span>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </DashboardCard>
          </div>

        </div>
      </PageBody>
    </PageContainer>
  );
};
