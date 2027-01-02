import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import api, { getMarketingMessagesEligibility } from '../../../services/api';
import { PageLoader } from '../../../components/layout/PageLoader';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LIST_PRIMARY, LIST_SECONDARY, LIST_CELL } from '../../../components/ui/listStyles';
import { SetupSteps, ConnectionSetup } from '../components/ConnectionSetup';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { queryKeys } from '../../../services/queryKeys';
import { WhatsAppCloudIcon } from '../../../components/ui/WhatsAppCloudIcon';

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

function MarketingStatus({ id }: { id: string }) {
  const { organizationId } = useAuth();
  const { data } = useQuery({
    queryKey: [...queryKeys.channels.whatsappCloud(organizationId), 'marketing', id],
    queryFn: () => getMarketingMessagesEligibility(id),
    retry: false,
    staleTime: 60000,
  });
  const label = !data || data.status === 'UNKNOWN' ? 'Sin verificar'
    : data.eligible ? 'Disponible' : data.termsOfServiceSigned ? 'Términos aceptados' : data.status;
  return <span>Marketing · {label}</span>;
}

const emptyForm = { displayName: '', phoneNumberId: '', accessToken: '', webhookVerifyToken: '', phoneNumber: '', wabaId: '' };

export function WhatsAppAPI() {
  const { organizationId } = useAuth();
  return <CloudSetup key={organizationId} />;
}

function CloudSetup() {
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

  const [cloudForm, setCloudForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [removing, setRemoving] = useState<CloudConnection | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [editingWabaId, setEditingWabaId] = useState<string | null>(null);
  const [wabaIdDraft, setWabaIdDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const webhook = new URL(api.getUri({ url: '/webhook' }), window.location.origin);
  const WEBHOOK_URL = webhook.href;
  const localWebhook = ['localhost', '127.0.0.1', '[::1]'].includes(webhook.hostname);

  const refreshLines = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: cloudKey }),
    queryClient.invalidateQueries({ queryKey: [...queryKeys.whatsapp.lines(organizationId), 'overview'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.channels.platformConnections(organizationId) }),
  ]);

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
      setShowForm(false);
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cloud API Guardada', message: 'Configura el webhook en Meta Developers.' });
      setCloudForm(emptyForm);
      setError(null);
      return refreshLines();
    },
    onError: (err: any) => {
      setError(err.response?.data?.error || err.message || 'Error al guardar');
    },
  });
  const savingCloud = saveCloudMutation.isLoading;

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
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Conexión eliminada', message: 'La conexión Cloud API fue eliminada.' });
      setRemoving(null);
      return refreshLines();
    },
    onError: () => addNotification({ scope: 'user', category: 'general', type: 'error', title: 'No se pudo eliminar la conexión', message: 'Vuelve a intentarlo.' }),
  });

  const copyWebhookUrl = async () => {
    try {
      await navigator.clipboard.writeText(WEBHOOK_URL);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'No se pudo copiar', message: 'Selecciona la URL y cópiala manualmente.' });
    }
  };

  const wabaMutation = useMutation({
    mutationFn: ({ id, wabaId }: { id: string; wabaId: string }) =>
      api.patch(`/platform/connections/${id}/waba`, { wabaId }),
    onSuccess: () => {
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'WABA ID guardado', message: 'Los templates de Meta usarán este WABA ID.' });
      setEditingWabaId(null);
      return refreshLines();
    },
    onError: () => {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'No se pudo guardar el WABA ID', message: 'Revisa el identificador e inténtalo otra vez.' });
    },
  });

  const saveWabaId = (id: string) => {
    const trimmed = wabaIdDraft.trim();
    if (!trimmed) return;
    wabaMutation.mutate({ id, wabaId: trimmed });
  };

  if (loading) return <PageLoader sectionName="WhatsApp Cloud API" />;

  const hasLines = cloudConnections.length > 0;
  const field = (name: keyof typeof cloudForm) => ({
    id: 'cloud-' + name,
    value: cloudForm[name],
    disabled: savingCloud,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      setCloudForm({ ...cloudForm, [name]: event.target.value }),
  });

  return (
    <ConnectionSetup title="WhatsApp Cloud API" sidebar={canManageIntegrations && (
      <section className="card-panel space-y-4 p-4 sm:p-5">
        <h2 className="crm-section">Configuración en Meta</h2>
        <SetupSteps steps={[
          <>En <a href="https://developers.facebook.com" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">Meta Developers <ExternalLink className="inline" size={14} /></a>, abre tu aplicación y añade WhatsApp.</>,
          'Verifica el número y copia su ID y el token de acceso en el formulario del CRM.',
          'Guarda la línea y configura el webhook en Meta con la URL y el mismo token de verificación.',
        ]} />
        <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
          <h3 className={LIST_PRIMARY}>URL del webhook</h3>
          <p className="crm-copy select-all break-all rounded-lg bg-slate-50 p-3 dark:bg-white/5">{WEBHOOK_URL}</p>
          {localWebhook ? (
            <p className="crm-copy">Esta dirección es local. Para recibir mensajes en Meta necesitas una URL pública con HTTPS.</p>
          ) : (
            <Button variant="outline" onClick={copyWebhookUrl} leftIcon={copiedWebhook ? <Check size={16} /> : <Copy size={16} />}>
              {copiedWebhook ? 'URL copiada' : 'Copiar URL'}
            </Button>
          )}
        </div>
      </section>
    )}>
      {connectionsQuery.isError ? (
        <section className="card-panel space-y-3 p-5" role="alert">
          <p className="crm-copy">No se pudieron cargar las líneas de WhatsApp.</p>
          <Button variant="outline" isLoading={connectionsQuery.isFetching} onClick={() => connectionsQuery.refetch()}>Reintentar</Button>
        </section>
      ) : (
        <>
          {(hasLines || !canManageIntegrations) && (
            <section className="card-panel px-4 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-3 py-4">
                <h2 className="crm-section flex items-center gap-3"><WhatsAppCloudIcon className="h-5 w-5" /> Líneas de Cloud API</h2>
                {canManageIntegrations && !showForm && (
                  <Button leftIcon={<Plus size={16} />} onClick={() => setShowForm(true)}>Añadir línea</Button>
                )}
              </div>
              {!hasLines && <p className="crm-copy pb-5">Aún no hay líneas. Un administrador puede añadir la primera.</p>}
              {cloudConnections.map(conn => (
                <article key={conn.id} className="border-t border-slate-200 py-4 dark:border-white/10">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1 basis-36 break-words">
                      <h3 className={LIST_PRIMARY}>{conn.display_name}</h3>
                      <p className={LIST_CELL}>{conn.config?.phone_number || conn.config?.phoneNumberId || conn.platform_account_id}</p>
                    </div>
                    <StatusBadge status={conn.status} />
                    {canManageIntegrations && <KebabMenu actions={[
                      { label: 'Editar WABA ID', icon: <Pencil size={16} />, disabled: wabaMutation.isLoading, onClick: () => {
                        setEditingWabaId(conn.id);
                        setWabaIdDraft(conn.config?.waba_id || '');
                      } },
                      { label: 'Eliminar conexión', icon: <Trash2 size={16} />, variant: 'danger', disabled: wabaMutation.isLoading, onClick: () => setRemoving(conn) },
                    ]} />}
                  </div>
                  <div className={LIST_SECONDARY + ' mt-2 flex flex-wrap gap-x-4 gap-y-1 break-all'}>
                    <span>WABA ID · {conn.config?.waba_id || 'Sin configurar'}</span>
                    <MarketingStatus id={conn.id} />
                  </div>
                  {canManageIntegrations && editingWabaId === conn.id && (
                    <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); saveWabaId(conn.id); }}>
                      <Input id={'waba-' + conn.id} label="ID de la cuenta de WhatsApp Business" value={wabaIdDraft}
                        disabled={wabaMutation.isLoading} onChange={e => setWabaIdDraft(e.target.value)} required />
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" isLoading={wabaMutation.isLoading} disabled={!wabaIdDraft.trim()}>Guardar</Button>
                        <Button type="button" variant="ghost" disabled={wabaMutation.isLoading} onClick={() => setEditingWabaId(null)}>Cancelar</Button>
                      </div>
                    </form>
                  )}
                </article>
              ))}
            </section>
          )}
          {canManageIntegrations && (!hasLines || showForm) && (
            <form className="card-panel space-y-4 p-4 sm:p-5" onSubmit={e => { e.preventDefault(); saveCloudConnection(); }}>
              <div>
                <h2 className="crm-section">Conectar una línea</h2>
                <p className="crm-copy mt-1">Usa los datos de WhatsApp Business de tu aplicación de Meta.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input {...field('displayName')} autoFocus={hasLines} label="Nombre de la línea" placeholder="Ventas" required />
                <Input {...field('phoneNumberId')} label="Phone Number ID" placeholder="ID del número en Meta" required />
              </div>
              <Input {...field('accessToken')} label="Token de acceso" type="password" autoComplete="new-password" required />
              <Input {...field('webhookVerifyToken')} label="Token de verificación del webhook" type="password" autoComplete="new-password"
                helperText="Si lo dejas vacío se usará el valor predeterminado del CRM." />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input {...field('phoneNumber')} label="Teléfono (opcional)" type="tel" placeholder="+51 900 000 000" />
                <Input {...field('wabaId')} label="WABA ID (opcional)" helperText="Necesario para usar plantillas de Meta." />
              </div>
              {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" isLoading={savingCloud}>Guardar línea</Button>
                {hasLines && <Button type="button" variant="ghost" disabled={savingCloud} onClick={() => {
                  setShowForm(false);
                  setError(null);
                  setCloudForm(emptyForm);
                }}>Cancelar</Button>}
              </div>
            </form>
          )}
        </>
      )}
      <ConfirmDialog open={canManageIntegrations && !!removing} variant="danger" title="¿Eliminar conexión?"
        message={`El CRM dejará de enviar y recibir mensajes por la línea «${removing?.display_name}».`}
        confirmText="Eliminar conexión" isLoading={deleteCloudMutation.isLoading}
        onClose={() => setRemoving(null)} onConfirm={() => removing && deleteCloudMutation.mutate(removing.id)} />
    </ConnectionSetup>
  );
}
