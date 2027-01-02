import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ComponentType, ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Settings as SettingsIcon, Save, CheckCircle, User, Building2, MessageSquare, Mail,
  CreditCard, Users, ShieldCheck, Shield, Brain, BookOpen, PlugZap, ArrowRight,
  ExternalLink, Plus, Trash2, Clock, LogOut, ShieldAlert, Lock, History, PanelLeft,
} from 'lucide-react';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger, FaTiktok } from 'react-icons/fa';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { Dropdown } from '../../../components/ui/Dropdown';
import { LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { PageBody } from '../../../components/layout/PageBody';
import {
  getAIProviders, getKnowledgeBases, getSubscription, recoverPassword,
} from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { WorkspaceBranding } from '../components/WorkspaceBranding';
import { TeamManagement } from '../components/TeamManagement';
import { NavigationPreferences } from '../components/NavigationPreferences';
import { Loader } from '../../../components/ui/Loader';
import type { PlatformType } from '../../../contexts/ConnectionsContext';

const Organizations = lazy(() => import('../../crm/pages/Organizations').then((m) => ({ default: m.Organizations })));
const RolesPermissions = lazy(() => import('../../system/pages/RolesPermissions').then((m) => ({ default: m.RolesPermissions })));
const AuditLogs = lazy(() => import('../../system/pages/AuditLogs').then((m) => ({ default: m.AuditLogs })));

type SectionId =
  | 'profile' | 'workspace-nav' | 'workspace' | 'business-profile' | 'chat' | 'email' | 'billing' | 'users' | 'business-hours'
  | 'security-profile' | 'security-workspace' | 'ai' | 'knowledge' | 'integrations'
  | 'organizations' | 'roles-permissions' | 'audit-logs';

interface NavItem {
  id: SectionId;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permission?: string;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Perfil',
    items: [
      { id: 'profile', label: 'Configuración del perfil', icon: User },
      { id: 'workspace-nav', label: 'Personalización del espacio', icon: PanelLeft },
    ],
  },
  {
    label: 'Espacio de trabajo',
    items: [
      { id: 'workspace', label: 'Marca y dominio', icon: Building2, permission: 'settings.manage' },
      { id: 'business-profile', label: 'Perfil y módulos del negocio', icon: Building2, permission: 'settings.manage' },
      { id: 'chat', label: 'Configuración de chat', icon: MessageSquare, permission: 'conversations.respond' },
      { id: 'email', label: 'Configuración de correo', icon: Mail, permission: 'settings.manage' },
      { id: 'business-hours', label: 'Horarios de atención', icon: Clock, permission: 'automations.read' },
      { id: 'billing', label: 'Facturación', icon: CreditCard, permission: 'billing.read' },
      { id: 'users', label: 'Gestión de usuarios', icon: Users, permission: 'team.read' },
    ],
  },
  {
    label: 'Seguridad',
    items: [
      { id: 'security-profile', label: 'Seguridad del perfil', icon: ShieldCheck },
      { id: 'security-workspace', label: 'Seguridad del espacio', icon: Shield, permission: 'settings.manage' },
    ],
  },
  {
    label: 'IA',
    items: [
      { id: 'ai', label: 'IA de la plataforma', icon: Brain, permission: 'platform.manage' },
      { id: 'knowledge', label: 'Fuentes de conocimiento', icon: BookOpen, permission: 'knowledge.read' },
    ],
  },
  {
    label: 'Integraciones y canales',
    items: [{ id: 'integrations', label: 'Centro de integraciones', icon: PlugZap, permission: 'integrations.read' }],
  },
  {
    label: 'Administración',
    items: [
      { id: 'organizations', label: 'Organizaciones', icon: ShieldAlert, permission: 'platform.manage' },
      { id: 'roles-permissions', label: 'Roles y Permisos', icon: Lock, permission: 'team.read' },
      { id: 'audit-logs', label: 'Auditoría', icon: History, permission: 'settings.manage' },
    ],
  },
];

const PROFILE_KEY = 'sparkbot_profile_settings';
const EMAIL_KEY = 'sparkbot_email_settings';
const QUICK_REPLIES_KEY = 'sparkbot_quick_replies';
const DEFAULT_QUICK_REPLIES = ['Gracias', 'Perfecto', 'Enviado', 'Confirmado', 'Te llamo'];

const readStorage = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
};

const SectionCard = ({ title, description, action, children }: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <div className="bg-white dark:bg-dark-card/60 rounded-2xl p-5 md:p-6 shadow-sm border border-gray-100 dark:border-white/5">
    <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h2 className="text-base md:text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
        {description && <p className={`${LIST_SECONDARY} mt-0.5`}>{description}</p>}
      </div>
      {action}
    </div>
    {children}
  </div>
);

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-2">
    <label className={`${LIST_HEADER} ml-1 block`}>{label}</label>
    {children}
  </div>
);

const inputClass = 'w-full px-4 py-3 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder:text-slate-400';

const primaryButtonClass = 'flex items-center gap-2 px-6 py-3 rounded-2xl font-black text-[11px] uppercase tracking-widest transition-all bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 hover:shadow-xl hover:shadow-accent-500/20 active:scale-95 disabled:opacity-60 disabled:cursor-default';

const linkButtonClass = 'inline-flex items-center gap-2 whitespace-nowrap px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-[11px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-200 hover:border-accent-500/50 hover:text-accent-500 transition-all';

const Toggle = ({ checked, onChange, label, hint }: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
}) => (
  <label className="flex items-center justify-between gap-4 cursor-pointer">
    <span className="min-w-0">
      <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
      {hint && <span className="block text-[11px] text-slate-400 mt-0.5">{hint}</span>}
    </span>
    <span className="relative shrink-0">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="block w-10 h-6 rounded-full bg-slate-200 dark:bg-slate-700 peer-checked:bg-accent-500 transition-colors" />
      <span className="absolute left-1 top-1 w-4 h-4 rounded-full bg-white transition-transform peer-checked:translate-x-4" />
    </span>
  </label>
);

const StatusPill = ({ status }: { status?: string }) => {
  const tone = status === 'connected'
    ? { label: 'Conectado', box: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' }
    : status === 'error' || status === 'error_sync'
      ? { label: 'Error', box: 'bg-red-500/10 text-red-600 dark:text-red-400', dot: 'bg-red-500' }
      : status === 'connecting' || status === 'pending'
        ? { label: 'Pendiente', box: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' }
        : { label: 'Desconectado', box: 'bg-slate-500/10 text-slate-500 dark:text-slate-400', dot: 'bg-slate-400' };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[9px] font-black uppercase tracking-widest shrink-0 ${tone.box}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
      {tone.label}
    </span>
  );
};

/* ---------------------------------- Perfil --------------------------------- */

const ProfileSection = ({ user }: { user: ReturnType<typeof useAuth>['user'] }) => {
  const { addNotification } = useNotifications();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState(() => {
    const stored = readStorage(PROFILE_KEY, {
      fullName: '', email: '', phone: '', language: 'es', timezone: 'America/Lima',
    });
    return {
      ...stored,
      fullName: stored.fullName || user?.full_name || '',
      email: stored.email || user?.email || '',
    };
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem(PROFILE_KEY, JSON.stringify(form));
    setSaved(true);
    addNotification({ type: 'success', title: 'Perfil actualizado', message: 'Tus datos se guardaron correctamente.' });
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <SectionCard title="Información personal" description="Actualiza tus datos básicos y preferencias regionales.">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Nombre completo">
            <input type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Tu nombre completo" className={inputClass} />
          </Field>
          <Field label="Correo electrónico">
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="ejemplo@correo.com" className={inputClass} />
          </Field>
          <Field label="Teléfono">
            <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+51 999 999 999" className={inputClass} />
          </Field>
          <Field label="Rol en el sistema">
            <input type="text" disabled value={user?.role || 'Usuario'} className="w-full px-4 py-3 bg-gray-100 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded-xl outline-none text-sm text-gray-500 cursor-not-allowed capitalize" />
          </Field>
          <Field label="Idioma de la interfaz">
            <Dropdown
              value={form.language}
              onChange={(value) => setForm({ ...form, language: value })}
              options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'Inglés' }]}
            />
          </Field>
          <Field label="Zona horaria">
            <Dropdown
              value={form.timezone}
              onChange={(value) => setForm({ ...form, timezone: value })}
              options={[
                { value: 'America/Lima', label: 'Lima (GMT-5)' },
                { value: 'America/Bogota', label: 'Bogotá (GMT-5)' },
                { value: 'America/Mexico_City', label: 'Ciudad de México (GMT-6)' },
                { value: 'Europe/Madrid', label: 'Madrid (GMT+1)' },
              ]}
            />
          </Field>
        </div>
        <div className="flex justify-end pt-6">
          <button type="submit" disabled={saved} className={primaryButtonClass}>
            {saved ? <CheckCircle size={16} /> : <Save size={16} />}
            {saved ? 'Guardado' : 'Guardar perfil'}
          </button>
        </div>
      </SectionCard>
    </form>
  );
};

/* -------------------------------- Espacio ---------------------------------- */

/* ---------------------------------- Chat ----------------------------------- */

const ChatSection = () => {
  const [quickReplies, setQuickReplies] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(QUICK_REPLIES_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.every((r) => typeof r === 'string')) return parsed;
    } catch { /* usa valores por defecto */ }
    return DEFAULT_QUICK_REPLIES;
  });
  const [draft, setDraft] = useState('');

  const persist = (next: string[]) => {
    setQuickReplies(next);
    localStorage.setItem(QUICK_REPLIES_KEY, JSON.stringify(next));
  };

  const addReply = () => {
    const value = draft.trim();
    if (!value || quickReplies.includes(value)) return;
    persist([...quickReplies, value]);
    setDraft('');
  };

  return (
    <div className="space-y-4">
      <SectionCard
        title="Mensajes rápidos"
        description="Aparecen en el botón de rayo del compositor en Conversaciones."
        action={<Link to="/conversations" className={linkButtonClass}>Abrir chat <ExternalLink className="w-3.5 h-3.5" /></Link>}
      >
        <div className="flex gap-2 mb-4">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addReply(); } }}
            placeholder="Nuevo mensaje rápido..."
            className={inputClass}
          />
          <button
            type="button"
            onClick={addReply}
            disabled={!draft.trim()}
            className="shrink-0 px-4 rounded-xl bg-accent-500 text-white font-black text-[11px] uppercase tracking-widest hover:brightness-110 transition-all disabled:opacity-40 disabled:cursor-default flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Agregar
          </button>
        </div>
        {quickReplies.length === 0 ? (
          <p className={`${LIST_SECONDARY} py-4 text-center`}>Sin mensajes rápidos.</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {quickReplies.map((reply) => (
              <li key={reply} className="flex items-center justify-between gap-3 py-2.5">
                <span className={LIST_PRIMARY}>{reply}</span>
                <button
                  type="button"
                  onClick={() => persist(quickReplies.filter((r) => r !== reply))}
                  title="Eliminar"
                  className="p-1.5 text-slate-300 dark:text-slate-600 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Apariencia del chat" description="Fondo, color de acento y tema de la conversación.">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className={LIST_SECONDARY}>El tema del chat se personaliza desde el encabezado de cada conversación.</p>
          <Link to="/conversations" className={linkButtonClass}>Personalizar apariencia <ArrowRight className="w-3.5 h-3.5" /></Link>
        </div>
      </SectionCard>
    </div>
  );
};

/* --------------------------------- Correo ---------------------------------- */

const EmailSection = ({ user }: { user: ReturnType<typeof useAuth>['user'] }) => {
  const { addNotification } = useNotifications();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState(() => {
    const stored = readStorage(EMAIL_KEY, { senderName: '', senderEmail: '', notifyMessages: true, notifySummary: false });
    return {
      ...stored,
      senderName: stored.senderName || user?.full_name || '',
      senderEmail: stored.senderEmail || user?.email || '',
    };
  });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem(EMAIL_KEY, JSON.stringify(form));
    setSaved(true);
    addNotification({ type: 'success', title: 'Correo actualizado', message: 'La configuración de correo se guardó.' });
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <SectionCard
        title="Remitente y avisos"
        description="Datos con los que se firman y notifican tus correos."
        action={<Link to="/email" className={linkButtonClass}>Abrir correo <ExternalLink className="w-3.5 h-3.5" /></Link>}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Nombre del remitente">
            <input type="text" value={form.senderName} onChange={(e) => setForm({ ...form, senderName: e.target.value })} placeholder="Tu nombre o el de tu empresa" className={inputClass} />
          </Field>
          <Field label="Correo de envío">
            <input type="email" value={form.senderEmail} onChange={(e) => setForm({ ...form, senderEmail: e.target.value })} placeholder="correo@empresa.com" className={inputClass} />
          </Field>
        </div>
        <div className="space-y-4 pt-5 mt-5 border-t border-gray-100 dark:border-white/5">
          <Toggle
            checked={form.notifyMessages}
            onChange={(value) => setForm({ ...form, notifyMessages: value })}
            label="Avisos de nuevos mensajes"
            hint="Recibe un correo cuando llegue un mensaje sin atender."
          />
          <Toggle
            checked={form.notifySummary}
            onChange={(value) => setForm({ ...form, notifySummary: value })}
            label="Resumen diario"
            hint="Un correo con el resumen de conversaciones del día."
          />
        </div>
        <div className="flex justify-end pt-6">
          <button type="submit" disabled={saved} className={primaryButtonClass}>
            {saved ? <CheckCircle size={16} /> : <Save size={16} />}
            {saved ? 'Guardado' : 'Guardar correo'}
          </button>
        </div>
      </SectionCard>
    </form>
  );
};

/* -------------------------------- Facturación ------------------------------ */

const BillingSection = ({ organizationId }: { organizationId: string | null }) => {
  const { organizationId: activeOrgId } = useAuth();
  const subscriptionQuery = useQuery({
    queryKey: queryKeys.billing.subscription(activeOrgId, organizationId || ''),
    queryFn: () => getSubscription(organizationId!),
    enabled: !!organizationId,
    staleTime: 60 * 1000,
  });
  const planName = subscriptionQuery.data?.plan?.name || subscriptionQuery.data?.plan_name || subscriptionQuery.data?.planName || null;
  const loaded = !organizationId || !subscriptionQuery.isLoading;

  const rows = [
    { label: 'Plan y suscripción', hint: 'Estado del plan contratado y ciclo de renovación.', to: '/billing' },
    { label: 'Planes disponibles', hint: 'Compara y cambia de plan.', to: '/billing/plans' },
    { label: 'Métodos de pago', hint: 'Tarjetas y datos de cobro.', to: '/billing/payments' },
    { label: 'Uso y límites', hint: 'Consumo de mensajes y recursos del período.', to: '/billing/usage' },
  ];

  return (
    <SectionCard title="Facturación" description={loaded ? (planName ? `Plan actual: ${planName}` : 'Sin suscripción activa registrada.') : 'Consultando suscripción...'}>
      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {rows.map((row) => (
          <li key={row.to}>
            <Link to={row.to} className="flex items-center justify-between gap-4 py-3.5 group">
              <span className="min-w-0">
                <span className={`${LIST_PRIMARY} block group-hover:text-accent-500 transition-colors`}>{row.label}</span>
                <span className={`${LIST_SECONDARY} block`}>{row.hint}</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-accent-500 group-hover:translate-x-0.5 transition-all shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
};

const BusinessHoursSection = () => (
  <SectionCard
    title="Horarios de atención"
    description="Días laborales, horas de apertura y respuestas fuera de horario."
    action={<Link to="/business-hours" className={linkButtonClass}>Gestionar horarios <ArrowRight className="w-3.5 h-3.5" /></Link>}
  >
    <div className="flex items-start gap-3 rounded-xl bg-gray-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 p-4">
      <span className="w-9 h-9 rounded-xl bg-accent-500/10 text-accent-500 flex items-center justify-center shrink-0">
        <Clock className="w-4 h-4" />
      </span>
      <div className="min-w-0">
        <p className={LIST_PRIMARY}>Disponibilidad de atención</p>
        <p className={`${LIST_SECONDARY} mt-0.5`}>Configura cuándo el equipo atiende y qué responde el sistema fuera de ese horario.</p>
      </div>
    </div>
  </SectionCard>
);

/* --------------------------------- Usuarios -------------------------------- */

/* -------------------------------- Seguridad -------------------------------- */

const SecurityProfileSection = ({ user }: { user: ReturnType<typeof useAuth>['user'] }) => {
  const { addNotification } = useNotifications();
  const { logout } = useAuth();
  const [sending, setSending] = useState(false);

  const sendResetLink = async () => {
    if (!user?.email) return;
    setSending(true);
    try {
      await recoverPassword(user.email);
      addNotification({ type: 'success', title: 'Enlace enviado', message: `Revisa ${user.email} para restablecer tu contraseña.` });
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo enviar el enlace de restablecimiento.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard title="Contraseña" description="Enviamos un enlace seguro para restablecer el acceso a tu cuenta.">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-gray-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{user?.email || 'Sin correo registrado'}</p>
            <p className={LIST_SECONDARY}>Correo asociado a tu cuenta</p>
          </div>
          <button type="button" onClick={sendResetLink} disabled={sending || !user?.email} className={linkButtonClass}>
            {sending ? 'Enviando...' : 'Cambiar contraseña'}
          </button>
        </div>
      </SectionCard>

      <SectionCard
        title="Sesión"
        description="Cierra la sesión actual para ingresar con otro usuario."
        action={
          <button type="button" onClick={logout} className="inline-flex items-center gap-2 whitespace-nowrap px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-500/20 text-[11px] font-black uppercase tracking-widest text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-all">
            <LogOut className="w-4 h-4" />
            Cerrar sesión
          </button>
        }
      >
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <dt className={LIST_HEADER}>Usuario</dt>
            <dd className={`${LIST_PRIMARY} mt-1`}>{user?.full_name || user?.email}</dd>
          </div>
          <div>
            <dt className={LIST_HEADER}>Rol</dt>
            <dd className={`${LIST_PRIMARY} mt-1 capitalize`}>{user?.role || '—'}</dd>
          </div>
        </dl>
      </SectionCard>
    </div>
  );
};

const SecurityWorkspaceSection = ({ organizationId }: { organizationId: string | null }) => {
  const rows = [
    { label: 'Roles y permisos', hint: 'Define qué puede hacer cada rol dentro del espacio.', to: '/roles-permissions', icon: ShieldCheck },
    { label: 'Registros de auditoría', hint: 'Historial de acciones de los usuarios del espacio.', to: '/audit-logs', icon: Shield },
  ];

  return (
    <div className="space-y-4">
      <SectionCard title="Control de acceso" description="Administra roles, permisos y trazabilidad del espacio.">
        <ul className="divide-y divide-gray-100 dark:divide-white/5">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <li key={row.to}>
                <Link to={row.to} className="flex items-center gap-3 py-3.5 group">
                  <span className="w-9 h-9 rounded-xl bg-accent-500/10 text-accent-500 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`${LIST_PRIMARY} block group-hover:text-accent-500 transition-colors`}>{row.label}</span>
                    <span className={`${LIST_SECONDARY} block`}>{row.hint}</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-accent-500 transition-colors shrink-0" />
                </Link>
              </li>
            );
          })}
        </ul>
      </SectionCard>

      <SectionCard title="Identidad del espacio" description="Identificador único usado por las integraciones conectadas.">
        <code className="block px-4 py-3 rounded-xl bg-gray-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 break-all">
          {organizationId || 'Sin organización'}
        </code>
      </SectionCard>
    </div>
  );
};

/* ----------------------------------- IA ------------------------------------ */

const AI_PROVIDER_LABELS: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  llama: 'Groq / Llama',
  local: 'Ollama local',
};

const AISection = () => {
  const { organizationId } = useAuth();
  const providersQuery = useQuery({
    queryKey: queryKeys.ai.providers(),
    queryFn: () => getAIProviders(),
    staleTime: 60 * 1000,
  });
  const configured = (Array.isArray(providersQuery.data) ? providersQuery.data : [])
    .filter((p: any) => p?.configured)
    .map((p: any) => AI_PROVIDER_LABELS[p.provider] || p.provider);
  const loading = providersQuery.isLoading;

  return (
    <div className="space-y-4">
      <SectionCard
        title="Proveedores de IA de la plataforma"
        description="Configuración central que administra solo el superadministrador. Las organizaciones usan estos modelos sin ver ni copiar las credenciales."
        action={<Link to="/ai/providers" className={linkButtonClass}>Configurar proveedores <ArrowRight className="w-3.5 h-3.5" /></Link>}
      >
        {loading ? (
          <div className="py-6 flex justify-center"><Loader size="sm" /></div>
        ) : configured.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <Brain className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <p className={LIST_SECONDARY}>Aún no hay proveedores configurados.</p>
            <p className={LIST_SECONDARY}>La plataforma agrega aquí sus credenciales; las empresas no administran claves globales.</p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {configured.map((name) => (
              <span key={name} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-black uppercase tracking-widest">
                <CheckCircle className="w-3.5 h-3.5" />
                {name}
              </span>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Asistentes y automatizaciones" description="Las automatizaciones usan el proveedor de IA configurado.">
        <Link to="/flow-manager" className={linkButtonClass}>Abrir automatizaciones <ArrowRight className="w-3.5 h-3.5" /></Link>
      </SectionCard>
    </div>
  );
};

/* ----------------------------- Conocimiento -------------------------------- */

interface KnowledgeBaseSummary {
  id: string;
  name: string;
  documentCount?: number;
}

const KnowledgeSection = () => {
  const { organizationId } = useAuth();
  const basesQuery = useQuery({
    queryKey: queryKeys.knowledge.bases(organizationId),
    queryFn: () => getKnowledgeBases(),
    staleTime: 60 * 1000,
  });
  const bases: KnowledgeBaseSummary[] = Array.isArray(basesQuery.data) ? basesQuery.data : [];
  const loading = basesQuery.isLoading;

  return (
    <div className="space-y-4">
      <SectionCard
        title="Fuentes de conocimiento"
        description="Documentos que alimentan las respuestas de tus agentes de IA."
        action={<Link to="/knowledge-bases" className={linkButtonClass}>Gestionar fuentes <ArrowRight className="w-3.5 h-3.5" /></Link>}
      >
        {loading ? (
          <p className={`${LIST_SECONDARY} py-6 text-center`}>Cargando fuentes...</p>
        ) : bases.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <BookOpen className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <p className={LIST_SECONDARY}>Sin fuentes de conocimiento registradas.</p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {bases.map((base) => (
              <li key={base.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-accent-500/10 text-accent-500 flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </span>
                  <span className={`${LIST_PRIMARY} truncate`}>{base.name}</span>
                </div>
                <span className={LIST_SECONDARY}>
                  {typeof base.documentCount === 'number' ? `${base.documentCount} documentos` : '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        title="Base de Conocimiento"
        description="Artículos y contenido para respuestas de atención y soporte."
        action={<Link to="/knowledge-bases" className={linkButtonClass}>Gestionar artículos <ArrowRight className="w-3.5 h-3.5" /></Link>}
      >
        <p className={LIST_SECONDARY}>Organiza la información que utilizan los agentes para responder a tus clientes.</p>
      </SectionCard>
    </div>
  );
};

/* ------------------------------ Integraciones ------------------------------ */

const CHANNELS: { id: PlatformType; name: string; description: string; route: string; icon: ComponentType<{ size?: number; color?: string; className?: string }>; tone: string }[] = [
  { id: 'whatsapp', name: 'WhatsApp', description: 'QR o Cloud API', route: '/connections', icon: FaWhatsapp, tone: 'bg-emerald-500/10 text-emerald-500' },
  { id: 'telegram', name: 'Telegram', description: 'Token de BotFather', route: '/telegram-config', icon: FaTelegram, tone: 'bg-blue-500/10 text-blue-500' },
  { id: 'instagram', name: 'Instagram', description: 'Mensajes directos', route: '/instagram-config', icon: FaInstagram, tone: 'bg-pink-500/10 text-pink-500' },
  { id: 'facebook_messenger', name: 'Messenger', description: 'Facebook Platform', route: '/facebook-config', icon: FaFacebookMessenger, tone: 'bg-blue-600/10 text-blue-600' },
  { id: 'tiktok', name: 'TikTok', description: 'Mensajes directos', route: '/tiktok-config', icon: FaTiktok, tone: 'bg-slate-500/10 text-slate-600 dark:text-slate-300' },
];

const IntegrationsSection = () => {
  const { connections } = useConnections();

  return (
    <div className="space-y-4">
      <SectionCard
        title="Canales de mensajería"
        description="Conecta las redes por las que atiendes a tus clientes."
        action={<Link to="/connections" className={linkButtonClass}>Ver conexiones <ArrowRight className="w-3.5 h-3.5" /></Link>}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {CHANNELS.map((channel) => {
            const Icon = channel.icon;
            const connection = connections.find((c) => c.platform_type === channel.id);
            return (
              <Link
                key={channel.id}
                to={channel.route}
                className="group flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-accent-500/40 hover:shadow-sm transition-all"
              >
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${channel.tone}`}>
                  <Icon size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={LIST_PRIMARY}>{channel.name}</span>
                    <StatusPill status={connection?.status} />
                  </span>
                  <span className={`${LIST_SECONDARY} block mt-0.5`}>{channel.description}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="Correo" description="Bandeja y configuración de correo.">
        <div className="grid grid-cols-1 gap-3">
          <Link to="/email" className="group flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-accent-500/40 transition-all">
            <span className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className={`${LIST_PRIMARY} block`}>Correo</span>
              <span className={`${LIST_SECONDARY} block`}>Bandeja y firmas</span>
            </span>
            <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-accent-500 transition-colors shrink-0" />
          </Link>
        </div>
      </SectionCard>
    </div>
  );
};

/* ---------------------------------- Página --------------------------------- */

export const Settings = () => {
  const { user, organizationId, permissions } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navGroups = NAV_GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.permission || permissions.includes(item.permission)) }))
    .filter((group) => group.items.length > 0);
  const requested = searchParams.get('tab') as SectionId | null;
  const active: SectionId = navGroups.some((g) => g.items.some((i) => i.id === requested)) ? requested! : 'profile';

  const setActive = (id: SectionId) => {
    setSearchParams({ tab: id }, { replace: true });
  };

  const renderSection = () => {
    switch (active) {
      case 'workspace-nav': return <NavigationPreferences />;
      case 'workspace': return <WorkspaceBranding organizationId={organizationId} />;
        case 'business-profile': return <div className="space-y-4"><SectionCard title="Perfil y módulos del negocio" description="Ajusta el tipo de titular, rubro, descripción y los módulos visibles para toda la organización." action={<Link to="/business-setup" className={linkButtonClass}>Configurar negocio <ArrowRight className="h-3.5 w-3.5" /></Link>}><p className={LIST_SECONDARY}>La recomendación de IA usa la descripción para proponer una plantilla; un administrador confirma la selección y puede editarla después.</p></SectionCard><SectionCard title="Campos del negocio" description="Añade datos propios de tu actividad a clientes y citas, como placas, tratamientos o códigos internos." action={<Link to="/custom-fields" className={linkButtonClass}>Configurar campos <ArrowRight className="h-3.5 w-3.5" /></Link>}><p className={LIST_SECONDARY}>Los campos de clientes se pueden completar desde el perfil de cada contacto. Los campos de citas quedan disponibles para el siguiente paso de adaptación del calendario.</p></SectionCard></div>;
      case 'chat': return <ChatSection />;
      case 'email': return <EmailSection user={user} />;
      case 'business-hours': return <BusinessHoursSection />;
      case 'billing': return <BillingSection organizationId={organizationId} />;
      case 'users': return <TeamManagement organizationId={organizationId} />;
      case 'security-profile': return <SecurityProfileSection user={user} />;
      case 'security-workspace': return <SecurityWorkspaceSection organizationId={organizationId} />;
      case 'ai': return <AISection />;
      case 'knowledge': return <KnowledgeSection />;
      case 'integrations': return <IntegrationsSection />;
      case 'organizations': return <Suspense fallback={<Loader />}><Organizations embedded /></Suspense>;
      case 'roles-permissions': return <Suspense fallback={<Loader />}><RolesPermissions embedded /></Suspense>;
      case 'audit-logs': return <Suspense fallback={<Loader />}><AuditLogs embedded /></Suspense>;
      default: return <ProfileSection user={user} />;
    }
  };

  return (
    <div className="h-full flex flex-col animate-in fade-in duration-500">
      <PageBody>
        <div className="grid grid-cols-1 items-start gap-4 pt-4 md:pt-5 lg:grid-cols-[254px_minmax(0,1fr)] lg:gap-0">
          <aside className="hidden lg:block sticky top-4 bg-white dark:bg-dark-card/60 rounded-2xl border border-gray-100 dark:border-white/5 shadow-sm p-2">
            {navGroups.map((group) => (
              <div key={group.label} className="mb-1.5 last:mb-0">
                <p className="px-3 pt-2 pb-1 text-[9px] font-black uppercase tracking-widest text-slate-400">{group.label}</p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = active === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setActive(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[12px] font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500 ${
                        isActive
                          ? 'bg-accent-500/10 text-accent-600 dark:text-accent-400'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-accent-500' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </aside>

          <div className="lg:hidden -mx-1 overflow-x-auto custom-scrollbar">
            <div className="flex gap-1.5 px-1 pb-1 w-max">
              {navGroups.flatMap((group) => group.items).map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActive(item.id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 ${
                      isActive
                        ? 'bg-accent-500/10 text-accent-600 dark:text-accent-400 border-accent-500/30'
                        : 'bg-white dark:bg-dark-card/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <section className="min-w-0 pb-6 lg:ml-5 lg:min-h-[calc(100dvh-7.5rem)] lg:border-l lg:border-slate-200 lg:pl-5 dark:lg:border-slate-700">
            {renderSection()}
          </section>
        </div>
      </PageBody>
    </div>
  );
};
