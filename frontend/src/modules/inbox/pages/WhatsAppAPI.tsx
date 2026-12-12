import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Trash2,
  CheckCircle,
  AlertCircle,
  Cloud,
  Globe,
  Copy,
  Key,
  Zap,
  ExternalLink,
  Check,
  X
} from 'lucide-react';
import api from '../../../services/api';
import { getMarketingMessagesEligibility } from '../../../services/api';
import { PageLoader } from '../../../components/layout/PageLoader';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageContainer } from '../../../components/layout/PageContainer';
import { CountBadge } from '../../../components/ui/CountBadge';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { queryKeys } from '../../../services/queryKeys';

interface CloudConnection {
  id: string;
  display_name: string;
  status: 'connected' | 'disconnected' | 'error';
  platform_account_id?: string; // phone_number_id
  config?: {
    phoneNumberId?: string;
    webhookVerifyToken?: string;
    waba_id?: string;
    phone_number?: string;
  };
  created_at: string;
}

const EMPTY_CONNECTIONS: CloudConnection[] = [];

export const WhatsAppAPI = () => {
  const { addNotification } = useNotifications();
  const { organizationId } = useAuth();
  const { can } = usePermissions();
  const canManageIntegrations = can('integrations.manage');
  const queryClient = useQueryClient();
  const cloudKey = queryKeys.channels.whatsappCloud(organizationId);

  // Conexiones Cloud API (objeto crudo: se necesita config.waba_id, phoneNumberId, etc.)
  const connectionsQuery = useQuery({
    queryKey: cloudKey,
    queryFn: async () => {
      const response = await api.get('/platform/connections');
      return (Array.isArray(response.data) ? response.data : [])
        .filter((c: any) => c.platform_type === 'whatsapp');
    },
    enabled: !!organizationId,
  });
  const cloudConnections: CloudConnection[] = connectionsQuery.data ?? EMPTY_CONNECTIONS;
  const loading = connectionsQuery.isLoading;

  const [cloudForm, setCloudForm] = useState({
    displayName: '',
    phoneNumberId: '',
    accessToken: '',
    webhookVerifyToken: '',
    phoneNumber: '',
    wabaId: '',
  });
  const [cloudSuccess, setCloudSuccess] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [eligibility, setEligibility] = useState<Record<string, any>>({});
  const [editingWabaId, setEditingWabaId] = useState<string | null>(null);
  const [wabaIdDraft, setWabaIdDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const WEBHOOK_URL = `${window.location.protocol}//${window.location.hostname.replace('5173', '3001')}/api/webhook`;

  // MM API for WhatsApp: elegibilidad por conexión (best-effort, no bloquea)
  useEffect(() => {
    cloudConnections.forEach(async (c: any) => {
      try {
        const el = await getMarketingMessagesEligibility(c.id);
        setEligibility(prev => ({ ...prev, [c.id]: el }));
      } catch {
        // endpoint puede no estar disponible (no-WABA) — ignorar
      }
    });
  }, [cloudConnections]);

  const eligibilityBadge = (el: any) => {
    if (!el || el.status === 'UNKNOWN') {
      return { label: 'MM API: verificar', cls: 'bg-gray-500/10 text-gray-500 border-gray-500/20' };
    }
    if (el.eligible) {
      return { label: 'MM API listo', cls: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' };
    }
    if (el.termsOfServiceSigned) {
      return { label: 'MM API: ToS firmado', cls: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20' };
    }
    return { label: `MM API: ${el.status}`, cls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20' };
  };

  const saveCloudMutation = useMutation({
    mutationFn: async () => {
      await api.post('/platform/whatsapp-cloud', {
        displayName: cloudForm.displayName.trim(),
        phoneNumberId: cloudForm.phoneNumberId.trim(),
        accessToken: cloudForm.accessToken.trim(),
        webhookVerifyToken: cloudForm.webhookVerifyToken.trim() || 'sparktree_webhook',
        phoneNumber: cloudForm.phoneNumber.trim() || null,
        wabaId: cloudForm.wabaId.trim() || undefined,
      });
    },
    onSuccess: () => {
      setCloudSuccess('Conexión Cloud API guardada exitosamente.');
      addNotification({ type: 'success', title: 'Cloud API Guardada', message: 'Configura el webhook en Meta Developers.' });
      setCloudForm({ displayName: '', phoneNumberId: '', accessToken: '', webhookVerifyToken: '', phoneNumber: '', wabaId: '' });
      setError(null);
      queryClient.invalidateQueries({ queryKey: cloudKey });
    },
    onError: (err: any) => {
      setError(err.response?.data?.error || err.message || 'Error al guardar');
    },
  });
  const savingCloud = saveCloudMutation.isPending;

  const saveCloudConnection = () => {
    if (!cloudForm.displayName.trim() || !cloudForm.phoneNumberId.trim() || !cloudForm.accessToken.trim()) {
      setError('Nombre, Phone Number ID y Access Token son obligatorios');
      return;
    }
    saveCloudMutation.mutate();
  };

  const deleteCloudMutation = useMutation({
    mutationFn: (id: string) => api.post(`/platform/connections/${id}/delete`),
    onSuccess: () => {
      addNotification({ type: 'success', title: 'Conexión eliminada', message: 'La conexión Cloud API fue eliminada.' });
      setError(null);
      queryClient.invalidateQueries({ queryKey: cloudKey });
    },
    onError: (err: any) => {
      setError(err.response?.data?.error || err.message);
    },
  });

  const deleteCloudConnection = (id: string) => {
    deleteCloudMutation.mutate(id);
  };

  const copyWebhookUrl = () => {
    navigator.clipboard.writeText(WEBHOOK_URL).then(() => {
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    });
  };

  const wabaMutation = useMutation({
    mutationFn: ({ id, wabaId }: { id: string; wabaId: string }) =>
      api.patch(`/platform/connections/${id}/waba`, { wabaId }),
    onSuccess: () => {
      addNotification({ type: 'success', title: 'WABA ID guardado', message: 'Los templates de Meta usarán este WABA ID.' });
      setError(null);
      queryClient.invalidateQueries({ queryKey: cloudKey });
    },
    onError: (err: any) => {
      setError(err.response?.data?.error || err.message || 'Error al guardar WABA ID');
    },
    onSettled: () => {
      setEditingWabaId(null);
      setWabaIdDraft('');
    },
  });

  const saveWabaId = (id: string) => {
    const trimmed = wabaIdDraft.trim();
    if (!trimmed) return;
    wabaMutation.mutate({ id, wabaId: trimmed });
  };

  if (loading) {
    return <PageLoader sectionName="WhatsApp API" />;
  }

  return (
    <PageContainer>
      <PageHeader
        title="WhatsApp"
        highlight="API"
        description="Conexiones oficiales de WhatsApp Business (Meta Cloud API)."
        icon={Cloud}
        action={<CountBadge count={cloudConnections.length} />}
      />

      <PageBody>
        <div className="max-w-3xl mx-auto space-y-6">

          {/* Error Message */}
          {error && (
            <div className="flex items-center justify-between gap-3 p-4 bg-red-500/10 border border-red-500/20 text-red-500 dark:text-red-400 rounded-xl">
              <span className="text-sm font-medium">{error}</span>
              <button onClick={() => setError(null)} className="text-red-500/50 hover:text-red-500 transition-colors shrink-0">×</button>
            </div>
          )}

          {/* Existing Cloud Connections */}
          {cloudConnections.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Conexiones activas</h3>
              {cloudConnections.map(conn => (
                <div key={conn.id} className="bg-white dark:bg-slate-800/60 rounded-xl border border-gray-200 dark:border-slate-700/60 p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-2.5 h-2.5 rounded-full ${conn.status === 'connected' ? 'bg-accent-500' : 'bg-gray-400'
                      }`} />
                    <div>
                      <p className="font-semibold text-gray-900 dark:text-white text-sm">{conn.display_name}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">{conn.config?.phone_number || conn.config?.phoneNumberId || conn.platform_account_id || '—'}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        {canManageIntegrations && (editingWabaId === conn.id ? (
                          <>
                            <input
                              type="text"
                              value={wabaIdDraft}
                              onChange={e => setWabaIdDraft(e.target.value)}
                              placeholder="WABA ID"
                              className="px-2 py-1 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white w-40 outline-none focus:border-accent-500"
                            />
                            <button
                              onClick={() => saveWabaId(conn.id)}
                              className="p-1.5 text-emerald-500 hover:bg-emerald-500/10 rounded-lg transition-colors"
                              title="Guardar WABA ID"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => { setEditingWabaId(null); setWabaIdDraft(''); }}
                              className="p-1.5 text-gray-400 hover:bg-gray-500/10 rounded-lg transition-colors"
                              title="Cancelar"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => { setEditingWabaId(conn.id); setWabaIdDraft(conn.config?.waba_id || ''); }}
                            className={`flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md border transition-colors ${conn.config?.waba_id
                              ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10'
                              : 'text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10'
                              }`}
                            title="Editar WABA ID (necesario para plantillas de Meta)"
                          >
                            <Key className="w-3 h-3" />
                            {conn.config?.waba_id ? `WABA: ${conn.config.waba_id}` : 'Añadir WABA ID'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {(eligibility as any)[conn.id] && (() => {
                      const b = eligibilityBadge((eligibility as any)[conn.id]);
                      return <span className={`px-2 py-1 text-xs font-medium rounded-full border ${b.cls}`}>{b.label}</span>;
                    })()}
                    <span className={`px-2 py-1 text-xs font-medium rounded-full border ${conn.status === 'connected'
                      ? 'bg-accent-500/10 text-accent-600 dark:text-accent-400 border-accent-500/20'
                      : 'bg-gray-500/10 text-gray-600 dark:text-gray-400 border-gray-500/20'
                      }`}>
                      {conn.status}
                    </span>
                    {canManageIntegrations && (
                    <button
                      onClick={() => deleteCloudConnection(conn.id)}
                      className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-500/10 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Success message */}
          {cloudSuccess && (
            <div className="flex items-center gap-3 p-4 bg-accent-500/10 border border-accent-500/20 rounded-xl">
              <CheckCircle className="w-5 h-5 text-accent-500 shrink-0" />
              <p className="text-sm text-accent-700 dark:text-accent-300">{cloudSuccess}</p>
            </div>
          )}

          {/* Webhook URL Card */}
          <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <Globe className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="font-semibold text-blue-900 dark:text-blue-200">URL del Webhook</h3>
            </div>
            <p className="text-xs text-blue-700 dark:text-blue-300 mb-3">
              Copia esta URL y pégala en{' '}
              <a
                href="https://developers.facebook.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold inline-flex items-center gap-1"
              >
                Meta Developers <ExternalLink className="w-3 h-3" />
              </a>
              {' '}→ Tu App → WhatsApp → Configuración → Webhooks.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-700 rounded-lg px-3 py-2 text-blue-800 dark:text-blue-300 truncate">
                {WEBHOOK_URL}
              </code>
              <button
                onClick={copyWebhookUrl}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${copiedWebhook
                  ? 'bg-accent-500 text-black'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedWebhook ? 'Copiado!' : 'Copiar'}
              </button>
            </div>
          </div>

          {/* Cloud API Credentials Form */}
          {canManageIntegrations && (
          <div className="bg-white dark:bg-slate-800/60 rounded-xl border border-gray-200 dark:border-slate-700/60 p-6">
            <div className="flex items-center gap-2 mb-5">
              <Key className="w-5 h-5 text-accent-500" />
              <h3 className="font-semibold text-gray-900 dark:text-white">Nueva Conexión Cloud API</h3>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Nombre de la conexión</label>
                <input
                  type="text"
                  placeholder="ej. Ventas Cloud, Soporte Cloud"
                  value={cloudForm.displayName}
                  onChange={e => setCloudForm(p => ({ ...p, displayName: e.target.value }))}
                  className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Phone Number ID</label>
                <input
                  type="text"
                  placeholder="Número ID de tu número de WhatsApp Business"
                  value={cloudForm.phoneNumberId}
                  onChange={e => setCloudForm(p => ({ ...p, phoneNumberId: e.target.value }))}
                  className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60"
                />
                <p className="text-xs text-gray-400 mt-1">Encuéntralo en Meta Developers → WhatsApp → Configuración de API</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Número de Teléfono (opcional)</label>
                <input
                  type="text"
                  placeholder="ej. +51 942 264 697"
                  value={cloudForm.phoneNumber}
                  onChange={e => setCloudForm(p => ({ ...p, phoneNumber: e.target.value }))}
                  className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60"
                />
                <p className="text-xs text-gray-400 mt-1">El número real vinculado a esta conexión (se mostrará en las listas)</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">WABA ID (opcional)</label>
                <input
                  type="text"
                  placeholder="ej. 100000000000000"
                  value={cloudForm.wabaId}
                  onChange={e => setCloudForm(p => ({ ...p, wabaId: e.target.value }))}
                  className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60"
                />
                <p className="text-xs text-gray-400 mt-1">ID de la cuenta de WhatsApp Business. Obligatorio para cargar plantillas de Meta. Está en Meta Business Suite → Configuración → Cuenta de WhatsApp</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Access Token</label>
                <input
                  type="password"
                  placeholder="EAA... (token de sistema o temporal)"
                  value={cloudForm.accessToken}
                  onChange={e => setCloudForm(p => ({ ...p, accessToken: e.target.value }))}
                  className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60"
                />
                <p className="text-xs text-gray-400 mt-1">Requiere permiso <code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">whatsapp_business_messaging</code></p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Webhook Verify Token</label>
                <input
                  type="text"
                  placeholder="Token secreto para verificar el webhook (ej. mi_token_secreto)"
                  value={cloudForm.webhookVerifyToken}
                  onChange={e => setCloudForm(p => ({ ...p, webhookVerifyToken: e.target.value }))}
                  className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60"
                />
                <p className="text-xs text-gray-400 mt-1">Este mismo token se pega en Meta Developers → Verificar webhook</p>
              </div>

              {/* Info banner */}
              <div className="flex items-start gap-3 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-xl">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  <span className="font-bold">Para iniciar conversaciones</span> solo puedes usar templates aprobados por Meta. Las respuestas a mensajes de usuarios son gratuitas en la ventana de 24 horas.
                </p>
              </div>

              <button
                onClick={saveCloudConnection}
                disabled={savingCloud}
                className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-r from-blue-600 to-blue-700 text-white text-sm font-bold rounded-xl hover:from-blue-700 hover:to-blue-800 transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {savingCloud ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Zap className="w-4 h-4" />
                )}
                {savingCloud ? 'Guardando...' : 'Guardar Conexión Cloud API'}
              </button>
            </div>
          </div>
          )}

          {/* Steps guide */}
          <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-700 p-5">
            <h4 className="font-semibold text-gray-700 dark:text-gray-300 mb-4 text-sm">Pasos para configurar Meta Cloud API</h4>
            <ol className="space-y-3">
              {[
                { step: '1', text: 'Crea una app en developers.facebook.com → tipo Business', },
                { step: '2', text: 'Activa WhatsApp Business Platform en tu app', },
                { step: '3', text: 'Agrega un número de teléfono y verifica', },
                { step: '4', text: 'Copia el Phone Number ID y Access Token de aquí arriba', },
                { step: '5', text: 'Pega la URL del webhook y el Verify Token en la configuración de webhooks de Meta', },
                { step: '6', text: 'Crea y somete templates para aprobación de Meta (pueden tardar horas)', },
              ].map(({ step, text }) => (
                <li key={step} className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center shrink-0">{step}</span>
                  <span className="text-sm text-gray-600 dark:text-gray-400">{text}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </PageBody>
    </PageContainer>
  );
};
