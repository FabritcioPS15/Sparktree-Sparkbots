import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useNotifications as useReapopNotifications } from 'reapop';
import { ArrowRight, Building2, Mail, User } from 'lucide-react';
import { register } from '../../../services/api';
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

type RegisterErrors = {
  firstName?: string;
  lastName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  terms?: string;
  form?: string;
};

export const RegisterForm = () => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();
  const { notify } = useReapopNotifications();

  const clearError = (key: keyof RegisterErrors) => {
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const validate = () => {
    const next: RegisterErrors = {};

    if (!firstName.trim()) next.firstName = 'Ingresa tus nombres.';
    if (!lastName.trim()) next.lastName = 'Ingresa tus apellidos.';

    if (!email.trim()) next.email = 'Ingresa tu correo empresarial.';
    else if (!isValidEmail(email)) next.email = 'El correo no tiene un formato válido.';

    if (!password) next.password = 'Crea una contraseña.';
    else if (password.length < 6) next.password = 'Usa al menos 6 caracteres.';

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
      await register({
        email: email.trim(),
        password,
        name: `${firstName.trim()} ${lastName.trim()}`,
        organizationName: company.trim() || undefined,
      });

      notify({
        status: 'success',
        title: 'Cuenta creada',
        message: 'Ya puedes iniciar sesión con tu correo corporativo.',
        dismissAfter: 4500,
      });
      navigate('/login');
    } catch (err: any) {
      setErrors({
        form: err.response?.data?.error || 'No pudimos crear tu cuenta. Inténtalo de nuevo en unos momentos.',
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
        title="Crea tu cuenta"
        subtitle="Conecta tus canales, invita a tu equipo y empieza a vender mejor."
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
          onChange={(event) => {
            setFirstName(event.target.value);
            clearError('firstName');
          }}
          error={errors.firstName}
        />
        <AuthField
          label="Apellidos"
          icon={User}
          name="lastName"
          autoComplete="family-name"
          placeholder="Pérez"
          value={lastName}
          onChange={(event) => {
            setLastName(event.target.value);
            clearError('lastName');
          }}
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
        onChange={(event) => {
          setEmail(event.target.value);
          clearError('email');
        }}
        error={errors.email}
        valid={isValidEmail(email)}
      />

      <AuthField
        label="Empresa"
        icon={Building2}
        name="organization"
        autoComplete="organization"
        placeholder="Mi empresa S.A."
        hint="Opcional"
        value={company}
        onChange={(event) => setCompany(event.target.value)}
      />

      <div className="space-y-1">
        <PasswordField
          label="Contraseña"
          name="password"
          autoComplete="new-password"
          placeholder="Crea una contraseña segura"
          hint="Mínimo 6 caracteres"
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
        onChange={(event) => {
          setConfirmPassword(event.target.value);
          clearError('confirmPassword');
        }}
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
        <AuthButton type="submit" loading={isLoading} loadingLabel="Creando cuenta...">
          Crear cuenta
          <ArrowRight className={cn('h-4 w-4 transition-transform duration-200', !isLoading && 'group-hover:translate-x-0.5')} />
        </AuthButton>
      </motion.div>

      <motion.p variants={fieldVariants} className="pt-0.5 text-center text-[12.5px] text-slate-500">
        ¿Ya tienes una cuenta?{' '}
        <Link to="/login" className={authLinkClass}>
          Inicia sesión
        </Link>
      </motion.p>
    </motion.form>
  );
};
