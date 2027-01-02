import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, CalendarRange, ChevronDown, ContactRound, Eye, FileSpreadsheet, MessageSquare, Megaphone, Target, Users, Workflow } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { FaFacebookMessenger, FaInstagram, FaTelegram, FaWhatsapp } from 'react-icons/fa';
import { FaFileExcel, FaFilePdf } from 'react-icons/fa';
import { SiTiktok } from 'react-icons/si';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { TableCard } from '../../../components/ui/TableCard';
import { CollectionToolbar } from '../../../components/ui/CollectionToolbar';
import { ResponsiveList, type ResponsiveColumn } from '../../../components/ui/ResponsiveList';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { ViewToggle, type ViewMode } from '../../../components/ui/ViewToggle';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LIST_CELL, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { getReportData, downloadReportExcel, type ReportData } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { useNotifications } from '../../../contexts/NotificationContext';
import { KebabMenu } from '../../../components/ui/KebabMenu';

type ReportRow = Record<string, any>;
type ColumnDefinition = { key: string; label: string; priority?: 'high' | 'medium' | 'low'; format?: 'date' | 'currency' | 'multiline' | 'preview' | 'channel' | 'direction' | 'delivery' | 'conversation' };
const PAGE_SIZE = 25;

const reportDefinitions: Array<{ id: string; title: string; description: string; icon: typeof MessageSquare; columns: ColumnDefinition[] }> = [
  { id: 'conversations', title: 'Conversaciones', description: 'Volumen, canal y estado de las conversaciones creadas.', icon: MessageSquare, columns: [
    { key: 'date', label: 'Última actividad', format: 'date', priority: 'high' }, { key: 'contact', label: 'Contacto', priority: 'high' },
    { key: 'phone', label: 'Teléfono' }, { key: 'status', label: 'Estado', priority: 'high' }, { key: 'channel', label: 'Canal', format: 'channel' },
    { key: 'assignedTo', label: 'Agente asignado' }, { key: 'priority', label: 'Prioridad' }, { key: 'tags', label: 'Etiquetas' },
  ] },
  { id: 'contacts', title: 'Contactos CRM', description: 'Directorio de contactos y su canal de origen.', icon: ContactRound, columns: [
    { key: 'date', label: 'Registro', format: 'date', priority: 'high' }, { key: 'name', label: 'Contacto', priority: 'high' }, { key: 'phone', label: 'Teléfono' },
    { key: 'email', label: 'Correo' }, { key: 'company', label: 'Empresa' }, { key: 'classification', label: 'Clasificación' }, { key: 'source', label: 'Origen' }, { key: 'channel', label: 'Canal', format: 'channel' },
  ] },
  { id: 'messages', title: 'Mensajes', description: 'Mensajes entrantes y salientes por fecha y estado.', icon: Activity, columns: [
    { key: 'date', label: 'Fecha', format: 'date', priority: 'high' },
    { key: 'phone', label: 'Teléfono', priority: 'high' }, { key: 'channel', label: 'Canal', format: 'channel' }, { key: 'direction', label: 'Dirección', priority: 'high', format: 'direction' },
    { key: 'type', label: 'Tipo' }, { key: 'status', label: 'Estado de entrega', format: 'delivery' }, { key: 'content', label: 'Contenido', format: 'multiline' }, { key: 'conversationId', label: 'Conversación', format: 'conversation' },
  ] },
  { id: 'leads', title: 'Leads potenciales', description: 'Contactos clasificados como oportunidades potenciales.', icon: Users, columns: [
    { key: 'date', label: 'Registro', format: 'date' }, { key: 'name', label: 'Lead', priority: 'high' }, { key: 'phone', label: 'Teléfono' },
    { key: 'email', label: 'Correo' }, { key: 'company', label: 'Empresa' }, { key: 'status', label: 'Estado', priority: 'high' },
    { key: 'source', label: 'Origen' }, { key: 'channel', label: 'Canal' }, { key: 'budget', label: 'Presupuesto' }, { key: 'timeline', label: 'Plazo' },
  ] },
  { id: 'pipeline', title: 'Pipeline y ventas', description: 'Oportunidades por etapa, valor estimado y cierre previsto.', icon: Target, columns: [
    { key: 'date', label: 'Creada', format: 'date' }, { key: 'name', label: 'Oportunidad', priority: 'high' }, { key: 'client', label: 'Cliente' },
    { key: 'stage', label: 'Etapa', priority: 'high' }, { key: 'value', label: 'Valor estimado', format: 'currency' }, { key: 'probability', label: 'Probabilidad' }, { key: 'expectedCloseDate', label: 'Cierre previsto' },
    { key: 'assignedTo', label: 'Responsable' }, { key: 'notes', label: 'Notas', format: 'multiline' }, { key: 'updatedAt', label: 'Última actualización', format: 'date' },
  ] },
  { id: 'campaigns', title: 'Campañas', description: 'Destinatarios, mensajes enviados y fallidos por campaña.', icon: Megaphone, columns: [
    { key: 'date', label: 'Creada', format: 'date' }, { key: 'name', label: 'Campaña', priority: 'high' }, { key: 'status', label: 'Estado', priority: 'high' },
    { key: 'message', label: 'Mensaje', format: 'multiline' }, { key: 'total', label: 'Destinatarios' }, { key: 'sent', label: 'Enviados' },
    { key: 'failed', label: 'Fallidos' }, { key: 'pending', label: 'Pendientes' }, { key: 'startedAt', label: 'Inicio de envío', format: 'date' }, { key: 'finishedAt', label: 'Fin de envío', format: 'date' },
  ] },
  { id: 'automations', title: 'Automatizaciones', description: 'Ejecuciones, resultados y tiempo de finalización.', icon: Workflow, columns: [
    { key: 'date', label: 'Iniciada', format: 'date' }, { key: 'name', label: 'Automatización', priority: 'high' }, { key: 'status', label: 'Resultado', priority: 'high' },
    { key: 'trigger', label: 'Disparador' }, { key: 'contact', label: 'Contacto' }, { key: 'phone', label: 'Teléfono' }, { key: 'channel', label: 'Canal', format: 'channel' },
    { key: 'conversationId', label: 'Conversación', format: 'conversation' },
    { key: 'completedAt', label: 'Finalizada', format: 'date' }, { key: 'durationSeconds', label: 'Duración (s)' },
  ] },
  { id: 'reminders', title: 'Recordatorios', description: 'Mensajes masivos, destinatarios y resultados de entrega.', icon: Megaphone, columns: [
    { key: 'date', label: 'Creado', format: 'date', priority: 'high' }, { key: 'name', label: 'Recordatorio', priority: 'high' }, { key: 'status', label: 'Estado', priority: 'high' },
    { key: 'scheduleType', label: 'Programación' }, { key: 'total', label: 'Destinatarios' }, { key: 'sent', label: 'Enviados' }, { key: 'failed', label: 'Fallidos' },
    { key: 'pending', label: 'Pendientes' }, { key: 'lastSentAt', label: 'Último envío', format: 'date' }, { key: 'nextRunAt', label: 'Próxima ejecución', format: 'date' }, { key: 'message', label: 'Mensaje base', format: 'preview' },
  ] },
];
const reports = [...reportDefinitions].sort((a, b) => a.title.localeCompare(b.title, 'es'));

const periodOptions = [
  { value: '7', label: 'Últimos 7 días' },
  { value: '30', label: 'Últimos 30 días' },
  { value: '90', label: 'Últimos 90 días' },
  { value: '365', label: 'Último año' },
  { value: 'custom', label: 'Rango personalizado' },
];

const formatDate = (value: unknown) => {
  if (!value) return '—';
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
};

const formatChannel = (value: unknown) => {
  const channel = String(value || '').trim().toLowerCase().replace(/[ -]+/g, '_');
  if (!channel) return 'Sin canal';
  if (channel.includes('whatsapp')) return channel.includes('api') || channel.includes('cloud') ? 'WhatsApp API' : channel.includes('qr') ? 'WhatsApp QR' : 'WhatsApp';
  if (channel.includes('instagram')) return 'Instagram';
  if (channel.includes('telegram')) return 'Telegram';
  if (channel.includes('messenger') || channel.includes('facebook')) return 'Messenger';
  if (channel.includes('tiktok')) return 'TikTok';
  return channel.replace(/[_-]+/g, ' ').replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
};

const getRange = (periodDays: string) => {
  const parsedDays = Number(periodDays);
  const days = Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : 30;
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - days + 1);
  const toDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { from: toDate(start), to: toDate(end) };
};

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));

const printReport = (report: ReportData, columns: ColumnDefinition[]) => {
  const popup = window.open('', '_blank', 'width=1100,height=800');
  if (!popup) throw new Error('El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para exportar el PDF.');
  popup.opener = null;
  const headers = columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('');
  const rows = report.rows.map((row) => `<tr>${columns.map((column) => `<td>${escapeHtml(column.format === 'date' ? formatDate(row[column.key]) : column.format === 'currency' ? `S/ ${Number(row[column.key] || 0).toLocaleString('es-PE', { minimumFractionDigits: 2 })}` : column.format === 'conversation' ? (row[column.key] ? 'Ver conversación en el CRM' : '—') : column.format === 'direction' ? ({ inbound: 'Entrante', outbound: 'Saliente' }[String(row[column.key] || '').toLowerCase()] || row[column.key] || '—') : column.format === 'delivery' ? ({ pending: 'Pendiente', queued: 'En cola', sent: 'Enviado', delivered: 'Entregado', read: 'Leído', failed: 'Fallido', error: 'Error' }[String(row[column.key] || '').toLowerCase()] || row[column.key] || '—') : row[column.key] || '—')}</td>`).join('')}</tr>`).join('');
  const summary = report.summary.map((item) => `<tr><th>${escapeHtml(item.label)}</th><td>${escapeHtml(item.value)}</td></tr>`).join('');
  popup.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(report.title)}</title><style>body{font-family:Arial,sans-serif;color:#0f172a;margin:36px}h1{font-size:22px;margin:0 0 6px}p{color:#475569;font-size:12px;margin:0 0 24px}.summary{display:flex;gap:18px;margin-bottom:24px}.summary table{border-collapse:collapse;font-size:12px}.summary th,.summary td{padding:6px 10px;border:1px solid #cbd5e1;text-align:left}table.data{width:100%;border-collapse:collapse;font-size:11px}table.data th{background:#f1f5f9;text-align:left}table.data th,table.data td{padding:8px;border:1px solid #cbd5e1;vertical-align:top;word-break:break-word}@media print{body{margin:14mm}tr{break-inside:avoid}}</style></head><body><h1>${escapeHtml(report.title)}</h1><p>Período: ${escapeHtml(report.from)} al ${escapeHtml(report.to)} · Generado ${escapeHtml(new Date().toLocaleString('es-PE'))}</p><div class="summary"><table>${summary}</table></div><table class="data"><thead><tr>${headers}</tr></thead><tbody>${rows || `<tr><td colspan="${columns.length}">No hay registros en este período.</td></tr>`}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
  popup.document.close();
};

export const Reports = () => {
  const navigate = useNavigate();
  const { organizationId } = useAuth();
  const { can } = usePermissions();
  const { addNotification } = useNotifications();
  const [selectedReport, setSelectedReport] = useState('conversations');
  const [period, setPeriod] = useState('30');
  const defaultRange = useMemo(() => getRange('30'), []);
  const [customFrom, setCustomFrom] = useState(defaultRange.from);
  const [customTo, setCustomTo] = useState(defaultRange.to);
  const [order, setOrder] = useState('newest');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);
  const range = useMemo(() => period === 'custom' ? { from: customFrom, to: customTo } : getRange(period), [period, customFrom, customTo]);
  const definition = reports.find((report) => report.id === selectedReport) || reports[0];

  const reportQuery = useQuery({
    queryKey: queryKeys.reports.data(organizationId, selectedReport, range.from, range.to),
    queryFn: () => getReportData(selectedReport, range.from, range.to),
    enabled: can('reports.read') && !!organizationId && !!range.from && !!range.to && range.from <= range.to,
    staleTime: 60_000,
  });
  const report = reportQuery.data;

  const filteredRows = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return [...(report?.rows || [])]
      .filter((row) => !query || Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(query)))
      .sort((a, b) => {
        const first = new Date(String(a.date || '')).getTime() || 0;
        const second = new Date(String(b.date || '')).getTime() || 0;
        return order === 'oldest' ? first - second : second - first;
      });
  }, [report?.rows, searchTerm, order]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const pageRows = filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const columns: ResponsiveColumn<ReportRow>[] = definition.columns.map((column) => ({
    key: column.key,
    header: column.label,
    mobilePriority: column.priority || 'low',
    render: (_value, row) => {
      const value = row[column.key];
      const channel = String(value || '').toLowerCase().replace(/[ -]+/g, '_');
      const ChannelIcon = channel.includes('whatsapp') ? FaWhatsapp : channel.includes('instagram') ? FaInstagram : channel.includes('telegram') ? FaTelegram : channel.includes('messenger') || channel.includes('facebook') ? FaFacebookMessenger : channel.includes('tiktok') ? SiTiktok : null;
      const formatted = column.format === 'date'
        ? formatDate(value)
        : column.format === 'currency'
          ? `S/ ${Number(value || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : column.format === 'direction'
            ? ({ inbound: 'Entrante', outbound: 'Saliente' }[String(value || '').toLowerCase()] || value || '—')
            : column.format === 'delivery'
              ? ({ pending: 'Pendiente', queued: 'En cola', sent: 'Enviado', delivered: 'Entregado', read: 'Leído', failed: 'Fallido', error: 'Error' }[String(value || '').toLowerCase()] || value || '—')
              : column.format === 'conversation'
                ? value ? <button type="button" onClick={() => navigate(`/conversations?conversationId=${encodeURIComponent(String(value))}`)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-accent-700 hover:bg-accent-50 dark:text-accent-300 dark:hover:bg-accent-500/10"><MessageSquare className="h-3.5 w-3.5" />Ver conversación</button> : '—'
          : value === null || value === undefined || value === '' ? '—' : String(value);
      if (column.format === 'channel') return <span className={`${LIST_CELL} inline-flex items-center gap-2`}>{ChannelIcon && <ChannelIcon className="h-4 w-4 shrink-0" />}<span>{formatChannel(value)}</span></span>;
      if (column.format === 'conversation') return <span className="inline-flex">{formatted}</span>;
      if (column.format === 'preview') return <span className={`${LIST_CELL} block max-w-[240px] overflow-hidden break-words`} style={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2 }} title={String(value || '')}>{formatted}</span>;
      return <span className={`${LIST_CELL} ${column.format === 'multiline' ? 'whitespace-normal break-words' : 'truncate'}`}>{formatted}</span>;
    },
  }));

  const handleExcelExport = async () => {
    try {
      await downloadReportExcel(selectedReport, range.from, range.to);
    } catch {
      addNotification({ type: 'error', title: 'No se pudo exportar', message: 'No se pudo generar el archivo Excel para este reporte.' });
    }
  };

  const handlePdfExport = () => {
    if (!report) return;
    try {
      printReport(report, definition.columns);
    } catch (error) {
      addNotification({ type: 'warning', title: 'No se pudo abrir el PDF', message: error instanceof Error ? error.message : 'Revisa si el navegador bloqueó las ventanas emergentes.' });
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Reportes"
        description="Consulta datos operativos y exporta informes del espacio de trabajo."
        icon={FileSpreadsheet}
        action={(
          <div className="flex flex-wrap items-center gap-2">
            <HeaderButton variant="secondary" icon={<FaFilePdf className="h-4 w-4 text-red-600" />} onClick={handlePdfExport} disabled={!report || reportQuery.isLoading}>Descargar PDF</HeaderButton>
            <HeaderButton variant="primary" icon={<FaFileExcel className="h-4 w-4" />} onClick={() => { void handleExcelExport(); }} disabled={reportQuery.isLoading}>Descargar Excel</HeaderButton>
          </div>
        )}
      />
      <PageBody>
        <TableCard>
          <details className="group mb-4 rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
              {(() => { const Icon = definition.icon; return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-500/10 text-accent-700 dark:text-accent-300"><Icon className="h-4 w-4" /></span>; })()}
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-900 dark:text-white">{definition.title}</span><span className="block truncate text-xs text-slate-500 dark:text-slate-400">{definition.description}</span></span>
              <span className="hidden text-xs text-slate-500 sm:block">Cambiar reporte</span><ChevronDown className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180" />
            </summary>
            <div className="grid grid-cols-1 gap-2 border-t border-slate-200 p-2 dark:border-slate-700 sm:grid-cols-2 xl:grid-cols-4">
              {reports.map((item) => { const Icon = item.icon; const selected = item.id === selectedReport; return (
                <button key={item.id} type="button" aria-pressed={selected} onClick={(event) => { setSelectedReport(item.id); setSearchTerm(''); setCurrentPage(1); (event.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open'); }} className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 ${selected ? 'border-accent-500 bg-accent-500/5 font-semibold text-accent-800 dark:bg-accent-500/10 dark:text-accent-200' : 'border-transparent text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                  <Icon className="h-4 w-4 shrink-0" /><span>{item.title}</span>
                </button>
              ); })}
            </div>
          </details>

          {report?.summary && (
            <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {report.summary.map((item) => <div key={item.label} className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/60"><p className={LIST_SECONDARY}>{item.label}</p><p className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-white">{typeof item.value === 'number' && item.label.includes('(PEN)') ? `S/ ${item.value.toLocaleString('es-PE', { minimumFractionDigits: 2 })}` : item.value}</p></div>)}
            </div>
          )}

          <CollectionToolbar
            search={searchTerm}
            placeholder={`Buscar en ${definition.title.toLowerCase()}`}
            onSearch={(value) => { setSearchTerm(value); setCurrentPage(1); }}
            count={filteredRows.length}
            orderInFiltersOnly
            filters={[{ label: 'Período', value: period, defaultValue: '30', onChange: (value) => { setPeriod(value); setCurrentPage(1); }, options: periodOptions }]}
            order={{ label: 'Ordenar por', value: order, onChange: (value) => { setOrder(value); setCurrentPage(1); }, options: [
              { value: 'newest', label: 'Más recientes primero' }, { value: 'oldest', label: 'Más antiguas primero' },
            ] }}
            actions={<div className="flex flex-wrap items-center justify-end gap-2">{period === 'custom' && <div className="flex items-center gap-1.5"><label className="sr-only" htmlFor="report-from">Desde</label><input id="report-from" type="date" value={customFrom} max={customTo} onChange={(event) => { setCustomFrom(event.target.value); setCurrentPage(1); }} className="h-9 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"/><span className="text-xs text-slate-400">a</span><label className="sr-only" htmlFor="report-to">Hasta</label><input id="report-to" type="date" value={customTo} min={customFrom} onChange={(event) => { setCustomTo(event.target.value); setCurrentPage(1); }} className="h-9 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"/></div>}<span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"><CalendarRange className="h-4 w-4" /> {report?.from || range.from} — {report?.to || range.to}</span><ViewToggle value={viewMode} onChange={setViewMode} /></div>}
          />

          {reportQuery.isLoading ? (
            <div role="status" className="flex min-h-40 items-center justify-center text-sm text-slate-500">Generando reporte…</div>
          ) : reportQuery.isError ? (
            <ErrorState message="No se pudo generar este reporte." onRetry={() => { void reportQuery.refetch(); }} />
          ) : (
            <>
              {report?.truncated && <p role="status" className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">El informe llegó al límite de 5,000 filas. Reduce el período para consultar el detalle completo.</p>}
              <ResponsiveList
                data={pageRows}
                columns={columns}
                actions={selectedReport === 'messages' ? (row) => [{ element: <KebabMenu actions={[{ label: 'Ver contacto', icon: <Eye className="h-4 w-4" />, disabled: !row.phone, onClick: () => navigate(`/clients?search=${encodeURIComponent(String(row.phone || ''))}`) }]} /> }] : undefined}
                view={viewMode}
                getId={(row) => String(row.id || `${row.date}-${row.name || row.status}`)}
                pagination={{ currentPage, totalPages, onPageChange: setCurrentPage }}
                emptyMessage="No hay registros para este reporte y período."
              />
            </>
          )}
        </TableCard>
      </PageBody>
    </PageContainer>
  );
};

export default Reports;
