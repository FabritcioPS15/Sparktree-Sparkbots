import { useState } from 'react';
import { FaTelegram } from 'react-icons/fa';
import { Eye, EyeOff, ExternalLink, LogOut } from 'lucide-react';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ChannelGuide, ChannelHeading, ConnectionSetup } from '../components/ConnectionSetup';
import { EcosystemStatus } from '../components/ConnectionLayout';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Input } from '../../../components/ui/Input';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useNotifications } from '../../../contexts/NotificationContext';
import { usePermissions } from '../../../hooks/usePermissions';

// Regex básico para token de Telegram: numéricos:alfanumérico
const TOKEN_REGEX = /^\d{8,10}:[A-Za-z0-9_-]{35,40}$/;

export const TelegramConfig = () => {
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const canManageIntegrations = can('integrations.manage');
  const { addConnection, removeConnection, getConnectionByPlatform, loading: fetching } = useConnections();
  const existingConnection = getConnectionByPlatform('telegram');
  const isConnected = existingConnection?.status === 'connected';
  const status = existingConnection?.status === 'error_sync' ? 'error' : existingConnection?.status || 'disconnected';
  const connecting = status === 'connecting';

  // Form state
  const [botToken, setBotToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [confirmation, setConfirmation] = useState<'replace' | 'disconnect' | null>(null);

  const validateToken = (token: string): string | null => {
    if (!token.trim()) return 'El token no puede estar vacío.';
    if (!TOKEN_REGEX.test(token.trim())) return 'Comprueba que copiaste el token completo de BotFather.';
    return null;
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageIntegrations || loading || connecting || isConnected) return;
    const validationError = validateToken(botToken);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (existingConnection) setConfirmation('replace');
    else connect();
  };

  const connect = async () => {
    if (!canManageIntegrations || loading || connecting || isConnected) return;
    setLoading(true);
    setError('');
    try {
      const cleanUsername = botToken.trim().split(':')[0];
      if (existingConnection) await removeConnection(existingConnection.id);
      await addConnection('telegram', {
        botToken: botToken.trim(),
        botUsername: cleanUsername,
        displayName: 'Telegram Bot',
        username: cleanUsername,
      });
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Telegram conectado', message: 'El bot de Telegram se conectó correctamente.' });
      setBotToken('');
      setShowToken(false);
    } catch (err: any) {
      const message = err?.response?.data?.error || err?.message || 'No se pudo conectar Telegram. Verifica el token.';
      setError(message);
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error de conexión', message });
    } finally {
      setLoading(false);
      setConfirmation(null);
    }
  };

  const handleDisconnect = async () => {
    if (!existingConnection || !canManageIntegrations || loading) return;
    setLoading(true);
    try {
      await removeConnection(existingConnection.id);
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Bot desconectado', message: 'El bot de Telegram fue desconectado correctamente.' });
    } catch (err) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo desconectar el bot.' });
      console.error('Error disconnecting Telegram:', err);
    } finally {
      setLoading(false);
      setConfirmation(null);
    }
  };

  if (fetching) return <PageLoader sectionName="Telegram" />;
  const replace = confirmation === 'replace';
  const description = isConnected ? 'El bot está vinculado a la bandeja de entrada del CRM.'
    : connecting ? 'Estamos comprobando la conexión con Telegram.'
    : status === 'error' ? 'Telegram no pudo conectar el bot. Revisa el token y vuelve a intentarlo.'
    : 'Recibe y responde mensajes de Telegram desde la bandeja del CRM.';

  return (
    <ConnectionSetup title="Telegram" sidebar={can('automations.read') &&
      <EcosystemStatus platform="Telegram" connectionReady={isConnected} />}>
      <section className="card-panel space-y-5 p-4 sm:p-5">
        <ChannelHeading title={isConnected ? existingConnection.display_name || 'Bot de Telegram' : 'Conectar Telegram'}
          status={status} icon={<FaTelegram size={28} className="text-sky-600 dark:text-sky-400" />} description={description} />
        {isConnected ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
            <div className="min-w-0 break-all">
              {existingConnection.username && <p className={LIST_PRIMARY}>
                {/^[0-9]+$/.test(existingConnection.username) ? 'ID del bot · ' : '@'}{existingConnection.username.replace(/^@/, '')}
              </p>}
              {existingConnection.connected_at && <p className={LIST_SECONDARY}>Conectado el {new Date(existingConnection.connected_at).toLocaleDateString('es-ES')}</p>}
            </div>
            {canManageIntegrations && <Button variant="outline" leftIcon={<LogOut size={16} />} onClick={() => setConfirmation('disconnect')}>Desconectar</Button>}
          </div>
        ) : !connecting && (canManageIntegrations ? (
          <form onSubmit={handleConnect} className="space-y-4">
            <Input id="telegram-token" label="Token del bot" placeholder="Pega el token de BotFather" required
              type={showToken ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={botToken}
              onChange={e => { setBotToken(e.target.value); setError(''); }} disabled={loading} error={error}
              rightIcon={<button type="button" className="flex p-1" aria-label={showToken ? 'Ocultar token' : 'Mostrar token'}
                onClick={() => setShowToken(!showToken)}>{showToken ? <EyeOff size={18} /> : <Eye size={18} />}</button>} />
            <Button type="submit" isLoading={loading} disabled={!botToken.trim()}>Validar y conectar</Button>
          </form>
        ) : <p className="crm-copy">Pide a un administrador del CRM que conecte el bot.</p>)}
      </section>
      {!isConnected && !connecting && canManageIntegrations && (
        <ChannelGuide title="Cómo obtener el token" steps={[
          <>Abre <a className="font-semibold underline underline-offset-2" href="https://t.me/botfather" target="_blank" rel="noreferrer">@BotFather <ExternalLink className="inline" size={14} /></a> en Telegram.</>,
          <>Envía <strong>/newbot</strong> y elige un nombre y un usuario para el bot.</>,
          'Copia el token que recibas y pégalo en el campo de arriba.',
        ]} />
      )}
      <ConfirmDialog open={!!confirmation && canManageIntegrations} variant="danger" isLoading={loading}
        title={replace ? '¿Reemplazar la conexión anterior?' : '¿Desconectar Telegram?'}
        message={replace ? 'Se eliminará la conexión anterior antes de validar el nuevo token. Si falla, tendrás que conectar el bot otra vez.'
          : 'El CRM dejará de enviar y recibir mensajes a través de este bot.'}
        confirmText={replace ? 'Reemplazar y conectar' : 'Desconectar'} onClose={() => setConfirmation(null)}
        onConfirm={replace ? connect : handleDisconnect} />
    </ConnectionSetup>
  );
};
