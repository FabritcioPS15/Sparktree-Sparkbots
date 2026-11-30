import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useNotifications as useReapopNotifications } from 'reapop';
import { ArrowRight, Building2, Globe, Mail, User } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { getPublicPlans, register } from '../../../services/api';
import { cn } from '../../../utils/cn';
import {
  AuthAlert,
  AuthButton,
  AuthCheckbox,
  AuthField,
  AuthHeading,
  PasswordField,
  PasswordStrength,
  authLinkClass,
  fieldVariants,
  isValidEmail,
  staggerContainer,
} from '../components/AuthControls';

interface PublicPlan {
  id: string;
  name: string;
  type: string;
  price: number;
  currency: string;
}

type RegisterErrors = {
  firstName?: string;
  lastName?: string;
  email?: string;
  company?: string;
  slug?: string;
  plan?: string;
  password?: string;
  confirmPassword?: string;
  terms?: string;
  form?: string;
};

const slugify = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 63);

export const RegisterForm = () => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [slug, setSlug] = useState('');
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [planId, setPlanId] = useState('');
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();
  const { login: setAuthSession } = useAuth();
  const { notify } = useReapopNotifications();

  useEffect(() => {
    let cancelled = false;
    void getPublicPlans()
      .then((data) => {
        if (cancelled) return;
        const availablePlans = Array.isArray(data) ? data : [];
        setPlans(availablePlans);
        setPlanId((current) => current || availablePlans.find((plan) => plan.type === 'free')?.id || availablePlans[0]?.id || '');
      })
      .catch(() => {
        if (!cancelled) setErrors((current) => ({ ...current, plan: 'No se pudieron cargar los planes.' }));
      })
      .finally(() => {
        if (!cancelled) setLoadingPlans(false);
      });
    return () => { cancelled = true; };
  }, []);

  const clearError = (key: keyof RegisterErrors) => {
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const validate = () => {
    const next: RegisterErrors = {};
    const normalizedSlug = slugify(slug || company);

    if (!firstName.trim()) next.firstName = 'Ingresa tus nombres.';
    if (!lastName.trim()) next.lastName = 'Ingresa tus apellidos.';
    if (!email.trim()) next.email = 'Ingresa tu correo empresarial.';
    else if (!isValidEmail(email)) next.email = 'El correo no tiene un formato válido.';
    if (company.trim().length < 2) next.company = 'Ingresa el nombre de tu tienda.';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug) || normalizedSlug.length < 3) {
      next.slug = 'Usa al menos 3 letras o números.';
    }
    if (!planId) next.plan = 'Selecciona un plan.';
    if (!password) next.password = 'Crea una contraseña.';
    else if (password.length < 8 || password.length > 128) next.password = 'Usa entre 8 y 128 caracteres.';
    if (!confirmPassword) next.confirmPassword = 'Confirma tu contraseña.';
    else if (confirmPassword !== password) next.confirmPassword = 'Las contraseñas no coinciden.';
    if (!terms) next.terms = 'Debes aceptar los términos para continuar.';

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setErrors({});

    try {
      const selectedPlan = plans.find((plan) => plan.id === planId);
      const data = await register({
        email: email.trim(),
        password,
        name: `${firstName.trim()} ${lastName.trim()}`,
        organizationName: company.trim(),
        organizationSlug: slugify(slug || company),
        planId,
        trialDays: selectedPlan?.type === 'free' ? 0 : 14,
      });
      await setAuthSession(data.user, data.organizationId, data.access?.permissions || [], data.primaryOrganizationId || data.user.organization_id || null);
      notify({
        status: 'success',
        title: 'Tienda creada',
        message: 'Tu espacio de trabajo está listo.',
        dismissAfter: 4500,
      });
      navigate('/');
    } catch (err: any) {
      setErrors({
        form: err.response?.data?.error || 'No pudimos crear tu tienda. Inténtalo de nuevo en unos momentos.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.form
      onSubmit={handleSubmit}
      noValidate
      initial="hidden"
      animate="show"
      variants={staggerContainer}
      className="space-y-3.5 [@media(max-height:720px)_and_(min-height:621px)]:space-y-2.5 [@media(max-height:620px)]:space-y-1.5"
    >
      <AuthHeading
        title="Crea tu tienda"
        subtitle="Configura tu marca, elige un plan e invita a tu equipo."
        subtitleClassName="[@media(max-height:770px)]:hidden"
      />

      <div className="grid grid-cols-2 gap-3">
        <AuthField
          label="Nombres"
          icon={User}
          name="firstName"
          autoComplete="given-name"
          placeholder="Ana"
          value={firstName}
          onChange={(event) => { setFirstName(event.target.value); clearError('firstName'); }}
          error={errors.firstName}
        />
        <AuthField
          label="Apellidos"
          icon={User}
          name="lastName"
          autoComplete="family-name"
          placeholder="Pérez"
          value={lastName}
          onChange={(event) => { setLastName(event.target.value); clearError('lastName'); }}
          error={errors.lastName}
        />
      </div>

      <AuthField
        label="Correo empresarial"
        icon={Mail}
        type="email"
        name="email"
        inputMode="email"
        autoComplete="email"
        placeholder="nombre@empresa.com"
        value={email}
        onChange={(event) => { setEmail(event.target.value); clearError('email'); }}
        error={errors.email}
        valid={isValidEmail(email)}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <AuthField
          label="Nombre de la tienda"
          icon={Building2}
          name="organization"
          autoComplete="organization"
          placeholder="Mi tienda"
          value={company}
          onChange={(event) => {
            const value = event.target.value;
            setCompany(value);
            setSlug((current) => current || slugify(value));
            clearError('company');
            clearError('slug');
          }}
          error={errors.company}
        />
        <AuthField
          label="Dirección"
          icon={Globe}
          name="organizationSlug"
          placeholder="mi-tienda"
          hint="Subdominio"
          value={slug}
          onChange={(event) => { setSlug(slugify(event.target.value)); clearError('slug'); }}
          error={errors.slug}
        />
      </div>

      <motion.div variants={fieldVariants} className="space-y-1">
        <label htmlFor="register-plan" className="block text-[10.5px] font-semibold uppercase tracking-[0.13em] text-slate-500">
          Plan de la tienda
        </label>
        <select
          id="register-plan"
          name="planId"
          value={planId}
          disabled={loadingPlans || plans.length === 0}
          onChange={(event) => { setPlanId(event.target.value); clearError('plan'); }}
          aria-invalid={Boolean(errors.plan)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[13.5px] font-medium text-slate-900 outline-none transition-all focus:border-[#3750f0] focus:ring-4 focus:ring-[#3750f0]/10 disabled:bg-slate-50 [@media(max-height:620px)]:py-1.5 [@media(min-height:621px)_and_(max-height:720px)]:py-2.5"
        >
          {loadingPlans && <option value="">Cargando planes...</option>}
          {!loadingPlans && plans.length === 0 && <option value="">No hay planes disponibles</option>}
          {plans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.name} · {plan.price === 0 ? 'Gratis' : `${plan.currency} ${plan.price}/mes`}
            </option>
          ))}
        </select>
        <p className="text-[10.5px] text-slate-400">
          {plans.find((plan) => plan.id === planId)?.type === 'free'
            ? 'Empieza gratis y mejora tu plan cuando lo necesites.'
            : 'Incluye 14 días de prueba. No se realizará ningún cargo durante el registro.'}
        </p>
        {errors.plan && <p role="alert" className="text-[11px] font-medium text-red-500">{errors.plan}</p>}
      </motion.div>

      <div className="space-y-1">
        <PasswordField
          label="Contraseña"
          name="password"
          autoComplete="new-password"
          placeholder="Crea una contraseña segura"
          hint="8 a 128 caracteres"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            clearError('password');
            clearError('confirmPassword');
          }}
          error={errors.password}
        />
        <AnimatePresence initial={false}>{password && <PasswordStrength password={password} />}</AnimatePresence>
      </div>

      <PasswordField
        label="Confirmar contraseña"
        name="confirmPassword"
        autoComplete="new-password"
        placeholder="Repite tu contraseña"
        value={confirmPassword}
        onChange={(event) => { setConfirmPassword(event.target.value); clearError('confirmPassword'); }}
        error={errors.confirmPassword}
      />

      <motion.div variants={fieldVariants} className="space-y-1">
        <AuthCheckbox name="terms" checked={terms} onChange={(value) => { setTerms(value); clearError('terms'); }} invalid={Boolean(errors.terms)}>
          Acepto los términos de servicio y la política de privacidad.
        </AuthCheckbox>
        <AnimatePresence initial={false}>
          {errors.terms && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden pl-[28px] text-[11px] font-medium text-red-500"
            >
              {errors.terms}
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>

      <AnimatePresence initial={false}>
        {errors.form && <AuthAlert>{errors.form}</AuthAlert>}
      </AnimatePresence>

      <motion.div variants={fieldVariants}>
        <AuthButton type="submit" loading={isLoading || loadingPlans} loadingLabel={loadingPlans ? 'Cargando planes...' : 'Creando tienda...'} disabled={plans.length === 0}>
          Crear mi tienda
          <ArrowRight className={cn('h-4 w-4 transition-transform duration-200', !isLoading && 'group-hover:translate-x-0.5')} />
        </AuthButton>
      </motion.div>

      <motion.p variants={fieldVariants} className="pt-0.5 text-center text-[12.5px] text-slate-500">
        ¿Ya tienes una cuenta?{' '}
        <Link to="/login" className={authLinkClass}>Inicia sesión</Link>
      </motion.p>
    </motion.form>
  );
};
