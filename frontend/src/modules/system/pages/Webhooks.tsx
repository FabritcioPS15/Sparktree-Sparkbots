import { useState } from 'react';
import { Webhook, Copy, Check, MessageCircle, Store } from 'lucide-react';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger, FaTiktok } from 'react-icons/fa';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { Card } from '../../../components/ui/Card';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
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

  const getStatus = (platform: string): string => {
    if (platform === 'mercadolibre') return 'info';
    const conn = connections.find(c => c.platform_type === platform);
    if (!conn) return 'inactive';
    if (conn.status === 'connected') return 'connected';
    if (conn.status === 'connecting') return 'connecting';
    return 'disconnected';
  };

  const copyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo copiar la URL' });
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Webhooks / API"
        description="Endpoints entrantes que reciben eventos de cada canal"
        icon={Webhook}
      />
      <PageBody>
        <Card>
          <p className={`${LIST_SECONDARY} mb-4`}>
            Configura estas URLs en el panel de cada plataforma (Meta, Telegram, TikTok, Mercado Libre).
            Los mensajes recibidos se procesan automáticamente y aparecen en la bandeja de entrada.
          </p>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => <div key={i} className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />)}
            </div>
          ) : (
            <div className="space-y-3">
              {ENDPOINTS.map((ep) => {
                const Icon = ep.icon;
                const status = getStatus(ep.platform);
                const url = `${API_BASE}/api${ep.path}`;
                return (
                  <div key={ep.platform} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-slate-200/80 dark:border-slate-700/60 bg-white dark:bg-slate-800/40">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">{ep.label}</p>
                          <StatusBadge status={status} />
                        </div>
                        <p className={LIST_SECONDARY}>{ep.description}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:ml-auto">
                      <code className="text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 truncate max-w-[280px]">
                        {url}
                      </code>
                      <button
                        onClick={() => copyUrl(ep.platform, url)}
                        className="p-2 rounded-lg text-slate-400 hover:text-accent-500 hover:bg-accent-500/10 transition-colors shrink-0"
                        title="Copiar URL"
                      >
                        {copiedId === ep.platform ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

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
