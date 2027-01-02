import { useMemo, useState } from 'react';
import { Webhook, Copy, Check, MessageCircle, Store } from 'lucide-react';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger, FaTiktok } from 'react-icons/fa';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LIST_CELL, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { ResponsiveList, type ResponsiveColumn } from '../../../components/ui/ResponsiveList';
import { SearchBar } from '../../../components/ui/SearchBar';
import { TableCard } from '../../../components/ui/TableCard';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { useConnections, PlatformType } from '../../../contexts/ConnectionsContext';
import { useNotifications } from '../../../contexts/NotificationContext';

const API_BASE = (() => {
  const url = import.meta.env.VITE_API_URL || '/api';
  if (url.startsWith('http')) return url.replace(/\/$/, '');
  return `${window.location.origin}${url}`.replace(/\/$/, '');
})();

interface WebhookEndpoint {
  platform: PlatformType | 'mercadolibre';
  label: string;
  icon: any;
  path: string;
  method: string;
  description: string;
}

const ENDPOINTS: WebhookEndpoint[] = [
  { platform: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp, path: '/webhook', method: 'GET/POST', description: 'Mensajes y estados de WhatsApp Cloud API' },
  { platform: 'instagram', label: 'Instagram', icon: FaInstagram, path: '/webhooks/instagram', method: 'GET/POST', description: 'Mensajes directos y comentarios de Instagram' },
  { platform: 'facebook_messenger', label: 'Facebook Messenger', icon: FaFacebookMessenger, path: '/webhooks/facebook_messenger', method: 'GET/POST', description: 'Mensajes de Messenger' },
  { platform: 'telegram', label: 'Telegram', icon: FaTelegram, path: '/webhooks/telegram', method: 'GET/POST', description: 'Mensajes de bots de Telegram' },
  { platform: 'tiktok', label: 'TikTok', icon: FaTiktok, path: '/webhooks/tiktok', method: 'GET/POST', description: 'Eventos y mensajes de TikTok' },
  { platform: 'mercadolibre', label: 'Mercado Libre', icon: Store, path: '/webhooks/mercadolibre', method: 'GET/POST', description: 'Notificaciones de Mercado Libre' },
];

export const Webhooks = () => {
  const { connections, loading } = useConnections();
  const { addNotification } = useNotifications();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const filteredEndpoints = useMemo(() => ENDPOINTS.filter(endpoint =>
    `${endpoint.label} ${endpoint.description} ${endpoint.path}`.toLowerCase().includes(searchTerm.trim().toLowerCase())
  ), [searchTerm]);

  const getStatus = (platform: string): string => {
    if (platform === 'mercadolibre') return 'info';
    const conn = connections.find(c => c.platform_type === platform);
    if (!conn) return 'inactive';
    if (conn.status === 'connected') return 'connected';
    if (conn.status === 'connecting') return 'connecting';
    return 'disconnected';
  };

  const getEndpointUrl = (path: string) => `${API_BASE}${path}`;

  const copyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo copiar la URL' });
    }
  };

  const columns: ResponsiveColumn<WebhookEndpoint>[] = [
    { key: 'label', header: 'Canal', mobilePriority: 'high', render: (_value, endpoint) => {
      const Icon = endpoint.icon;
      return <div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><Icon className="h-4 w-4" /></span><div className="min-w-0"><p className={`${LIST_PRIMARY} truncate`}>{endpoint.label}</p><p className={LIST_SECONDARY}>{endpoint.description}</p></div></div>;
    } },
    { key: 'path', header: 'Endpoint', mobilePriority: 'high', render: (_value, endpoint) => <code className={`${LIST_CELL} block max-w-[440px] truncate rounded-md bg-slate-50 px-2 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300`} title={getEndpointUrl(endpoint.path)}>{getEndpointUrl(endpoint.path)}</code> },
    { key: 'method', header: 'Método', mobilePriority: 'medium', render: value => <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{value}</span> },
    { key: 'platform', header: 'Estado', mobilePriority: 'medium', render: (_value, endpoint) => <StatusBadge status={getStatus(endpoint.platform)} /> },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Webhooks / API"
        description="Endpoints entrantes que reciben eventos de cada canal"
        icon={Webhook}
      />
      <PageBody>
        <TableCard>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className={`${LIST_SECONDARY} max-w-2xl`}>
            Configura estas URLs en el panel de cada plataforma (Meta, Telegram, TikTok, Mercado Libre).
            Los mensajes recibidos se procesan automáticamente y aparecen en la bandeja de entrada.
            </p>
            <SearchBar value={searchTerm} onChange={event => setSearchTerm(event.target.value)} placeholder="Buscar un canal…" className="w-full sm:max-w-xs" />
          </div>
          <ResponsiveList
            data={filteredEndpoints}
            columns={columns}
            loading={loading}
            emptyMessage="No hay endpoints que coincidan con la búsqueda."
            getId={endpoint => endpoint.platform}
            actions={endpoint => [{ element: <KebabMenu actions={[{ label: copiedId === endpoint.platform ? 'URL copiada' : 'Copiar URL', icon: copiedId === endpoint.platform ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />, onClick: () => copyUrl(endpoint.platform, getEndpointUrl(endpoint.path)) }]} /> }]}
          />
        </TableCard>

        <div className="mt-4 flex items-start gap-3 p-4 rounded-xl bg-accent-500/5 border border-accent-500/10">
          <MessageCircle className="w-4 h-4 text-accent-500 mt-0.5 shrink-0" />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Para crear webhooks salientes hacia sistemas externos (ERP, facturación), contacta al equipo de plataforma.
            La gestión de webhooks salientes estará disponible próximamente.
          </p>
        </div>
      </PageBody>
    </PageContainer>
  );
};
