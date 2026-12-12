import { useState, useEffect, useRef } from 'react';
import { QrCode, RefreshCw, LogOut, CheckCircle, Smartphone, ScanLine } from 'lucide-react';
import { getQRStatus, initializeQR, logoutQR } from '../../../services/api';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ConnectionLayout, FormCard, EcosystemStatus } from '../components/ConnectionLayout';

export const WhatsAppQR = () => {
  const [data, setData] = useState<{ status: string; qr?: string; phoneNumber?: string }>({ status: 'unknown' });
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const hasLoadedOnce = useRef(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const { connections, addConnection, removeConnection } = useConnections();
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const canManageIntegrations = can('integrations.manage');

  const hasNotifiedConnect = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  const fetchStatusRef = useRef<() => Promise<any>>(async () => null);

  const fetchStatus = async () => {
    try {
      const res = await getQRStatus();
      const wasConnected = dataRef.current.status === 'connected';
      setData(res);
      setLoading(false);
      hasLoadedOnce.current = true;
      if (res.status === 'connected' && res.phoneNumber) {
        await addConnection('whatsapp', { displayName: 'WhatsApp Business', phoneNumber: res.phoneNumber });
        if (!wasConnected && !hasNotifiedConnect.current) {
          hasNotifiedConnect.current = true;
          addNotification({ type: 'success', title: 'WhatsApp conectado', message: `QR escaneado. Línea ${res.phoneNumber} activa.` });
        }
      }
      if (res.status !== 'connected') {
        hasNotifiedConnect.current = false;
      }
      return res;
    } catch (error) {
      console.error('Error fetching QR status:', error);
      setLoading(false);
      return null;
    }
  };
  fetchStatusRef.current = fetchStatus;

  useEffect(() => {
    fetchStatus();
  }, []);

  // Polling adaptativo: cada 5 s mientras la sesión está pendiente y cada 30 s
  // una vez conectada (solo para detectar caídas). Se omite con la pestaña oculta.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const tick = async () => {
      if (!document.hidden) await fetchStatusRef.current();
      if (cancelled) return;
      timer = setTimeout(tick, dataRef.current.status === 'connected' ? 30000 : 5000);
    };
    timer = setTimeout(tick, 5000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (hasLoadedOnce.current && !loading && !actionLoading && data.status === 'disconnected' && !data.qr) {
      handleInit();
    }
  }, [data.status, data.qr, loading, actionLoading]);

  const handleInit = async () => {
    if (actionLoading || !canManageIntegrations) return;
    setActionLoading(true);
    try {
      await initializeQR();
      await fetchStatus();
    } catch (error) {
      console.error('Error initializing QR:', error);
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogout = async () => {
    setConfirmLogout(false);
    setActionLoading(true);
    try {
      await logoutQR();
      setData({ status: 'disconnected' });
      const existingConnection = connections.find(c => c.platform_type === 'whatsapp' && c.id === 'whatsapp_session');
      if (existingConnection) { await removeConnection(existingConnection.id); }
      await fetchStatus();
      addNotification({ type: 'success', title: 'Sesión cerrada', message: 'La sesión de WhatsApp QR ha sido cerrada.' });
    } catch (error) {
      console.error('Error logging out:', error);
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo cerrar la sesión.' });
    }
    setActionLoading(false);
  };

  if (loading) return <PageLoader sectionName="Conexión" />;

  const isConnected = data.status === 'connected';

  return (
    <PageContainer>
      <ConfirmDialog
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={handleLogout}
        title="Cerrar sesión"
        message="¿Deseas cerrar la sesión activa de WhatsApp?"
        confirmText="Cerrar sesión"
        variant="danger"
        isLoading={actionLoading}
      />
      <PageHeader
        title="Conexión de"
        highlight="WhatsApp"
        description="Vincula la línea que atenderá a tus clientes e iniciará sesión."
        icon={QrCode}
        action={
          <div className={`px-4 h-10 rounded-xl flex items-center gap-2 border text-[10px] font-black uppercase tracking-widest transition-all ${isConnected
            ? 'bg-white dark:bg-dark-card border-accent-500/30 text-accent-500'
            : 'bg-white dark:bg-dark-card border-slate-200 dark:border-slate-700 text-slate-400'
            }`}>
            <div className={`w-2 h-2 rounded-full animate-pulse ${isConnected ? 'bg-accent-500 shadow-[0_0_8px_rgba(55,80,240,0.5)]' : 'bg-slate-300 dark:bg-slate-600'}`} />
            {isConnected ? 'Línea Activa' : 'Sin Conexión'}
          </div>
        }
      />

      <PageBody>
        <ConnectionLayout
          sidebar={<EcosystemStatus platform="whatsapp" />}
        >
          <FormCard
            icon={<div className="p-2 bg-accent-600 rounded-xl shadow-lg shadow-accent-500/25"><ScanLine size={18} color="white" /></div>}
            title={isConnected ? 'Sesión Activa' : 'Escanea para Iniciar Sesión'}
          >
            {!isConnected ? (
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="p-4 bg-white rounded-2xl shadow-lg border border-slate-100 dark:border-slate-700">
                  {data.qr ? (
                    <img src={data.qr} alt="WhatsApp QR" className="w-64 h-64 rounded-xl" />
                  ) : (
                    <div className="w-64 h-64 flex flex-col items-center justify-center gap-3 text-slate-400">
                      <RefreshCw className="w-10 h-10 animate-spin text-accent-500" />
                      <span className="text-[10px] font-black uppercase tracking-widest">Generando sesión...</span>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-500 font-medium max-w-sm">
                  Esta línea será la encargada de enviar todas las respuestas automáticas.
                </p>
                {canManageIntegrations && (
                  <button onClick={handleInit} disabled={actionLoading}
                    className="flex items-center justify-center gap-2 h-11 px-8 bg-gradient-to-r from-accent-500 to-accent-600 hover:from-accent-600 hover:to-accent-700 text-black rounded-xl font-black text-[10px] uppercase tracking-widest shadow-xl transition-all duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50">
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regenerar Código
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="w-20 h-20 bg-gradient-to-br from-accent-500 to-accent-700 rounded-3xl flex items-center justify-center shadow-2xl shadow-accent-500/30">
                  <CheckCircle className="w-10 h-10 text-white" />
                </div>
                <div>
                  <h3 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">SESIÓN INICIADA</h3>
                  <p className="text-[10px] font-black text-accent-500 uppercase tracking-widest mt-1">Línea de Atención Activa</p>
                </div>
                <div className="flex items-center gap-3 px-5 py-3 bg-slate-50 dark:bg-slate-800/30 rounded-xl border border-slate-200 dark:border-slate-700/50">
                  <div className="p-2 bg-accent-500/10 rounded-lg text-accent-500">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Número Vinculado</p>
                    <p className="text-base font-black text-slate-900 dark:text-white leading-none">{data.phoneNumber || '+34 XXX XXX XXX'}</p>
                  </div>
                </div>
                <p className="text-xs text-slate-500 font-medium max-w-xs">
                  Todos los clientes registrados serán atendidos automáticamente bajo este número.
                </p>
                {canManageIntegrations && (
                  <button onClick={() => setConfirmLogout(true)} disabled={actionLoading}
                    className="flex items-center gap-2 text-[10px] font-black text-red-400 uppercase tracking-widest hover:bg-red-500/10 h-10 px-5 rounded-xl transition-all disabled:opacity-50">
                    <LogOut className="w-3.5 h-3.5" /> Cerrar Sesión Activa
                  </button>
                )}
              </div>
            )}
          </FormCard>
        </ConnectionLayout>
      </PageBody>
    </PageContainer>
  );
};
