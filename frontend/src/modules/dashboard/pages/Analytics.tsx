import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, AreaChart, Area, PieChart, Pie, Cell
} from 'recharts';
import {
  TrendingUp, Users, MessagesSquare, Activity, CheckCircle, BarChart3,
  Clock, Target, ArrowUp, ArrowDown, LayoutGrid
} from 'lucide-react';
import { FaWhatsapp, FaInstagram, FaFacebookMessenger, FaTelegram } from 'react-icons/fa';
import { SiTiktok } from 'react-icons/si';
import { getAnalytics } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Dropdown } from '../../../components/ui/Dropdown';

interface HourlyActivity {
  hora: number;
  ejecuciones?: number;
  dias_activos?: number;
}

interface AnalyticsData {
  interactionsPerDay: { date: string; interacciones: number }[];
  topFlows: any[];
  activeContactsPerDay: { date: string; contactosActivos: number }[];
  weeklySummary: any[];
  dailyFlowSummary: any[];
  hourlyActivity: HourlyActivity[];
  executionOutcomes: { completed: number; failed: number; abandoned: number; started: number };
  leadScoreDistribution: { low: number; medium: number; high: number };
  stats: {
    avgResponseTime: number;
    completionRate: number | null;
    totalUsers: number;
    totalMessages: number;
    totalConversations: number;
    messageTrend: number | null;
  };
}

const generateEmptyData = () => {
  const data = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    data.push({ date: date.toISOString(), value: 0 });
  }
  return data;
};

const fetchAnalyticsData = async (channel: string): Promise<AnalyticsData> => {
  return getAnalytics(channel);
};

const tooltipStyle = {
  backgroundColor: 'rgba(17, 24, 39, 0.95)',
  backdropFilter: 'blur(8px)',
  borderRadius: '12px',
  border: '1px solid rgba(255,255,255,0.1)',
  boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
  color: '#fff',
  fontWeight: 600,
  fontSize: '13px',
  padding: '10px 14px'
};

export const Analytics = () => {
  const { organizationId } = useAuth();
  const [selectedChannel, setSelectedChannel] = useState('all');

  const analyticsQuery = useQuery({
    queryKey: queryKeys.analytics.full(organizationId, selectedChannel),
    queryFn: () => fetchAnalyticsData(selectedChannel),
  });
  const analyticsData = analyticsQuery.data || null;
  const loading = analyticsQuery.isLoading;
  const error = analyticsQuery.isError ? 'No se pudieron cargar las analíticas' : null;

  if (loading) return <PageLoader sectionName="Analíticas" />;

  if (error) {
    return (
      <PageContainer>
        <PageHeader title="Analíticas" description="Descubre patrones y optimiza flujos en tiempo real." icon={BarChart3} />
        <PageBody>
          <ErrorState message={error} onRetry={() => { void analyticsQuery.refetch(); }} />
        </PageBody>
      </PageContainer>
    );
  }

  if (!analyticsData) return null;

  const { interactionsPerDay, activeContactsPerDay, weeklySummary, dailyFlowSummary, hourlyActivity, stats } = analyticsData;
  const safeStats = stats;
  const safeInteractionsPerDay = Array.isArray(interactionsPerDay) ? interactionsPerDay : generateEmptyData().map(item => ({ date: item.date, interacciones: item.value }));
  const safeActiveUsers = Array.isArray(activeContactsPerDay) ? activeContactsPerDay : generateEmptyData().map(item => ({ date: item.date, contactosActivos: item.value }));
  const safeWeeklySummary = Array.isArray(weeklySummary) ? [...weeklySummary].sort((a, b) => a.semana.localeCompare(b.semana)) : [];
  const safeHourlyActivity = Array.isArray(hourlyActivity) ? hourlyActivity : [];
  const safeDailyFlowSummary = Array.isArray(dailyFlowSummary) ? [...dailyFlowSummary].sort((a, b) => a.dia.localeCompare(b.dia)) : [];
  const outcomeData = [
    { key: 'completed', label: 'Completados', value: analyticsData.executionOutcomes?.completed || 0, color: '#10b981' },
    { key: 'failed', label: 'Fallidos', value: analyticsData.executionOutcomes?.failed || 0, color: '#f43f5e' },
    { key: 'abandoned', label: 'Abandonados', value: analyticsData.executionOutcomes?.abandoned || 0, color: '#f59e0b' },
    { key: 'started', label: 'En curso', value: analyticsData.executionOutcomes?.started || 0, color: '#64748b' },
  ];
  const totalFlowStarts = outcomeData.reduce((sum, item) => sum + item.value, 0);
  const leadScoreData = [
    { label: 'Bajo · 0–59', leads: analyticsData.leadScoreDistribution?.low || 0, color: '#f59e0b' },
    { label: 'Medio · 60–79', leads: analyticsData.leadScoreDistribution?.medium || 0, color: '#3b82f6' },
    { label: 'Alto · 80–100', leads: analyticsData.leadScoreDistribution?.high || 0, color: '#10b981' },
  ];
  const scoredLeads = leadScoreData.reduce((sum, item) => sum + item.leads, 0);

  const statCards = [
    { label: 'Duración media de flujo', value: safeStats.avgResponseTime > 0 ? `${safeStats.avgResponseTime}s` : '—', icon: Clock, color: 'blue', trend: null },
    { label: 'Flujos fallidos', value: (analyticsData.executionOutcomes?.failed || 0).toLocaleString(), icon: Target, color: 'emerald', trend: null },
    { label: 'Finalización', value: safeStats.completionRate === null ? '—' : `${safeStats.completionRate}%`, icon: CheckCircle, color: 'violet', trend: null },
    { label: 'Mensajes', value: safeStats.totalMessages.toLocaleString(), icon: Users, color: 'amber', trend: safeStats.messageTrend },
  ];

  const cardColors: Record<string, { gradient: string; iconBg: string }> = {
    blue: { gradient: 'from-blue-500/20 to-cyan-500/10', iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
    emerald: { gradient: 'from-emerald-500/20 to-green-500/10', iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
    violet: { gradient: 'from-violet-500/20 to-purple-500/10', iconBg: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
    amber: { gradient: 'from-amber-500/20 to-orange-500/10', iconBg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
  };

  return (
    <PageContainer>
      <PageHeader
        title="Analíticas"
        highlight="Avanzadas"
        description="Descubre patrones y optimiza flujos en tiempo real."
        icon={BarChart3}
        action={
          <div className="flex items-center gap-2">
            <Dropdown
              value={selectedChannel}
              onChange={(v) => setSelectedChannel(v)}
              options={[
                { value: 'all', label: 'Todos los Canales', icon: LayoutGrid },
                { value: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp },
                { value: 'instagram', label: 'Instagram', icon: FaInstagram },
                { value: 'tiktok', label: 'TikTok', icon: SiTiktok },
                { value: 'telegram', label: 'Telegram', icon: FaTelegram },
                { value: 'messenger', label: 'Messenger', icon: FaFacebookMessenger },
              ]}
            />
          </div>
        }
      />

      <PageBody scrollable={true}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {statCards.map((item) => (
            <div
              key={item.label}
              className="relative bg-white dark:bg-slate-800/60 rounded-2xl p-4 min-h-[122px] border border-gray-200 dark:border-slate-700/60 shadow-sm hover:border-accent-500/40 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 group overflow-hidden"
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${cardColors[item.color]?.gradient} opacity-0 group-hover:opacity-100 transition-opacity duration-500`} />
              <div className="absolute -right-6 -top-6 w-20 h-20 bg-white/5 dark:bg-white/5 rounded-full blur-2xl group-hover:scale-150 transition-transform duration-500" />

              <div className="flex items-center justify-between mb-3 relative z-10">
                <div className={`p-2 rounded-xl ${cardColors[item.color]?.iconBg} border border-white/20`}>
                  <item.icon className="w-4 h-4" />
                </div>
                {item.trend !== null && <div className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest ${
                  item.trend >= 0
                    ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400'
                    : 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400'
                }`}>
                  {item.trend >= 0 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                  {Math.abs(item.trend)}%
                </div>}
              </div>

              <div className="space-y-1 relative z-10">
                <p className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-[0.15em]">{item.label}</p>
                <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
                  {item.value}
                </p>
                <p className="text-[10px] text-slate-400 font-semibold">{item.label === 'Mensajes' ? '30 días · variación semanal' : 'últimos 30 días'}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <div className="bg-white dark:bg-slate-900/95 rounded-2xl p-6 border border-gray-200 dark:border-slate-700/60 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-500/10 rounded-xl">
                  <MessagesSquare className="w-4 h-4 text-emerald-500" />
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">Mensajes diarios</h3>
              </div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Mensajes procesados</span>
            </div>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={safeInteractionsPerDay} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="interactionsArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#41f0a5" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#41f0a5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.04} vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="#94a3b8"
                    axisLine={false}
                    tickLine={false}
                    tickMargin={12}
                    fontSize={10}
                    fontWeight={600}
                    tickFormatter={(value) => new Date(value).toLocaleDateString('es-ES', { month: 'short', day: 'numeric' })}
                  />
                  <YAxis stroke="#94a3b8" axisLine={false} tickLine={false} fontSize={10} />
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => new Date(value).toLocaleDateString('es-ES', { weekday: 'long', month: 'short', day: 'numeric' })} />
                  <Area type="monotone" dataKey="interacciones" stroke="#41f0a5" strokeWidth={3} fill="url(#interactionsArea)" activeDot={{ r: 6, strokeWidth: 0, fill: '#41f0a5' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/95 rounded-2xl p-6 border border-gray-200 dark:border-slate-700/60 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-500/10 rounded-xl">
                  <Users className="w-4 h-4 text-blue-500" />
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">Contactos activos por día</h3>
              </div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Contactos con mensajes</span>
            </div>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={safeActiveUsers} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="activeUsersArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.04} vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="#94a3b8"
                    axisLine={false}
                    tickLine={false}
                    tickMargin={12}
                    fontSize={10}
                    fontWeight={600}
                    tickFormatter={(value) => new Date(value).toLocaleDateString('es-ES', { month: 'short', day: 'numeric' })}
                  />
                  <YAxis stroke="#94a3b8" axisLine={false} tickLine={false} fontSize={10} />
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => new Date(value).toLocaleDateString('es-ES', { weekday: 'long', month: 'short', day: 'numeric' })} />
                  <Area type="monotone" dataKey="contactosActivos" name="Contactos activos" stroke="#3b82f6" strokeWidth={3} fill="url(#activeUsersArea)" activeDot={{ r: 6, strokeWidth: 0, fill: '#3b82f6' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <div className="bg-white dark:bg-slate-900/95 rounded-2xl p-6 border border-gray-200 dark:border-slate-700/60 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-violet-500/10 rounded-xl">
                  <BarChart3 className="w-4 h-4 text-violet-500" />
                </div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Resumen Semanal</h3>
              </div>
            </div>
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={safeWeeklySummary.length > 0 ? safeWeeklySummary.map(w => ({
                  week: `Sem ${new Date(w.semana).toLocaleDateString('es-ES', { month: 'short', day: 'numeric' })}`,
                  ejecuciones: w.total_ejecuciones || 0,
                  completados: w.completados || 0
                })) : []} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.04} vertical={false} />
                  <XAxis dataKey="week" stroke="#94a3b8" axisLine={false} tickLine={false} tickMargin={10} fontSize={10} fontWeight={600} />
                  <YAxis stroke="#94a3b8" axisLine={false} tickLine={false} fontSize={10} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value: any, name?: string | number) => {
                    if (name === 'ejecuciones') return [`${value} inicios`, 'Flujos iniciados'];
                    if (name === 'completados') return [`${value} completados`, 'Completados'];
                    return [value, name?.toString() || ''];
                  }} />
                  <Bar dataKey="ejecuciones" fill="#8b5cf6" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="completados" fill="#41f0a5" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/95 rounded-2xl p-6 border border-gray-200 dark:border-slate-700/60 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-500/10 rounded-xl">
                  <Clock className="w-4 h-4 text-amber-500" />
                </div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Inicios de flujo por hora</h3>
              </div>
            </div>
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={safeHourlyActivity.length > 0 ? safeHourlyActivity.map(h => ({
                  hora: `${h.hora}:00`,
                  ejecuciones: h.ejecuciones || 0
                })) : []} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.04} vertical={false} />
                  <XAxis dataKey="hora" stroke="#94a3b8" axisLine={false} tickLine={false} tickMargin={10} fontSize={10} fontWeight={600} />
                  <YAxis stroke="#94a3b8" axisLine={false} tickLine={false} fontSize={10} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value: any) => [`${value} inicios`, 'Flujos iniciados']} />
                  <Line type="monotone" dataKey="ejecuciones" stroke="#f59e0b" strokeWidth={3} dot={{ fill: '#f59e0b', r: 3, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5, strokeWidth: 0 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/95 rounded-2xl p-6 border border-gray-200 dark:border-slate-700/60 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-500/10 rounded-xl">
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                </div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Inicios diarios de flujos</h3>
              </div>
            </div>
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={safeDailyFlowSummary.length > 0 ? safeDailyFlowSummary.map(d => ({
                  dia: new Date(d.dia).toLocaleDateString('es-ES', { month: 'short', day: 'numeric' }),
                  total_ejecuciones: d.total_ejecuciones || 0,
                  completados: d.completados || 0
                })) : []} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dailyEecuciones" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#34d399" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.04} vertical={false} />
                  <XAxis dataKey="dia" stroke="#94a3b8" axisLine={false} tickLine={false} tickMargin={10} fontSize={10} fontWeight={600} />
                  <YAxis stroke="#94a3b8" axisLine={false} tickLine={false} fontSize={10} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value: any, name?: string | number) => {
                    if (name === 'total_ejecuciones') return [`${value} inicios`, 'Flujos iniciados'];
                    if (name === 'completados') return [`${value} completados`, 'Completados'];
                    return [value, name?.toString() || ''];
                  }} />
                  <Line type="monotone" dataKey="total_ejecuciones" stroke="url(#dailyEecuciones)" strokeWidth={3} dot={{ fill: '#10b981', r: 3, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5, strokeWidth: 0 }} />
                  <Line type="monotone" dataKey="completados" stroke="#8b5cf6" strokeWidth={2} dot={{ fill: '#8b5cf6', r: 2, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 4, strokeWidth: 0 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900/95 rounded-2xl p-6 border border-gray-200 dark:border-slate-700/60 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-rose-500/10 rounded-xl">
                  <Activity className="w-4 h-4 text-rose-500" />
                </div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Actividad General</h3>
              </div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Inicios y flujos distintos</span>
            </div>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={safeDailyFlowSummary.length > 0 ? safeDailyFlowSummary.map(d => ({
                  dia: new Date(d.dia).toLocaleDateString('es-ES', { month: 'short', day: 'numeric' }),
                  total_ejecuciones: d.total_ejecuciones || 0,
                  flujos_unicos: d.flujos_unicos || 0
                })) : []} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.04} vertical={false} />
                  <XAxis dataKey="dia" stroke="#94a3b8" axisLine={false} tickLine={false} tickMargin={10} fontSize={10} fontWeight={600} />
                  <YAxis stroke="#94a3b8" axisLine={false} tickLine={false} fontSize={10} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value: any, name?: string | number) => {
                    if (name === 'total_ejecuciones') return [`${value} inicios`, 'Flujos iniciados'];
                    if (name === 'flujos_unicos') return [`${value} flujos`, 'Flujos Únicos'];
                    return [value, name?.toString() || ''];
                  }} />
                  <Line type="monotone" dataKey="total_ejecuciones" stroke="#f43f5e" strokeWidth={3} dot={{ fill: '#f43f5e', r: 3, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5, strokeWidth: 0 }} />
                  <Line type="monotone" dataKey="flujos_unicos" stroke="#41f0a5" strokeWidth={2} dot={{ fill: '#41f0a5', r: 2, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 4, strokeWidth: 0 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900/95 rounded-2xl p-6 border border-gray-200 dark:border-slate-700/60 shadow-sm">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 bg-emerald-500/10 rounded-xl">
                <Target className="w-4 h-4 text-emerald-500" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Resultado de flujos</h3>
                <p className="text-[10px] text-slate-400">Últimos 30 días</p>
              </div>
            </div>
            {totalFlowStarts > 0 ? (
              <>
                <div className="h-[150px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={outcomeData.filter(item => item.value > 0)} dataKey="value" nameKey="label" innerRadius={42} outerRadius={64} paddingAngle={3} stroke="none">
                        {outcomeData.filter(item => item.value > 0).map(item => <Cell key={item.key} fill={item.color} />)}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} formatter={(value: number, name: string) => [`${value} inicios`, name]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                  {outcomeData.map(item => (
                    <div key={item.key} className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="truncate">{item.label}</span>
                      <span className="ml-auto font-bold tabular-nums">{item.value}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="h-[205px] flex items-center justify-center text-center text-xs text-slate-400">
                Aún no hay flujos iniciados en este período.
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900/95 rounded-2xl p-6 border border-gray-200 dark:border-slate-700/60 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-blue-500/10 rounded-xl">
                <TrendingUp className="w-4 h-4 text-blue-500" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Lead Score</h3>
                <p className="text-[10px] text-slate-400">Distribución de leads calificados</p>
              </div>
            </div>
            {scoredLeads > 0 ? (
              <>
                <div className="h-[145px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={leadScoreData} layout="vertical" margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.04} horizontal={false} />
                      <XAxis type="number" allowDecimals={false} stroke="#94a3b8" axisLine={false} tickLine={false} fontSize={10} />
                      <YAxis type="category" dataKey="label" width={92} stroke="#94a3b8" axisLine={false} tickLine={false} fontSize={9} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(value: number) => [`${value} leads`, 'Cantidad']} />
                      <Bar dataKey="leads" name="Leads" radius={[0, 5, 5, 0]}>
                        {leadScoreData.map(item => <Cell key={item.label} fill={item.color} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] text-slate-400 text-center">{scoredLeads.toLocaleString()} leads con score registrado</p>
              </>
            ) : (
              <div className="h-[165px] flex items-center justify-center text-center text-xs text-slate-400">
                Aún no hay leads con Lead Score registrado.
              </div>
            )}
          </div>
        </div>
      </PageBody>
    </PageContainer>
  );
};

export default Analytics;
