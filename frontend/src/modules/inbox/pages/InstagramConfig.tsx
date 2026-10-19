import { useState, useEffect, useMemo } from 'react';
import { FaInstagram } from 'react-icons/fa6';
import {
  CheckCircle2, AlertTriangle, AlertCircle, LogOut, Info,
  Layers, Shield, Settings, Eye, EyeOff, RefreshCw,
  BookOpen, Check, HelpCircle, Sparkles, Zap
} from 'lucide-react';
import { Loader } from '../../../components/ui/Loader';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageContainer } from '../../../components/layout/PageContainer';
import { ConnectionLayout, EcosystemStatus } from '../components/ConnectionLayout';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { Modal } from '../../../components/ui/Modal';
import { useNotifications } from '../../../contexts/NotificationContext';
import { startPlatformConnection } from '../../../services/api';
import { cn } from '../../../utils/cn';

type HelpModalTab = 'general' | 'ig_id' | 'page_id' | 'token';

export const InstagramConfig = () => {
  const { addNotification } = useNotifications();
  const { addConnection, removeConnection, getConnectionByPlatform, refreshConnections } = useConnections();
  const existingConnection = getConnectionByPlatform('instagram');

  const isConnected = !!existingConnection && existingConnection.status === 'connected';
  const hasError = !!existingConnection && existingConnection.status === 'error';

  // State
  const [showForm, setShowForm] = useState(!existingConnection);
  const [loading, setLoading] = useState(false);
  const [reverifying, setReverifying] = useState(false);
  const [showConfirmDisconnect, setShowConfirmDisconnect] = useState(false);
  const [showToken, setShowToken] = useState(false);

  // Help guide modal state
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [activeHelpTab, setActiveHelpTab] = useState<HelpModalTab>('general');
  const [infoTab, setInfoTab] = useState<'prereqs' | 'features'>('prereqs');

  // Step 1: Pre-requisite acknowledgment state
  const [prepAccountConfirmed, setPrepAccountConfirmed] = useState(false);

  // Form state
  const [form, setForm] = useState({
    igAccountId: '',
    facebookPageId: '',
    accessToken: '',
    displayName: '',
  });

  // Touched state for field-specific inline validations
  const [touched, setTouched] = useState({
    igAccountId: false,
    facebookPageId: false,
    accessToken: false,
  });

  useEffect(() => {
    if (existingConnection) {
      setShowForm(false);
      setPrepAccountConfirmed(true);
    }
  }, [existingConnection]);

  // Validations per field
  const errors = useMemo(() => {
    const errs: { igAccountId?: string; facebookPageId?: string; accessToken?: string } = {};

    if (!form.igAccountId.trim()) {
      errs.igAccountId = 'El ID de la cuenta profesional de Instagram es obligatorio.';
    } else if (!/^\d+$/.test(form.igAccountId.trim())) {
      errs.igAccountId = 'El ID debe contener únicamente números (ej. 17841400123456789).';
    }

    if (!form.facebookPageId.trim()) {
      errs.facebookPageId = 'El ID de la página de Facebook vinculada es obligatorio.';
    } else if (!/^\d+$/.test(form.facebookPageId.trim())) {
      errs.facebookPageId = 'El ID debe contener únicamente números (ej. 102938475610293).';
    }

    if (!form.accessToken.trim()) {
      errs.accessToken = 'El Access Token de Meta es obligatorio.';
    } else if (form.accessToken.trim().length < 20) {
      errs.accessToken = 'El token ingresado parece incompleto (mínimo 20 caracteres).';
    }

    return errs;
  }, [form.igAccountId, form.facebookPageId, form.accessToken]);

  const isFormValid = Object.keys(errors).length === 0;

  // Real step tracking
  const isStep1Complete = isConnected || prepAccountConfirmed;
  const isStep2Complete =
    isConnected ||
    (prepAccountConfirmed &&
      form.igAccountId.trim() !== '' &&
      form.facebookPageId.trim() !== '' &&
      form.accessToken.trim() !== '' &&
      isFormValid);
  const isStep3Complete = isConnected;

  const handleOpenHelp = (tab: HelpModalTab = 'general') => {
    setActiveHelpTab(tab);
    setHelpModalOpen(true);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (!prepAccountConfirmed) {
      addNotification({
        type: 'error',
        title: 'Confirmación previa requerida',
        message: 'Debes confirmar que tu cuenta es Profesional y está vinculada a una Página de Facebook antes de conectar.',
      });
      return;
    }

    setTouched({
      igAccountId: true,
      facebookPageId: true,
      accessToken: true,
    });

    if (!isFormValid) {
      addNotification({
        type: 'error',
        title: 'Formulario incompleto',
        message: 'Por favor, corrige los campos marcados antes de continuar.',
      });
      return;
    }

    setLoading(true);
    try {
      await addConnection('instagram', {
        instagramBusinessAccountId: form.igAccountId.trim(),
        facebookPageId: form.facebookPageId.trim(),
        accessToken: form.accessToken.trim(),
        displayName: form.displayName.trim() || 'Instagram Business',
      });

      addNotification({
        type: 'success',
        title: '¡Instagram conectado!',
        message: 'La cuenta se verificó con la Graph API de Meta y el webhook quedó activo.',
      });

      setShowForm(false);
      setForm({ igAccountId: '', facebookPageId: '', accessToken: '', displayName: '' });
      setTouched({ igAccountId: false, facebookPageId: false, accessToken: false });
    } catch (err: any) {
      console.error('Error connecting Instagram:', err);
      const errMsg =
        err?.response?.data?.error ||
        err?.message ||
        'No se pudo verificar la cuenta. Comprueba que el token sea válido y tenga los permisos requeridos.';
      addNotification({
        type: 'error',
        title: 'Error de verificación',
        message: errMsg,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleReverify = async () => {
    if (!existingConnection) return;
    setReverifying(true);
    try {
      await startPlatformConnection(existingConnection.id);
      await refreshConnections();
      addNotification({
        type: 'success',
        title: 'Verificación exitosa',
        message: 'La conexión con la API de Meta y los webhooks siguen activos y sincronizados.',
      });
    } catch (err: any) {
      console.error('Error re-verifying Instagram connection:', err);
      addNotification({
        type: 'error',
        title: 'Fallo al verificar',
        message: err?.message || 'No se pudo verificar el estado con Meta. Revisa tu token de acceso.',
      });
    } finally {
      setReverifying(false);
    }
  };

  const handleDisconnect = async () => {
    if (!existingConnection) return;
    setLoading(true);
    try {
      await removeConnection(existingConnection.id);
      addNotification({
        type: 'success',
        title: 'Sesión cerrada',
        message: 'La conexión de Instagram fue eliminada correctamente.',
      });
      setShowForm(true);
    } catch (err: any) {
      console.error('Error disconnecting Instagram:', err);
      addNotification({
        type: 'error',
        title: 'Error al desconectar',
        message: err?.message || 'No se pudo desconectar la cuenta. Inténtalo de nuevo.',
      });
    } finally {
      setLoading(false);
      setShowConfirmDisconnect(false);
    }
  };

  return (
    <PageContainer>
      {/* ── ENCABEZADO DE LA PÁGINA (Sección A) ── */}
      <PageHeader
        title="Conecta tu cuenta de"
        highlight="Instagram"
        description="Vincula tu cuenta profesional para gestionar mensajes y activar tus automatizaciones desde un solo lugar."
        icon={FaInstagram}
        action={
          loading || reverifying ? (
            <div className="px-3.5 py-1.5 rounded-xl flex items-center gap-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold uppercase tracking-wider border border-slate-200 dark:border-slate-700">
              <div className="w-2 h-2 rounded-full bg-slate-500 animate-ping" />
              Conectando...
            </div>
          ) : isConnected ? (
            <div className="px-3.5 py-1.5 rounded-xl flex items-center gap-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider border border-emerald-500/20">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
              Conectado
            </div>
          ) : hasError ? (
            <div className="px-3.5 py-1.5 rounded-xl flex items-center gap-2 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider border border-rose-500/20">
              <div className="w-2 h-2 rounded-full bg-rose-500" />
              Error de conexión
            </div>
          ) : (
            <div className="px-3.5 py-1.5 rounded-xl flex items-center gap-2 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider border border-slate-200 dark:border-slate-700">
              <div className="w-2 h-2 rounded-full bg-slate-400" />
              Sin conectar
            </div>
          )
        }
      />

      <PageBody>
        <ConnectionLayout
          sidebar={
            <div className="space-y-4">
              {/* ── PANEL INFORMADOR UNIFICADO: REQUISITOS O BENEFICIOS (Conmutador) ── */}
              <div className="p-5 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm transition-all">
                {/* Selector de pestañas para alternar entre Requisitos y Beneficios */}
                <div className="flex h-11 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-3.5 items-center">
                  <button
                    type="button"
                    onClick={() => setInfoTab('prereqs')}
                    className={cn(
                      'flex-1 h-9 flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-xs font-bold transition-all',
                      infoTab === 'prereqs'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Requisitos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInfoTab('features')}
                    className={cn(
                      'flex-1 h-9 flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-xs font-bold transition-all',
                      infoTab === 'features'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>¿Qué podrás hacer?</span>
                  </button>
                </div>

                {/* Contenido: Requisitos Previos */}
                {infoTab === 'prereqs' && (
                  <div className="space-y-2.5 animate-in fade-in duration-150">
                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                      <div className="w-4 h-4 shrink-0 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center mt-0.5 text-xs">
                        <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                      </div>
                      <div className="text-xs">
                        <p className="font-bold text-slate-800 dark:text-slate-200">Cuenta Profesional de Instagram</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Tipo Business o Creator (no cuentas personales).</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                      <div className="w-4 h-4 shrink-0 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center mt-0.5 text-xs">
                        <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                      </div>
                      <div className="text-xs">
                        <p className="font-bold text-slate-800 dark:text-slate-200">Página de Facebook Vinculada</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Fan Page donde seas administrador.</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                      <div className="w-4 h-4 shrink-0 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center mt-0.5 text-xs">
                        <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                      </div>
                      <div className="text-xs">
                        <p className="font-bold text-slate-800 dark:text-slate-200">Token de Acceso de Meta Válido</p>
                        <div className="flex flex-wrap gap-1 mt-1 font-mono text-[9px]">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            instagram_manage_messages
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            pages_messaging
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenHelp('general')}
                      className="mt-2 w-full h-11 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl transition-all border border-slate-200 dark:border-slate-700"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Ver guía paso a paso
                    </button>
                  </div>
                )}

                {/* Contenido: ¿Qué podrás hacer? */}
                {infoTab === 'features' && (
                  <div className="space-y-2.5 animate-in fade-in duration-150 text-xs">
                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 mt-1.5 shrink-0" />
                      <div>
                        <strong className="text-slate-800 dark:text-slate-200">Gestionar mensajes directos:</strong>
                        <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-snug mt-0.5">
                          Atiende chats y DMs centralizados en la bandeja unificada.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 mt-1.5 shrink-0" />
                      <div>
                        <strong className="text-slate-800 dark:text-slate-200">Activar bots y flujos:</strong>
                        <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-snug mt-0.5">
                          Respuestas automáticas desde el Constructor de Flujos.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 mt-1.5 shrink-0" />
                      <div>
                        <strong className="text-slate-800 dark:text-slate-200">Administrar conversaciones:</strong>
                        <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-snug mt-0.5">
                          Asigna agentes, etiquetas y gestiona el embudo comercial.
                        </p>
                      </div>
                    </div>

                    <div className="mt-2 p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200/50 dark:border-slate-700/50 flex items-start gap-2">
                      <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                        Las respuestas automáticas dependen de tus flujos activos en el Constructor.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* ── AUTOMATIZACIONES Y FLUJOS ACTIVOS ── */}
              <EcosystemStatus platform="instagram" />
            </div>
          }
        >
          {/* ── INDICADOR DE PROGRESO DE 3 ETAPAS (Sección B) ── */}
          <div className="p-5 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm transition-all motion-reduce:transition-none">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  Asistente de Integración
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Progreso real de la configuración con Meta Graph API
                </p>
              </div>

              {isConnected ? (
                <span className="px-2.5 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider rounded-lg border border-emerald-500/20">
                  3 / 3 Completado
                </span>
              ) : isStep2Complete ? (
                <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[10px] font-black uppercase tracking-wider rounded-lg border border-slate-200 dark:border-slate-700">
                  2 / 3 Listo para verificar
                </span>
              ) : isStep1Complete ? (
                <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-black uppercase tracking-wider rounded-lg border border-slate-200 dark:border-slate-700">
                  1 / 3 Cuenta preparada
                </span>
              ) : (
                <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px] font-black uppercase tracking-wider rounded-lg border border-slate-200 dark:border-slate-700">
                  Paso inicial
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 relative">
              {/* Etapa 1 */}
              <div
                className={cn(
                  'p-3.5 rounded-xl border transition-all motion-reduce:transition-none relative flex flex-col justify-between h-full min-h-[105px]',
                  isStep1Complete
                    ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                    : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white'
                )}
              >
                <div>
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <div
                      className={cn(
                        'w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shadow-sm',
                        isStep1Complete
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      )}
                    >
                      {isStep1Complete ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : '1'}
                    </div>
                    <h4 className="text-xs font-black tracking-tight">1. Preparar cuenta</h4>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Cuenta profesional vinculada a tu Fan Page de Facebook.
                  </p>
                </div>
                <div className="mt-2 min-h-[16px] flex items-center">
                  {isStep1Complete ? (
                    <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" /> Requisitos listos
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-medium">Requisito previo</span>
                  )}
                </div>
              </div>

              {/* Etapa 2 */}
              <div
                className={cn(
                  'p-3.5 rounded-xl border transition-all motion-reduce:transition-none relative flex flex-col justify-between h-full min-h-[105px]',
                  isStep2Complete
                    ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                    : isStep1Complete
                      ? 'bg-white dark:bg-slate-900/60 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white ring-1 ring-slate-300 dark:ring-slate-700'
                      : 'bg-slate-50 dark:bg-slate-800/20 border-slate-200/60 dark:border-slate-800 text-slate-400'
                )}
              >
                <div>
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <div
                      className={cn(
                        'w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shadow-sm',
                        isStep2Complete
                          ? 'bg-emerald-500 text-white'
                          : isStep1Complete
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {isStep2Complete ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : '2'}
                    </div>
                    <h4 className="text-xs font-black tracking-tight">2. Credenciales</h4>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    IDs de cuenta, página de Facebook y Token de Meta.
                  </p>
                </div>
                <div className="mt-2 min-h-[16px] flex items-center">
                  {isStep2Complete ? (
                    <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" /> Datos completos
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-medium">Ingreso de datos</span>
                  )}
                </div>
              </div>

              {/* Etapa 3 */}
              <div
                className={cn(
                  'p-3.5 rounded-xl border transition-all motion-reduce:transition-none relative flex flex-col justify-between h-full min-h-[105px]',
                  isStep3Complete
                    ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                    : hasError
                      ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/40 text-rose-900 dark:text-rose-200'
                      : loading || reverifying
                        ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white'
                        : 'bg-slate-50 dark:bg-slate-800/20 border-slate-200/60 dark:border-slate-800 text-slate-400'
                )}
              >
                <div>
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <div
                      className={cn(
                        'w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shadow-sm',
                        isStep3Complete
                          ? 'bg-emerald-500 text-white'
                          : hasError
                            ? 'bg-rose-500 text-white'
                            : loading || reverifying
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {isStep3Complete ? (
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      ) : hasError ? (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      ) : loading || reverifying ? (
                        <Loader size="xs" />
                      ) : (
                        '3'
                      )}
                    </div>
                    <h4 className="text-xs font-black tracking-tight">3. Verificar conexión</h4>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Validación del token y suscripción al webhook de Meta.
                  </p>
                </div>
                <div className="mt-2 min-h-[16px] flex items-center">
                  {isStep3Complete ? (
                    <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" /> Verificado y activo
                    </div>
                  ) : hasError && !loading ? (
                    <div className="flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                      <AlertCircle className="w-3 h-3" /> Error de verificación
                    </div>
                  ) : loading || reverifying ? (
                    <span className="text-[10px] text-slate-500 font-medium">Validando token...</span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-medium">Validación final</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ── CUENTA YA CONECTADA (Sección F) ── */}
          {isConnected && !showForm && (
            <div className="space-y-4">
              <div className="p-5 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm transition-all">
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 pb-5 border-b border-slate-100 dark:border-slate-800">
                  {/* Icono de Instagram con contenedor unificado neutro */}
                  <div className="relative shrink-0">
                    <div className="w-14 h-14 bg-slate-100 dark:bg-slate-800/90 rounded-2xl flex items-center justify-center text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-sm">
                      <FaInstagram size={28} />
                    </div>
                    <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center border-2 border-white dark:border-slate-900 shadow-sm">
                      <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                    </div>
                  </div>

                  <div className="text-center sm:text-left flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mb-1">
                      <h3 className="text-xl font-black text-slate-900 dark:text-white truncate">
                        {existingConnection.display_name || 'Instagram Business'}
                      </h3>
                      <span className="px-2.5 py-0.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-wider rounded-md border border-emerald-500/20">
                        Conectado y Activo
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
                      {existingConnection.username ? `@${existingConnection.username.replace('@', '')}` : 'Cuenta profesional vinculada'}
                    </p>

                    {existingConnection.connected_at && (
                      <p className="text-xs text-slate-400 mt-2 flex items-center justify-center sm:justify-start gap-1.5">
                        <span>Verificado y conectado el</span>
                        <strong className="text-slate-600 dark:text-slate-300">
                          {new Date(existingConnection.connected_at).toLocaleDateString('es-ES', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </strong>
                      </p>
                    )}
                  </div>
                </div>

                {/* Métricas y Datos Técnicos */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4">
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-slate-500" />
                      ID de Instagram Business
                    </p>
                    <p className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
                      {existingConnection.username || existingConnection.phone_number || 'ID configurado en Meta'}
                    </p>
                  </div>

                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-slate-500" />
                      Estado de Webhook de Meta
                    </p>
                    <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
                      Suscrito a eventos de mensajes
                    </p>
                  </div>
                </div>

                {/* Acciones de la Conexión Activa */}
                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleReverify}
                    disabled={reverifying || loading}
                    className="flex-1 h-11 flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50"
                  >
                    <RefreshCw className={cn('w-3.5 h-3.5', reverifying && 'animate-spin')} />
                    {reverifying ? 'Verificando...' : 'Verificar nuevamente'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    disabled={reverifying || loading}
                    className="flex-1 h-11 flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-sm disabled:opacity-50"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Reconfigurar credenciales
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowConfirmDisconnect(true)}
                    disabled={reverifying || loading}
                    className="sm:w-auto px-4 h-11 flex items-center justify-center gap-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-600 dark:text-rose-400 rounded-xl font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Cerrar sesión
                  </button>
                </div>
              </div>

              {/* Tips operativos para Instagram Business */}
              <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl flex items-start gap-3">
                <Info className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
                  <p className="font-bold text-slate-900 dark:text-white">Ventana de mensajería de 24 horas</p>
                  <p>
                    Meta permite responder libremente a cualquier usuario dentro de las 24 horas posteriores a su último mensaje.
                    Las automatizaciones y bots responderán de forma instantánea según las reglas de tus flujos.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ── ERROR DE CONEXIÓN O TOKEN CON OPCIÓN DE CERRAR SESIÓN ── */}
          {hasError && !showForm && (
            <div className="p-5 bg-white dark:bg-slate-900/60 rounded-2xl border border-rose-200 dark:border-rose-900/40 shadow-sm text-center">
              <div className="w-12 h-12 bg-rose-100 dark:bg-rose-950/40 text-rose-500 rounded-2xl flex items-center justify-center mx-auto mb-3.5 border border-rose-200 dark:border-rose-800/40">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-black text-slate-900 dark:text-white mb-1.5">
                Error de Verificación con Meta
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-4 leading-relaxed">
                El Access Token de Meta ha expirado, fue revocado o la cuenta carece de los permisos requeridos
                (<code className="font-mono text-[11px] text-slate-800 dark:text-slate-200">instagram_manage_messages</code>).
                Puedes reintentar la verificación, ingresar nuevas credenciales o <strong>cerrar la sesión</strong> para empezar desde cero.
              </p>

              {/* Botones de acción incluyendo CERRAR SESIÓN / DESCONECTAR */}
              <div className="flex flex-col sm:flex-row justify-center items-center gap-3 max-w-md mx-auto">
                <button
                  type="button"
                  onClick={handleReverify}
                  disabled={reverifying}
                  className="w-full sm:w-auto px-4 h-11 flex items-center justify-center gap-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-slate-200 dark:hover:bg-slate-700 transition-all border border-slate-200 dark:border-slate-700"
                >
                  <RefreshCw className={cn('w-3.5 h-3.5', reverifying && 'animate-spin')} />
                  Reintentar
                </button>

                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="w-full sm:w-auto px-4 h-11 flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-sm"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Actualizar credenciales
                </button>

                {/* BOTÓN PARA SALIR DE LA SESIÓN CUANDO ALGO SALIÓ MAL */}
                <button
                  type="button"
                  onClick={() => setShowConfirmDisconnect(true)}
                  className="w-full sm:w-auto px-4 h-11 flex items-center justify-center gap-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 rounded-xl font-bold text-xs uppercase tracking-wider transition-all"
                  title="Cerrar sesión y eliminar conexión con error"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Cerrar sesión
                </button>
              </div>
            </div>
          )}

          {/* ── FORMULARIO DE CONEXIÓN (Sección C) ── */}
          {showForm && (
            <div className="space-y-4">
              <div className="p-5 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm transition-all">
                {/* Header del formulario con icono unificado neutro y confirmación a la derecha */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 bg-slate-100 dark:bg-slate-800 rounded-xl flex items-center justify-center text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-sm shrink-0">
                      <FaInstagram size={20} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-black text-slate-900 dark:text-white truncate">
                        {existingConnection ? 'Actualizar Credenciales de Instagram' : 'Configuración de Conexión'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Introduce los identificadores y el token de Meta Graph API
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {/* Confirmación previa a la derecha de Configuración de Conexión con altura h-11 estándar */}
                    <label
                      className={cn(
                        'h-11 flex items-center gap-2.5 px-3.5 rounded-xl border cursor-pointer select-none transition-all shadow-sm',
                        prepAccountConfirmed
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                          : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={prepAccountConfirmed}
                        onChange={(e) => setPrepAccountConfirmed(e.target.checked)}
                        className="sr-only"
                      />
                      <div
                        className={cn(
                          'w-4 h-4 rounded-md flex items-center justify-center transition-all shrink-0 border',
                          prepAccountConfirmed
                            ? 'bg-emerald-500 border-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                        )}
                      >
                        {prepAccountConfirmed && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div className="text-left">
                        <p className="text-xs font-bold leading-tight">Cuenta Profesional y Página vinculada</p>
                        <p className="text-[10px] text-slate-400 leading-tight">
                          {prepAccountConfirmed ? '✓ Confirmado (campos habilitados)' : 'Marcar para habilitar campos'}
                        </p>
                      </div>
                    </label>

                    {/* Si ya existe una sesión previa, permitir cerrarla */}
                    {existingConnection ? (
                      <button
                        type="button"
                        onClick={() => setShowConfirmDisconnect(true)}
                        className="h-11 flex items-center gap-1.5 px-3.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-xl text-xs font-bold border border-rose-500/20 transition-all shrink-0"
                        title="Cerrar sesión actual"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Cerrar sesión</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Formulario con campos de tamaño uniforme h-11 */}
                <form onSubmit={handleSave} className="space-y-4 mt-5">
                  {/* Campo 1: Instagram Business Account ID */}
                  <div>
                    <div className="h-5 flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        ID de la cuenta profesional de Instagram <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleOpenHelp('ig_id')}
                        className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 transition-colors"
                      >
                        <HelpCircle className="w-3 h-3" />
                        ¿Dónde encuentro este ID?
                      </button>
                    </div>
                    <input
                      type="text"
                      disabled={!prepAccountConfirmed}
                      value={form.igAccountId}
                      onChange={(e) => setForm({ ...form, igAccountId: e.target.value })}
                      onBlur={() => setTouched((prev) => ({ ...prev, igAccountId: true }))}
                      placeholder={prepAccountConfirmed ? 'Ej. 17841400123456789' : 'Confirma los requisitos arriba para ingresar datos'}
                      className={cn(
                        'w-full h-11 px-4 bg-white dark:bg-slate-800/80 border rounded-xl font-mono text-sm text-slate-900 dark:text-white placeholder-slate-400 transition-all outline-none',
                        !prepAccountConfirmed && 'opacity-50 cursor-not-allowed bg-slate-100/70 dark:bg-slate-800/40',
                        touched.igAccountId && errors.igAccountId && prepAccountConfirmed
                          ? 'border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                          : 'border-slate-200 dark:border-slate-700 focus:border-slate-900 dark:focus:border-slate-300 focus:ring-4 focus:ring-slate-500/10'
                      )}
                    />
                    <div className="flex items-center justify-between mt-1 min-h-[16px]">
                      <p className="text-[11px] text-slate-400">
                        Identificador de tu cuenta profesional de Instagram.
                      </p>
                      {touched.igAccountId && errors.igAccountId && prepAccountConfirmed && (
                        <p className="text-[11px] font-semibold text-rose-500 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          {errors.igAccountId}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Campo 2: Facebook Page ID */}
                  <div>
                    <div className="h-5 flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        ID de la página de Facebook <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleOpenHelp('page_id')}
                        className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 transition-colors"
                      >
                        <HelpCircle className="w-3 h-3" />
                        ¿Cómo encuentro el ID?
                      </button>
                    </div>
                    <input
                      type="text"
                      disabled={!prepAccountConfirmed}
                      value={form.facebookPageId}
                      onChange={(e) => setForm({ ...form, facebookPageId: e.target.value })}
                      onBlur={() => setTouched((prev) => ({ ...prev, facebookPageId: true }))}
                      placeholder={prepAccountConfirmed ? 'Ej. 102938475610293' : 'Confirma los requisitos arriba para ingresar datos'}
                      className={cn(
                        'w-full h-11 px-4 bg-white dark:bg-slate-800/80 border rounded-xl font-mono text-sm text-slate-900 dark:text-white placeholder-slate-400 transition-all outline-none',
                        !prepAccountConfirmed && 'opacity-50 cursor-not-allowed bg-slate-100/70 dark:bg-slate-800/40',
                        touched.facebookPageId && errors.facebookPageId && prepAccountConfirmed
                          ? 'border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                          : 'border-slate-200 dark:border-slate-700 focus:border-slate-900 dark:focus:border-slate-300 focus:ring-4 focus:ring-slate-500/10'
                      )}
                    />
                    <div className="flex items-center justify-between mt-1 min-h-[16px]">
                      <p className="text-[11px] text-slate-400">
                        Debe corresponder a la página vinculada con tu cuenta profesional de Instagram.
                      </p>
                      {touched.facebookPageId && errors.facebookPageId && prepAccountConfirmed && (
                        <p className="text-[11px] font-semibold text-rose-500 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          {errors.facebookPageId}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Campo 3: Access Token de Meta */}
                  <div>
                    <div className="h-5 flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Token de acceso de Meta <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleOpenHelp('token')}
                        className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 transition-colors"
                      >
                        <HelpCircle className="w-3 h-3" />
                        ¿Cómo generar el token?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showToken ? 'text' : 'password'}
                        disabled={!prepAccountConfirmed}
                        value={form.accessToken}
                        onChange={(e) => setForm({ ...form, accessToken: e.target.value })}
                        onBlur={() => setTouched((prev) => ({ ...prev, accessToken: true }))}
                        placeholder={prepAccountConfirmed ? 'EAA...' : 'Confirma los requisitos arriba para ingresar datos'}
                        className={cn(
                          'w-full h-11 px-4 pr-11 bg-white dark:bg-slate-800/80 border rounded-xl font-mono text-sm text-slate-900 dark:text-white placeholder-slate-400 transition-all outline-none',
                          !prepAccountConfirmed && 'opacity-50 cursor-not-allowed bg-slate-100/70 dark:bg-slate-800/40',
                          touched.accessToken && errors.accessToken && prepAccountConfirmed
                            ? 'border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                            : 'border-slate-200 dark:border-slate-700 focus:border-slate-900 dark:focus:border-slate-300 focus:ring-4 focus:ring-slate-500/10'
                        )}
                      />
                      <button
                        type="button"
                        disabled={!prepAccountConfirmed}
                        onClick={() => setShowToken(!showToken)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        title={showToken ? 'Ocultar token' : 'Mostrar token'}
                      >
                        {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex items-center justify-between mt-1 min-h-[16px]">
                      <p className="text-[11px] text-slate-400">
                        Pega el token generado en Meta para autorizar la integración.
                      </p>
                      {touched.accessToken && errors.accessToken && prepAccountConfirmed && (
                        <p className="text-[11px] font-semibold text-rose-500 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          {errors.accessToken}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Campo 4: Nombre para identificar la cuenta (opcional) */}
                  <div>
                    <div className="h-5 flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Nombre para identificar la cuenta <span className="text-slate-400 font-normal">(opcional)</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      disabled={!prepAccountConfirmed}
                      value={form.displayName}
                      onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                      placeholder="Ej. Instagram Grupo SC"
                      className={cn(
                        'w-full h-11 px-4 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:border-slate-900 dark:focus:border-slate-300 focus:ring-4 focus:ring-slate-500/10 transition-all outline-none',
                        !prepAccountConfirmed && 'opacity-50 cursor-not-allowed bg-slate-100/70 dark:bg-slate-800/40'
                      )}
                    />
                    <div className="flex items-center justify-between mt-1 min-h-[16px]">
                      <p className="text-[11px] text-slate-400">
                        Nombre interno que se mostrará para identificar esta conexión.
                      </p>
                    </div>
                  </div>

                  {/* ── BOTONES DE ACCIÓN PRINCIPALES ── */}
                  <div className="pt-2">
                    <div className="flex flex-col sm:flex-row gap-3">
                      {existingConnection && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowForm(false);
                            setTouched({ igAccountId: false, facebookPageId: false, accessToken: false });
                          }}
                          disabled={loading}
                          className="h-11 px-5 flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50 shrink-0"
                        >
                          Cancelar
                        </button>
                      )}

                      <button
                        type="submit"
                        disabled={loading || !prepAccountConfirmed}
                        className="flex-1 h-11 flex items-center justify-center gap-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl font-black text-xs uppercase tracking-wider shadow-sm transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:scale-100"
                      >
                        {loading ? (
                          <>
                            <Loader size="xs" />
                            <span>Verificando credenciales con Meta...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Verificar y conectar Instagram</span>
                          </>
                        )}
                      </button>
                    </div>

                    <p className="text-center text-[11px] text-slate-400 dark:text-slate-500 mt-3 leading-relaxed">
                      Las credenciales se verificarán con la API de Meta. La configuración del webhook dependerá de que la validación y los requisitos de la integración se completen correctamente.
                    </p>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ── MODAL GUÍA DE CONEXIÓN ── */}
          <Modal
            open={helpModalOpen}
            onClose={() => setHelpModalOpen(false)}
            title="Guía de Integración con Instagram"
            subtitle="Paso a paso para configurar Meta Graph API"
            size="lg"
            icon={
              <div className="w-10 h-10 bg-slate-100 dark:bg-slate-800 rounded-xl flex items-center justify-center text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                <FaInstagram size={20} />
              </div>
            }
          >
            <div className="space-y-4">
              {/* Pestañas del modal */}
              <div className="flex border-b border-slate-200 dark:border-slate-800 overflow-x-auto gap-2 pb-2">
                <button
                  type="button"
                  onClick={() => setActiveHelpTab('general')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap',
                    activeHelpTab === 'general'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  Paso a paso general
                </button>
                <button
                  type="button"
                  onClick={() => setActiveHelpTab('ig_id')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap',
                    activeHelpTab === 'ig_id'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  Instagram Business ID
                </button>
                <button
                  type="button"
                  onClick={() => setActiveHelpTab('page_id')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap',
                    activeHelpTab === 'page_id'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  Facebook Page ID
                </button>
                <button
                  type="button"
                  onClick={() => setActiveHelpTab('token')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap',
                    activeHelpTab === 'token'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  Token de Meta y Permisos
                </button>
              </div>

              {/* Contenido pestaña: General */}
              {activeHelpTab === 'general' && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <p className="text-slate-600 dark:text-slate-300">
                    Sigue esta secuencia para autorizar a tu bot de Grupo SC en la plataforma de Meta:
                  </p>
                  <ol className="space-y-2.5 list-decimal list-inside text-slate-700 dark:text-slate-300">
                    <li className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                      <strong>Convertir cuenta a Profesional:</strong> En la app de Instagram, ve a Configuración &gt; Tipo de cuenta y herramientas &gt; Cambiar a cuenta profesional (Negocio o Creador).
                    </li>
                    <li className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                      <strong>Vincular a una Página de Facebook:</strong> Desde Instagram o Meta Business Suite, enlaza la cuenta con la Fan Page que administras.
                    </li>
                    <li className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                      <strong>Crear App en Meta for Developers:</strong> Accede a <a href="https://developers.facebook.com" target="_blank" rel="noopener noreferrer" className="text-slate-900 dark:text-white underline font-bold">developers.facebook.com</a>, crea una app tipo "Negocios" y agrega el producto "Instagram Graph API".
                    </li>
                    <li className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                      <strong>Generar Credenciales y Token:</strong> Otorga los permisos <code className="bg-slate-200 dark:bg-slate-700 px-1 py-0.5 rounded">instagram_manage_messages</code> y <code className="bg-slate-200 dark:bg-slate-700 px-1 py-0.5 rounded">pages_messaging</code>, copia los IDs y el token en este formulario.
                    </li>
                  </ol>
                </div>
              )}

              {/* Contenido pestaña: Instagram ID */}
              {activeHelpTab === 'ig_id' && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <h4 className="font-bold text-slate-900 dark:text-white">
                    ¿Dónde encontrar tu Instagram Business Account ID?
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    El ID de cuenta profesional es un identificador numérico único (generalmente de 17 dígitos, e.g. <code className="font-mono font-bold text-slate-900 dark:text-white">17841400123456789</code>).
                  </p>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                    <p className="font-bold text-slate-800 dark:text-slate-200">Método 1: Meta Business Suite</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Entra a <a href="https://business.facebook.com" target="_blank" rel="noopener noreferrer" className="text-slate-900 dark:text-white underline font-bold">business.facebook.com</a> &gt; Configuración del negocio &gt; Cuentas de Instagram. Selecciona tu cuenta y copia el ID mostrado debajo de tu nombre.
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                    <p className="font-bold text-slate-800 dark:text-slate-200">Método 2: Graph API Explorer</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Ejecuta la consulta GET: <code className="font-mono bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded text-[11px]">me/accounts?fields=instagram_business_account&#123;id,name&#125;</code> para obtener el ID exacto.
                    </p>
                  </div>
                </div>
              )}

              {/* Contenido pestaña: Page ID */}
              {activeHelpTab === 'page_id' && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <h4 className="font-bold text-slate-900 dark:text-white">
                    ¿Cómo obtener el ID de la Página de Facebook?
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Es el identificador numérico de la página de Facebook a la que está vinculada tu cuenta de Instagram.
                  </p>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                    <p className="font-bold text-slate-800 dark:text-slate-200">Desde Facebook Web:</p>
                    <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-400">
                      <li>Ingresa a tu Página con tu perfil de administrador.</li>
                      <li>Dirígete a la pestaña <strong>"Información"</strong> (About).</li>
                      <li>En la sección <strong>"Transparencia de la página"</strong>, encontrarás el <strong>ID de la página</strong> (ej. 102938475610293).</li>
                    </ol>
                  </div>
                </div>
              )}

              {/* Contenido pestaña: Token */}
              {activeHelpTab === 'token' && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <h4 className="font-bold text-slate-900 dark:text-white">
                    Generación de Token de Acceso en Meta
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Para que la plataforma pueda enviar y recibir mensajes a través de los webhooks, se requiere un Access Token con los permisos autorizados.
                  </p>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
                    <p className="font-bold text-slate-900 dark:text-white">Permisos imprescindibles:</p>
                    <ul className="list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                      <li>instagram_manage_messages (leer y responder mensajes DMs)</li>
                      <li>pages_messaging (intercambio de eventos y webhooks)</li>
                      <li>pages_show_list (listar páginas vinculadas)</li>
                      <li>pages_read_engagement (seguimiento de conversaciones)</li>
                    </ul>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                    <strong>Recomendación:</strong> Te sugerimos generar un <em>System User Token</em> o un <em>Long-Lived Token</em> desde el Administrador comercial de Meta para que no expire a las pocas horas.
                  </p>
                </div>
              )}
            </div>
          </Modal>

          {/* ── MODAL CONFIRMAR DESCONEXIÓN / CERRAR SESIÓN ── */}
          <Modal
            open={showConfirmDisconnect}
            onClose={() => setShowConfirmDisconnect(false)}
            title="¿Cerrar sesión de Instagram?"
            subtitle="Esta acción desvinculará la cuenta y cancelará las automatizaciones"
            size="sm"
            icon={
              <div className="w-10 h-10 bg-rose-100 dark:bg-rose-950/40 rounded-xl flex items-center justify-center text-rose-500 border border-rose-200 dark:border-rose-800/40">
                <AlertTriangle className="w-5 h-5" />
              </div>
            }
            footer={
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowConfirmDisconnect(false)}
                  disabled={loading}
                  className="flex-1 h-11 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-slate-200 dark:hover:bg-slate-700 transition-all border border-slate-200 dark:border-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={loading}
                  className="flex-1 h-11 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
                >
                  {loading ? (
                    <>
                      <Loader size="xs" />
                      <span>Cerrando sesión...</span>
                    </>
                  ) : (
                    'Sí, cerrar sesión'
                  )}
                </button>
              </div>
            }
          >
            <div className="text-center py-2 space-y-2">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Al cerrar la sesión se eliminará el registro de conexión y se cancelarán los webhooks de Meta.
                Los bots dejarán de responder a los mensajes directos de Instagram.
              </p>
              <p className="text-[11px] text-slate-400">
                Podrás volver a vincular la cuenta en cualquier momento introduciendo nuevas credenciales.
              </p>
            </div>
          </Modal>
        </ConnectionLayout>
      </PageBody>
    </PageContainer>
  );
};
