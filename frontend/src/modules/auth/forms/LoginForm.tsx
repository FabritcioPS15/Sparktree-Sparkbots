import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useNotifications as useReapopNotifications } from 'reapop';
import {
  ArrowRight,
  Building2,
  ChevronDown,
  Mail,
  Shield,
  Terminal,
  UserCog,
  UserRound,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { devLogin, login } from '../../../services/api';
import { cn } from '../../../utils/cn';
import {
  AuthAlert,
  AuthButton,
  AuthCheckbox,
  AuthField,
  AuthHeading,
  PasswordField,
  authLinkClass,
  fieldVariants,
  isValidEmail,
  staggerContainer,
} from '../components/AuthControls';
import { AUTH_HOME_BY_ROLE, REMEMBER_EMAIL_KEY } from '../constants';

const QUICK_ACCOUNTS = [
  { label: 'Super Admin', hint: 'Acceso total', email: 'admin@sparktree.io', role: 'super_admin', icon: Shield },
  { label: 'Usuario común', hint: 'Operación diaria', email: 'staff@sparktree.io', role: 'staff', icon: UserCog },
  { label: 'Empresa Demo', hint: 'Cuenta demo', email: 'empresa@demo.com', role: 'admin', icon: Building2 },
  { label: 'Persona natural', hint: 'Cosmetóloga independiente', email: 'persona@demo.local', role: 'admin', icon: UserRound },
  { label: 'Admin Local', hint: 'Entorno local', email: 'admin@localhost', role: 'admin', icon: Terminal },
];

type LoginErrors = { email?: string; password?: string; form?: string };

export const LoginForm = () => {
  const [rememberedEmail] = useState(() => localStorage.getItem(REMEMBER_EMAIL_KEY) ?? '');
  const [email, setEmail] = useState(rememberedEmail);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(Boolean(rememberedEmail));
  const [showDemos, setShowDemos] = useState(false);
  const [quickAccount, setQuickAccount] = useState('');
  const [errors, setErrors] = useState<LoginErrors>({});
  const [isLoading, setIsLoading] = useState(false);

  const { login: setAuthSession } = useAuth();
  const navigate = useNavigate();
  const { notify } = useReapopNotifications();

  const validate = () => {
    const next: LoginErrors = {};
    if (!email.trim()) next.email = 'Ingresa tu correo electrónico.';
    else if (!isValidEmail(email)) next.email = 'El correo no tiene un formato válido.';
    if (!password) next.password = 'Ingresa tu contraseña.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const finishLogin = async (data: { user: any; organizationId: string; primaryOrganizationId?: string | null }, remembered: boolean, accountEmail: string) => {
    if (remembered) localStorage.setItem(REMEMBER_EMAIL_KEY, accountEmail);
    else localStorage.removeItem(REMEMBER_EMAIL_KEY);

    await setAuthSession(data.user, data.organizationId, data.access?.permissions || [], data.primaryOrganizationId || data.user.organization_id || null);
    const firstName = (data.user?.full_name || data.user?.name || '').split(' ')[0];
    notify({
      status: 'success',
      title: 'Sesión iniciada',
      message: firstName ? `Bienvenido de nuevo, ${firstName}.` : 'Bienvenido de nuevo.',
      dismissAfter: 3500,
    });
    navigate(accountEmail === 'persona@demo.local' ? '/business-setup' : (AUTH_HOME_BY_ROLE[data.user.role] || '/'));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setErrors({});

    try {
      const data = await login(email.trim(), password);
      await finishLogin(data, remember, email.trim());
    } catch (err: any) {
      // En desarrollo, si las credenciales fallan se entra igual como ese usuario
      if (import.meta.env.DEV) {
        try {
          const data = await devLogin(email.trim());
          await finishLogin(data, remember, email.trim());
          return;
        } catch { /* mostrar error original */ }
      }
      setErrors({
        form: err.response?.data?.error || 'No pudimos iniciar sesión. Revisa tus credenciales e inténtalo de nuevo.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickLogin = async (account: (typeof QUICK_ACCOUNTS)[number]) => {
    const accountEmail = account.email;
    setIsLoading(true);
    setQuickAccount(accountEmail);
    setErrors({});

    try {
      let data: any;
      try {
        data = await login(accountEmail, 'admin123');
      } catch {
        if (!import.meta.env.DEV) throw new Error('demo login failed');
        data = await devLogin(accountEmail, account.role);
      }
      await finishLogin(data, remember, accountEmail);
    } catch (err: any) {
      setErrors({
        form: err.response?.data?.error || 'No pudimos acceder con la cuenta demo. Verifica que el entorno esté disponible.',
      });
    } finally {
      setIsLoading(false);
      setQuickAccount('');
    }
  };

  return (
    <motion.form
      onSubmit={handleSubmit}
      noValidate
      initial="hidden"
      animate="show"
      variants={staggerContainer}
      className="space-y-3 [@media(max-height:720px)_and_(min-height:621px)]:space-y-2 [@media(max-height:620px)]:space-y-1.5"
    >
      <AuthHeading
        title="Bienvenido de nuevo"
        subtitle="Accede a tu espacio de trabajo y mantén todo tu equipo conectado."
        subtitleClassName="[@media(max-height:730px)]:hidden"
      />

      <AuthField
        label="Correo electrónico"
        icon={Mail}
        type="email"
        name="email"
        inputMode="email"
        autoComplete="email"
        placeholder="nombre@empresa.com"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          if (errors.email) setErrors((current) => ({ ...current, email: undefined }));
        }}
        error={errors.email}
        valid={isValidEmail(email)}
      />

      <PasswordField
        label="Contraseña"
        name="password"
        autoComplete="current-password"
        placeholder="••••••••"
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
        }}
        error={errors.password}
      />

      <motion.div variants={fieldVariants} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-0.5">
        <AuthCheckbox name="remember" checked={remember} onChange={setRemember}>
          Recordar sesión
        </AuthCheckbox>
        <Link to="/recover-password" className="text-[12px] font-semibold text-[#3750f0] transition-colors hover:text-[#2436b8]">
          ¿Olvidaste tu contraseña?
        </Link>
      </motion.div>

      <AnimatePresence initial={false}>
        {errors.form && <AuthAlert>{errors.form}</AuthAlert>}
      </AnimatePresence>

      <motion.div variants={fieldVariants}>
        <AuthButton type="submit" loading={isLoading && !quickAccount} loadingLabel="Accediendo...">
          Acceder al panel
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </AuthButton>
      </motion.div>

      {import.meta.env.DEV && <motion.div variants={fieldVariants} className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-1">
        <button
          type="button"
          onClick={() => setShowDemos((current) => !current)}
          aria-expanded={showDemos}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-600 transition-colors hover:bg-white hover:text-slate-800"
        >
          <span className="inline-flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-[#3750f0]" />
            Acceso demo
          </span>
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-300', showDemos && 'rotate-180')} />
        </button>

        <AnimatePresence initial={false}>
          {showDemos && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-2 gap-1.5 p-1 pt-0">
                {QUICK_ACCOUNTS.map((account) => {
                  const Icon = account.icon;
                  const loadingThis = isLoading && quickAccount === account.email;
                  return (
                    <button
                      key={account.email}
                      type="button"
                      onClick={() => handleQuickLogin(account)}
                      disabled={isLoading}
                      title={account.email}
                      className="group flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-2 text-left transition-all duration-200 hover:border-[#3750f0]/30 hover:bg-[#3750f0]/[0.03] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#3750f0]/[0.07] text-[#3750f0]">
                        {loadingThis ? (
                          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#3750f0]/25 border-t-[#3750f0]" />
                        ) : (
                          <Icon className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[10.5px] font-semibold text-slate-700">{account.label}</span>
                        <span className="block truncate text-[9.5px] text-slate-400">{account.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="px-2.5 pb-1.5 pt-0.5 text-[9.5px] text-slate-400">Contraseña demo: admin123</p>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>}

      <motion.p variants={fieldVariants} className="pt-0.5 text-center text-[12.5px] text-slate-500">
        ¿Aún no tienes cuenta?{' '}
        <Link to="/register" className={authLinkClass}>
          Crear cuenta
        </Link>
      </motion.p>
    </motion.form>
  );
};
