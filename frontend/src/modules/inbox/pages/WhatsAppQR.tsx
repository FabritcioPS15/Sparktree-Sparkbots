import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, QrCode, RefreshCw } from 'lucide-react';
import { getQRStatus, initializeQR, logoutQR } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Button } from '../../../components/ui/Button';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LIST_PRIMARY, LIST_CELL } from '../../../components/ui/listStyles';
import { PageLoader } from '../../../components/layout/PageLoader';
import { EcosystemStatus } from '../components/ConnectionLayout';
import { SetupSteps, ConnectionSetup } from '../components/ConnectionSetup';
import { WhatsAppQrIcon } from '../../../components/ui/WhatsAppQrIcon';

interface Session {
  status: string;
  qr?: string | null;
  phoneNumber?: string;
  displayName?: string;
}

export function WhatsAppQR() {
  const { organizationId } = useAuth();
  return <QRSession key={organizationId} />;
}

function QRSession() {
  const { organizationId } = useAuth();
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const manage = can('integrations.manage');
  const client = useQueryClient();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const previous = useRef<boolean | undefined>(undefined);
  const session = useQuery<Session>({
    queryKey: queryKeys.channels.qrStatus(organizationId),
    queryFn: getQRStatus,
    enabled: !!organizationId,
    cacheTime: 0,
    retry: 1,
    refetchInterval: state => state?.status === 'connected' ? 30000 : 5000,
  });
  const data = session.data;
  const connected = data?.status === 'connected';

  useEffect(() => {
    if (!data) return;
    if (previous.current !== connected) {
      if (previous.current === false && connected) {
        addNotification({ scope: 'user', category: 'general', type: 'success', title: 'WhatsApp conectado', message: 'El dispositivo se vinculó correctamente.' });
      }
      previous.current = connected;
      setConfirmLogout(false);
      client.invalidateQueries({ queryKey: [...queryKeys.whatsapp.lines(organizationId), 'overview'] });
      client.invalidateQueries({ queryKey: queryKeys.channels.platformConnections(organizationId) });
    }
  }, [connected, data, client, organizationId, addNotification]);

  const init = useMutation({
    mutationFn: () => initializeQR(),
    onSuccess: async () => { await session.refetch(); },
  });
  const logout = useMutation({
    mutationFn: () => logoutQR(),
    onSuccess: async () => {
      setConfirmLogout(false);
      init.reset();
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Sesión cerrada', message: 'Se desvinculó el dispositivo de WhatsApp.' });
      await session.refetch();
    },
    onError: () => addNotification({ scope: 'user', category: 'general', type: 'error', title: 'No se pudo cerrar la sesión', message: 'Vuelve a intentarlo.' }),
  });

  if (session.isLoading) return <PageLoader sectionName="WhatsApp" />;
  const waiting = data?.status === 'connecting' || init.isLoading;
  const failed = init.isError || data?.status === 'error';
  return (
    <ConnectionSetup title="WhatsApp por código QR" sidebar={can('automations.read') && !session.isError &&
      <EcosystemStatus platform="esta línea de WhatsApp" connectionReady={connected} />}>
      <section className="card-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="crm-section flex items-center gap-3">
            <WhatsAppQrIcon className="h-5 w-5" /> {connected ? 'Dispositivo vinculado' : 'Vincular dispositivo'}
          </h2>
          {!session.isError && <StatusBadge status={connected ? 'connected' : data?.qr ? 'pending' : failed ? 'error' : waiting ? 'connecting' : data?.status || 'disconnected'} />}
        </div>
        {session.isError ? (
          <div role="alert" className="mt-4 space-y-3">
            <p className="crm-copy">No se pudo consultar la sesión de WhatsApp.</p>
            <Button variant="outline" isLoading={session.isFetching} onClick={() => session.refetch()}>Reintentar</Button>
          </div>
        ) : connected ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 dark:border-white/10">
            <div className="min-w-0 break-words">
              <p className={LIST_PRIMARY}>{data.displayName || 'WhatsApp'}</p>
              {data.phoneNumber && <p className={LIST_CELL}>{data.phoneNumber}</p>}
            </div>
            {manage && <Button variant="outline" leftIcon={<LogOut size={16} />} onClick={() => setConfirmLogout(true)}>Desvincular</Button>}
          </div>
        ) : !manage ? (
          <p className="crm-copy mt-4">Pide a un administrador que vincule el teléfono de tu negocio.</p>
        ) : (
          <div className="mt-5 flex flex-wrap items-center gap-5">
            <div className="mx-auto flex w-full max-w-56 flex-col items-center gap-3">
              {data?.qr ? (
                <img className="aspect-square w-full rounded-xl border border-slate-200 bg-white p-2" src={data.qr} alt="Código QR para vincular WhatsApp" />
              ) : (
                <div className="flex w-full flex-col items-center gap-3 rounded-xl bg-slate-50 px-3 py-7 text-center dark:bg-white/5">
                  <QrCode size={48} className="text-slate-500 dark:text-slate-400" />
                  <p role="status" className="crm-copy">{failed ? 'No se pudo generar el código.' : waiting || init.isSuccess ? 'Esperando el código de WhatsApp…' : 'Genera el código cuando tengas el teléfono a mano.'}</p>
                </div>
              )}
              <Button className="w-full" variant={data?.qr ? 'outline' : 'solid'} isLoading={init.isLoading}
                leftIcon={data?.qr ? <RefreshCw size={16} /> : undefined} onClick={() => init.mutate()}>
                {data?.qr ? 'Actualizar código' : failed || init.isSuccess ? 'Reintentar' : 'Generar código'}
              </Button>
              {data?.qr && init.isError && <p role="alert" className="crm-copy">No se pudo actualizar el código.</p>}
            </div>
            <div className="min-w-0 flex-1 basis-52">
              <SetupSteps steps={[
                <>Abre <strong>WhatsApp</strong> en el teléfono de tu negocio.</>,
                <>En el menú o en Ajustes, selecciona <strong>Dispositivos vinculados</strong>.</>,
                <>Pulsa <strong>Vincular un dispositivo</strong> y escanea el código de esta pantalla.</>,
              ]} />
              <p className="crm-copy mt-4">La página se actualizará al conectar el teléfono.</p>
            </div>
          </div>
        )}
      </section>
      <ConfirmDialog open={manage && confirmLogout && connected && !session.isError} variant="danger"
        title="¿Desvincular dispositivo?" confirmText="Desvincular" isLoading={logout.isLoading}
        message="Se eliminará esta conexión del CRM. Para volver a enviar y recibir mensajes tendrás que vincular el teléfono otra vez."
        onClose={() => setConfirmLogout(false)} onConfirm={() => logout.mutate()} />
    </ConnectionSetup>
  );
}
