import { useState } from 'react';
import type { IconType } from 'react-icons';
import { ArrowLeft, LogOut, RefreshCw } from 'lucide-react';
import { FaFacebook } from 'react-icons/fa';
import { Link } from 'react-router-dom';
import { PageLoader } from '../../../components/layout/PageLoader';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { ChannelHeading, ChannelGuide, ConnectionSetup } from './ConnectionSetup';
import { EcosystemStatus } from './ConnectionLayout';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { usePermissions } from '../../../hooks/usePermissions';
import {
  authorizeMetaConnection,
  getMetaOAuthConfig,
  MetaPlatform,
  startPlatformConnection,
} from '../../../services/api';

interface SocialConnectionConfigProps {
  platform: MetaPlatform | 'tiktok';
  availability?: string;
  messagingNote?: string;
  title: string;
  accountLabel: string;
  description: string;
  icon: IconType;
  requirements: string[];
}

export const SocialConnectionConfig = ({
  platform,
  title,
  accountLabel,
  description,
  icon: Icon,
  availability,
  messagingNote,
  requirements,
}: SocialConnectionConfigProps) => {
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const canManageIntegrations = can('integrations.manage');
  const { loading: fetching, getConnectionByPlatform, removeConnection, refreshConnections } = useConnections();
  const connection = getConnectionByPlatform(platform);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [showDisconnect, setShowDisconnect] = useState(false);
  const isConnected = connection?.status === 'connected';
  const meta = platform !== 'tiktok';
  const hasError = connection?.status === 'error' || connection?.status === 'error_sync';
  const connecting = connection?.status === 'connecting';
  const status = hasError ? 'error' : connection?.status ?? (meta ? 'disconnected' : 'pending');

  const handleConnect = async () => {
    if (!meta || !canManageIntegrations || loading || verifying) return;
    setLoading(true);
    try {
      const config = await getMetaOAuthConfig();
      if (!config.configured) {
        throw new Error(config.error || 'La aplicación de Meta aún no está configurada en el CRM.');
      }
      const { authorizeUrl } = await authorizeMetaConnection(platform);
      window.location.assign(authorizeUrl);
    } catch (error: any) {
      addNotification({
        category: 'general',
        scope: 'user',
        type: 'error',
        title: 'No se pudo iniciar Facebook',
        message: error?.response?.data?.error || error?.message || 'Intenta nuevamente.',
      });
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!meta || !connection || !canManageIntegrations || loading || verifying) return;
    setVerifying(true);
    try {
      await startPlatformConnection(connection.id);
      await refreshConnections();
      addNotification({
        category: 'general',
        scope: 'user',
        type: 'success',
        title: 'Conexión verificada',
        message: 'Meta confirmó el acceso y la suscripción a mensajes.',
      });
    } catch (error: any) {
      addNotification({
        category: 'general',
        scope: 'user',
        type: 'error',
        title: 'Error de verificación',
        message: error?.response?.data?.error || error?.message || 'No se pudo verificar la conexión.',
      });
      await refreshConnections();
    } finally {
      setVerifying(false);
    }
  };

  const handleDisconnect = async () => {
    if (!connection || !canManageIntegrations || loading || verifying) return;
    setLoading(true);
    try {
      await removeConnection(connection.id);
      addNotification({
        category: 'general',
        scope: 'user',
        type: 'success',
        title: 'Conexión eliminada',
        message: `${connection.display_name} se desconectó correctamente.`,
      });
    } catch (error: any) {
      addNotification({
        category: 'general',
        scope: 'user',
        type: 'error',
        title: 'No se pudo desconectar',
        message: error?.response?.data?.error || error?.message || 'Intenta nuevamente.',
      });
    } finally {
      setLoading(false);
      setShowDisconnect(false);
    }
  };

  if (fetching) return <PageLoader sectionName={title} />;

  const actionNeeded = hasError
    ? meta ? 'Meta no pudo confirmar el acceso. Vuelve a autorizar la cuenta y revisa los permisos de mensajería.'
      : 'Revisa el acceso a TikTok con el administrador de tu espacio.'
    : connecting ? 'Estamos comprobando el acceso a tu cuenta.' : description;

  return (
    <ConnectionSetup title={title} sidebar={can('automations.read') &&
      <EcosystemStatus platform={title} connectionReady={isConnected} />}>
      <section className="card-panel min-w-0 p-4 sm:p-5">
        <ChannelHeading
          title={connection?.display_name || accountLabel}
          status={status}
          icon={<Icon size={28} className={platform === 'instagram' ? 'text-pink-600 dark:text-pink-400'
            : platform === 'facebook_messenger' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-900 dark:text-white'} />}
          description={isConnected ? undefined : actionNeeded}
        />

        {isConnected && connection ? (
          <div className="mt-4 space-y-3">
            {connection.username && connection.username !== connection.platform_account_id && (
              <p className={LIST_PRIMARY + ' break-all'}>@{connection.username.replace(/^@/, '')}</p>
            )}
            <div className={LIST_SECONDARY + ' flex flex-wrap gap-x-5 gap-y-2'}>
              {connection.platform_account_id && (
                <span className="break-all">{platform === 'facebook_messenger' ? 'ID de página' : 'ID de cuenta'} · {connection.platform_account_id}</span>
              )}
              {connection.connected_at && <span>Conectada el {new Date(connection.connected_at).toLocaleDateString('es-ES')}</span>}
            </div>
            <p className="crm-copy">{messagingNote || 'Puedes responder mensajes desde la bandeja de entrada dentro del plazo permitido por Meta.'}</p>
          </div>
        ) : !canManageIntegrations && meta && !connecting ? (
          <p className="crm-copy mt-4">Pide a un administrador del CRM que autorice la conexión.</p>
        ) : null}

        {(canManageIntegrations && (connection || meta) || !meta && !isConnected) && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {canManageIntegrations && meta && isConnected && (
              <Button leftIcon={<RefreshCw size={16} />} onClick={handleVerify} disabled={loading} isLoading={verifying}>
                Verificar conexión
              </Button>
            )}
            {canManageIntegrations && meta && !connecting && (
              <Button variant={isConnected ? 'outline' : 'solid'} leftIcon={<FaFacebook size={16} />}
                onClick={handleConnect} disabled={verifying} isLoading={loading && !showDisconnect}>
                {isConnected || hasError ? 'Volver a autorizar' : 'Continuar con Facebook'}
              </Button>
            )}
            {meta && !isConnected && !connecting && canManageIntegrations && (
              <span className={LIST_SECONDARY}>Meta te pedirá confirmar los permisos.</span>
            )}
            {!meta && !isConnected && (
              <Link to="/connections" className="inline-flex items-center gap-2 py-2 text-sm font-semibold hover:underline dark:text-white">
                <ArrowLeft size={16} /> Ver otros canales
              </Link>
            )}
            {canManageIntegrations && connection && (
              <Button variant="ghost" leftIcon={<LogOut size={16} />} disabled={loading || verifying}
                onClick={() => setShowDisconnect(true)}>
                Desconectar
              </Button>
            )}
          </div>
        )}
      </section>
      {!isConnected && !connecting && (
        <ChannelGuide title={meta ? 'Pasos de autorización' : 'Prepara tu cuenta'} steps={requirements} note={availability} />
      )}
      <ConfirmDialog
        open={showDisconnect && canManageIntegrations && !!connection}
        onClose={() => setShowDisconnect(false)}
        onConfirm={handleDisconnect}
        title={`¿Desconectar ${title}?`}
        message={`El CRM dejará de enviar y recibir mensajes de ${connection?.display_name || title}. Sus automatizaciones dejarán de responder por este canal.`}
        confirmText="Desconectar"
        variant="danger"
        isLoading={loading}
      />
    </ConnectionSetup>
  );
};
