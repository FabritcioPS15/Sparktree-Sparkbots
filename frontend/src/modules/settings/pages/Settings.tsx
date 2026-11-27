import { useEffect, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Settings as SettingsIcon, Save, CheckCircle, User, Building2, MessageSquare, Mail,
  CreditCard, Users, ShieldCheck, Shield, Brain, BookOpen, PlugZap, ArrowRight,
  ExternalLink, Plus, Trash2,
} from 'lucide-react';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger, FaTiktok } from 'react-icons/fa';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useConnections } from '../../../contexts/ConnectionsContext';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { Dropdown } from '../../../components/ui/Dropdown';
import { LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import {
  getKnowledgeBases, getSettings, getSubscription, getTeamUsers, recoverPassword, saveSettings,
} from '../../../services/api';
import type { PlatformType } from '../../../contexts/ConnectionsContext';

type SectionId =
  | 'profile' | 'workspace' | 'chat' | 'email' | 'billing' | 'users'
  | 'security-profile' | 'security-workspace' | 'ai' | 'knowledge' | 'integrations';

interface NavItem {
  id: SectionId;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Perfil',
    items: [{ id: 'profile', label: 'Configuración del perfil', icon: User }],
  },
  {
    label: 'Espacio de trabajo',
    items: [
      { id: 'workspace', label: 'Configuración del espacio', icon: Building2 },
      { id: 'chat', label: 'Configuración de chat', icon: MessageSquare },
      { id: 'email', label: 'Configuración de correo', icon: Mail },
      { id: 'billing', label: 'Facturación', icon: CreditCard },
      { id: 'users', label: 'Gestión de usuarios', icon: Users },
    ],
  },
  {
    label: 'Seguridad',
    items: [
      { id: 'security-profile', label: 'Seguridad del perfil', icon: ShieldCheck },
      { id: 'security-workspace', label: 'Seguridad del espacio', icon: Shield },
    ],
  },
  {
    label: 'IA',
    items: [
      { id: 'ai', label: 'Configuraciones de IA', icon: Brain },
      { id: 'knowledge', label: 'Fuentes de conocimiento', icon: BookOpen },
    ],
  },
  {
    label: 'Integraciones y canales',
    items: [{ id: 'integrations', label: 'Centro de integraciones', icon: PlugZap }],
  },
];

const PROFILE_KEY = 'sparkbot_profile_settings';
const EMAIL_KEY = 'sparkbot_email_settings';
const QUICK_REPLIES_KEY = 'sparkbot_quick_replies';
const AI_PROVIDERS_KEY = 'sparkbot_ai_providers';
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
    <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">{label}</label>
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

const WorkspaceSection = ({ organizationId }: { organizationId: string | null }) => {
  const { addNotification } = useNotifications();
  const [name, setName] = useState('');
  const [systemStatus, setSystemStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    getSettings()
      .then((data) => {
        if (!mounted) return;
        setName(data?.botName || '');
        setSystemStatus(data?.systemStatus || null);
      })
      .catch(() => {})
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveSettings({ botName: name.trim() });
      addNotification({ type: 'success', title: 'Espacio actualizado', message: 'La configuración del espacio se guardó.' });
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo guardar la configuración del espacio.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard title="Datos del espacio" description="Identidad del espacio de trabajo compartido por tu equipo.">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Nombre del espacio">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={loading ? 'Cargando...' : 'Nombre de tu empresa'} className={inputClass} />
          </Field>
          <Field label="Estado del sistema">
            <div className="h-[46px] px-4 flex items-center rounded-xl bg-gray-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
              <span className={`inline-flex items-center gap-2 text-sm font-bold capitalize ${systemStatus ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                <span className={`w-2 h-2 rounded-full ${systemStatus ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                {systemStatus || 'Sin datos'}
              </span>
            </div>
          </Field>
          <Field label="ID de organización">
            <button
              type="button"
              onClick={() => {
                if (!organizationId) return;
                navigator.clipboard?.writeText(organizationId);
                addNotification({ type: 'info', title: 'Copiado', message: 'El ID de la organización se copió al portapapeles.' });
              }}
              className="w-full px-4 py-3 rounded-xl bg-gray-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 text-left text-sm font-mono text-slate-600 dark:text-slate-300 hover:border-accent-500/40 transition-colors"
              title="Copiar ID"
            >
              {organizationId || 'Sin organización'}
            </button>
          </Field>
          <Field label="Canales conectados">
            <Link to="/settings?tab=integrations" className="h-[46px] px-4 flex items-center justify-between rounded-xl bg-gray-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-600 dark:text-slate-300 hover:border-accent-500/40 transition-colors">
              Centro de integraciones
              <ArrowRight className="w-4 h-4" />
            </Link>
          </Field>
        </div>
        <div className="flex justify-end pt-6">
          <button type="button" onClick={handleSave} disabled={saving || loading || !name.trim()} className={primaryButtonClass}>
            <Save size={16} />
            {saving ? 'Guardando...' : 'Guardar espacio'}
          </button>
        </div>
      </SectionCard>
    </div>
  );
};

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
  const [planName, setPlanName] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!organizationId) { setLoaded(true); return; }
    let mounted = true;
    getSubscription(organizationId)
      .then((data) => {
        if (mounted) setPlanName(data?.plan?.name || data?.plan_name || data?.planName || null);
      })
      .catch(() => {})
      .finally(() => { if (mounted) setLoaded(true); });
    return () => { mounted = false; };
  }, [organizationId]);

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

/* --------------------------------- Usuarios -------------------------------- */

interface TeamUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

const UsersSection = () => {
  const [team, setTeam] = useState<TeamUser[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    getTeamUsers()
      .then((users) => { if (mounted) setTeam(users as TeamUser[]); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return (
    <SectionCard
      title="Gestión de usuarios"
      description="Miembros de tu espacio de trabajo."
      action={<Link to="/admin/staff" className={linkButtonClass}>Gestionar equipo <ArrowRight className="w-3.5 h-3.5" /></Link>}
    >
      {loading ? (
        <p className={`${LIST_SECONDARY} py-6 text-center`}>Cargando usuarios...</p>
      ) : team.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <Users className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
          <p className={LIST_SECONDARY}>No hay usuarios registrados en este espacio.</p>
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-white/5">
          {team.map((member) => (
            <li key={member.id} className="flex items-center gap-3 py-3">
              <span className="w-8 h-8 rounded-full bg-accent-500/10 text-accent-500 flex items-center justify-center text-xs font-black shrink-0">
                {(member.name || member.email || '?').charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`${LIST_PRIMARY} truncate`}>{member.name || 'Sin nombre'}</p>
                <p className={`${LIST_SECONDARY} truncate`}>{member.email}</p>
              </div>
              <span className={`${LIST_SECONDARY} capitalize shrink-0`}>{member.role || '—'}</span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
};

/* -------------------------------- Seguridad -------------------------------- */

const SecurityProfileSection = ({ user }: { user: ReturnType<typeof useAuth>['user'] }) => {
  const { addNotification } = useNotifications();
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

      <SectionCard title="Sesión" description="Datos de la cuenta con la que estás conectado.">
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

      <SectionCard title="Identidad del espacio" description="Identificador único usado por integraciones y webhooks.">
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

const loadConfiguredProviders = (): string[] => {
  try {
    const raw = localStorage.getItem(AI_PROVIDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, { configured?: boolean }>;
    return Object.entries(parsed)
      .filter(([, state]) => state?.configured)
      .map(([key]) => AI_PROVIDER_LABELS[key] || key);
  } catch {
    return [];
  }
};

const AISection = () => {
  const [configured] = useState<string[]>(loadConfiguredProviders);

  return (
    <div className="space-y-4">
      <SectionCard
        title="Proveedores de IA"
        description="Modelos que responden en bots y automatizaciones."
        action={<Link to="/ai/providers" className={linkButtonClass}>Configurar proveedores <ArrowRight className="w-3.5 h-3.5" /></Link>}
      >
        {configured.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <Brain className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <p className={LIST_SECONDARY}>Aún no hay proveedores configurados.</p>
            <p className={LIST_SECONDARY}>Agrega una API key para habilitar respuestas con IA.</p>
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

      <SectionCard title="Asistentes y automatizaciones" description="Los bots del constructor usan el proveedor configurado.">
        <Link to="/flows" className={linkButtonClass}>Abrir constructor de bots <ArrowRight className="w-3.5 h-3.5" /></Link>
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
  const [bases, setBases] = useState<KnowledgeBaseSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    getKnowledgeBases()
      .then((data) => { if (mounted) setBases(Array.isArray(data) ? data : []); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return (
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

      <SectionCard title="Correo y webhooks" description="Canales de salida y notificaciones del sistema.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
          <Link to="/webhooks" className="group flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-accent-500/40 transition-all">
            <span className="w-10 h-10 rounded-xl bg-violet-500/10 text-violet-500 flex items-center justify-center shrink-0">
              <PlugZap className="w-4 h-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className={`${LIST_PRIMARY} block`}>Webhooks</span>
              <span className={`${LIST_SECONDARY} block`}>Eventos hacia otros sistemas</span>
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
  const { user, organizationId } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab') as SectionId | null;
  const active: SectionId = NAV_GROUPS.some((g) => g.items.some((i) => i.id === requested)) ? requested! : 'profile';

  const setActive = (id: SectionId) => {
    setSearchParams({ tab: id }, { replace: true });
  };

  const renderSection = () => {
    switch (active) {
      case 'workspace': return <WorkspaceSection organizationId={organizationId} />;
      case 'chat': return <ChatSection />;
      case 'email': return <EmailSection user={user} />;
      case 'billing': return <BillingSection organizationId={organizationId} />;
      case 'users': return <UsersSection />;
      case 'security-profile': return <SecurityProfileSection user={user} />;
      case 'security-workspace': return <SecurityWorkspaceSection organizationId={organizationId} />;
      case 'ai': return <AISection />;
      case 'knowledge': return <KnowledgeSection />;
      case 'integrations': return <IntegrationsSection />;
      default: return <ProfileSection user={user} />;
    }
  };

  return (
    <div className="h-full flex flex-col animate-in fade-in duration-500">
      <PageHeader
        title="Configuración"
        highlight="Ajustes"
        description="Perfil, espacio de trabajo, seguridad, IA e integraciones en un solo lugar."
        icon={SettingsIcon}
      />

      <PageBody>
        <div className="grid grid-cols-1 lg:grid-cols-[254px_minmax(0,1fr)] gap-4 lg:gap-6 items-start">
          <aside className="hidden lg:block sticky top-0 bg-white dark:bg-dark-card/60 rounded-2xl border border-gray-100 dark:border-white/5 shadow-sm p-2">
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="mb-1.5 last:mb-0">
                <p className="px-3 pt-2 pb-1 text-[9px] font-black uppercase tracking-widest text-slate-400">{group.label}</p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = active === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActive(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[12px] font-bold transition-all ${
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
              {NAV_GROUPS.flatMap((group) => group.items).map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActive(item.id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold transition-colors border ${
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

          <section className="min-w-0 pb-6">
            {renderSection()}
          </section>
        </div>
      </PageBody>
    </div>
  );
};
