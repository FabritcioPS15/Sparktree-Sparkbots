import { useState } from 'react';
import { IconType } from 'react-icons';
import { AlertTriangle, CheckCircle, Clock, Info, Layers, LogOut, RefreshCw, Shield } from 'lucide-react';
import { FaFacebook } from 'react-icons/fa';
import { Loader } from '../../../components/ui/Loader';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageContainer } from '../../../components/layout/PageContainer';
import { ConnectionLayout, EcosystemStatus } from './ConnectionLayout';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { usePermissions } from '../../../hooks/usePermissions';
import {
  authorizeMetaConnection,
  getMetaOAuthConfig,
  MetaPlatform,
  startPlatformConnection,
} from '../../../services/api';

interface MetaConnectionConfigProps {
  platform: MetaPlatform;
  title: string;
  highlight: string;
  description: string;
  icon: IconType;
  requirements: string[];
}

export const MetaConnectionConfig = ({
  platform,
  title,
  highlight,
  description,
  icon: Icon,
  requirements,
}: MetaConnectionConfigProps) => {
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const canManageIntegrations = can('integrations.manage');
  const { getConnectionByPlatform, removeConnection, refreshConnections } = useConnections();
  const connection = getConnectionByPlatform(platform);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [showDisconnect, setShowDisconnect] = useState(false);
  const isConnected = connection?.status === 'connected';
  const hasError = connection?.status === 'error';

  const handleConnect = async () => {
    setLoading(true);
    try {
      const config = await getMetaOAuthConfig();
      if (!config.configured) {
        throw new Error(config.error || 'El backend no tiene configurada la aplicación de Meta.');
      }
      const { authorizeUrl } = await authorizeMetaConnection(platform);
      window.location.assign(authorizeUrl);
    } catch (error: any) {
      addNotification({
        type: 'error',
        title: 'No se pudo iniciar Facebook',
        message: error?.response?.data?.error || error?.message || 'Intenta nuevamente.',
      });
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!connection) return;
    setVerifying(true);
    try {
      await startPlatformConnection(connection.id);
      await refreshConnections();
      addNotification({
        type: 'success',
        title: 'Conexión verificada',
        message: 'Meta confirmó el acceso y la suscripción a mensajes.',
      });
    } catch (error: any) {
      addNotification({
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
    if (!connection) return;
    setLoading(true);
    try {
      await removeConnection(connection.id);
      addNotification({
        type: 'success',
        title: 'Conexión eliminada',
        message: `${connection.display_name} se desconectó correctamente.`,
      });
    } catch (error: any) {
      addNotification({
        type: 'error',
        title: 'No se pudo desconectar',
        message: error?.response?.data?.error || error?.message || 'Intenta nuevamente.',
      });
    } finally {
      setLoading(false);
      setShowDisconnect(false);
    }
  };

  return (
    <PageContainer>
      <ConfirmDialog
        open={showDisconnect}
        onClose={() => setShowDisconnect(false)}
        onConfirm={handleDisconnect}
        title={`Desconectar ${highlight}`}
        message="Las automatizaciones y el envío de mensajes dejarán de funcionar para esta cuenta."
        confirmText="Desconectar"
        variant="danger"
        isLoading={loading}
      />
      <PageHeader
        title={title}
        highlight={highlight}
        description={description}
        icon={Icon}
        action={isConnected ? (
          <div className="px-4 h-10 rounded-xl flex items-center gap-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider border border-emerald-500/20">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Conectado
          </div>
        ) : hasError ? (
          <div className="px-4 h-10 rounded-xl flex items-center gap-2 bg-red-500/10 text-red-500 text-xs font-bold uppercase tracking-wider border border-red-500/20">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            Error de conexión
          </div>
        ) : (
          <div className="px-4 h-10 rounded-xl flex items-center gap-2 bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs font-bold uppercase tracking-wider border border-slate-200 dark:border-slate-700">
            <span className="w-2 h-2 rounded-full bg-slate-400" />
            Sin conectar
          </div>
        )}
      />

      <PageBody>
        <ConnectionLayout sidebar={(
          <>
            <div className="p-5 bg-white dark:bg-slate-900/30 rounded-2xl border border-slate-200 dark:border-slate-700/50 shadow-sm">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
                  <Shield className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">Requisitos</h3>
                  <p className="text-xs text-slate-500">Antes de autorizar con Facebook</p>
                </div>
              </div>
              <div className="space-y-3">
                {requirements.map(requirement => (
                  <div key={requirement} className="flex items-start gap-3">
                    <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{requirement}</p>
                  </div>
                ))}
              </div>
            </div>
            <EcosystemStatus platform={platform} />
          </>
        )}>
          {isConnected && connection ? (
            <div className="space-y-4">
              <div className="p-5 bg-white dark:bg-slate-900/30 rounded-2xl border border-slate-200 dark:border-slate-700/50 shadow-sm">
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                  <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <Icon size={30} />
                  </div>
                  <div className="text-center sm:text-left flex-1 min-w-0">
                    <h3 className="text-xl font-black text-slate-900 dark:text-white truncate">{connection.display_name}</h3>
                    <p className="text-sm text-slate-500 mt-1">
                      {platform === 'instagram' && connection.username ? `@${connection.username.replace(/^@/, '')}` : 'Cuenta autorizada con Meta'}
                    </p>
                    {connection.connected_at && (
                      <p className="text-xs text-slate-400 mt-2 flex items-center justify-center sm:justify-start gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        Conectado el {new Date(connection.connected_at).toLocaleString('es-ES')}
                      </p>
                    )}
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider">
                    Activo
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4">
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" /> ID de la cuenta
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{connection.platform_account_id || 'Configurado'}</p>
                  </div>
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Mensajería</p>
                    <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">Webhook suscrito</p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  {canManageIntegrations && (
                    <button onClick={handleVerify} disabled={verifying || loading}
                      className="flex-1 h-11 flex items-center justify-center gap-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50">
                      {verifying ? <Loader size="xs" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      Verificar conexión
                    </button>
                  )}
                  {canManageIntegrations && (
                    <button onClick={handleConnect} disabled={loading || verifying}
                      className="flex-1 h-11 flex items-center justify-center gap-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50">
                      <FaFacebook className="w-3.5 h-3.5" /> Volver a autorizar
                    </button>
                  )}
                  {canManageIntegrations && (
                    <button onClick={() => setShowDisconnect(true)} disabled={loading || verifying}
                      className="h-11 px-4 flex items-center justify-center gap-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-500 rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50">
                      <LogOut className="w-3.5 h-3.5" /> Desconectar
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : hasError && connection ? (
            <div className="p-6 bg-white dark:bg-slate-900/30 rounded-2xl border border-red-200 dark:border-red-900/40 shadow-sm text-center">
              <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-4" />
              <h3 className="text-xl font-black text-slate-900 dark:text-white mb-2">Meta no confirmó la conexión</h3>
              <p className="text-sm text-slate-500 max-w-lg mx-auto mb-5">
                La credencial se guardó, pero la página o cuenta no tiene los permisos suficientes. Vuelve a autorizar y selecciona el recurso correcto.
              </p>
              <div className="flex flex-col sm:flex-row justify-center gap-3">
                {canManageIntegrations && (
                <button onClick={handleConnect} disabled={loading}
                  className="h-11 px-6 flex items-center justify-center gap-2 bg-[#1877F2] hover:bg-[#166fe5] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50">
                  {loading ? <Loader size="xs" /> : <FaFacebook className="w-4 h-4" />} Autorizar nuevamente
                </button>
                )}
                {canManageIntegrations && (
                <button onClick={() => setShowDisconnect(true)} disabled={loading}
                  className="h-11 px-6 flex items-center justify-center gap-2 bg-red-500/10 text-red-500 rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50">
                  <LogOut className="w-4 h-4" /> Eliminar conexión
                </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-6 bg-white dark:bg-slate-900/30 rounded-2xl border border-slate-200 dark:border-slate-700/50 shadow-sm text-center">
                <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-5">
                  <Icon size={30} />
                </div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white mb-2">Conectar {highlight}</h3>
                <p className="text-sm text-slate-500 max-w-lg mx-auto mb-5">
                  Te enviaremos a Facebook para autorizar los permisos. Después podrás elegir entre tus páginas y cuentas reales; los tokens permanecen en el backend.
                </p>
                {canManageIntegrations ? (
                  <button onClick={handleConnect} disabled={loading}
                    className="w-full h-12 flex items-center justify-center gap-3 bg-[#1877F2] hover:bg-[#166fe5] text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all disabled:opacity-50">
                    {loading ? <><Loader size="xs" /> Abriendo Facebook...</> : <><FaFacebook className="w-4 h-4" /> Continuar con Facebook</>}
                  </button>
                ) : (
                  <p className="text-xs text-slate-400 text-center font-semibold">Solo usuarios con permiso de gestión de integraciones pueden conectar esta plataforma.</p>
                )}
              </div>
              <div className="p-4 bg-blue-500/5 border border-blue-500/10 rounded-xl flex items-start gap-3">
                <Info className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Meta permite responder dentro de la ventana de mensajería. Las automatizaciones usarán la misma conexión autorizada.
                </p>
              </div>
            </div>
          )}
        </ConnectionLayout>
      </PageBody>
    </PageContainer>
  );
};
