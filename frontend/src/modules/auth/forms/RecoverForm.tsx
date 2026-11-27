import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useNotifications as useReapopNotifications } from 'reapop';
import { ArrowLeft, ArrowRight, Mail, MailCheck } from 'lucide-react';
import { recoverPassword } from '../../../services/api';
import {
  AuthAlert,
  AuthButton,
  AuthField,
  AuthHeading,
  fieldVariants,
  isValidEmail,
  staggerContainer,
} from '../components/AuthControls';

export const RecoverForm = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const { notify } = useReapopNotifications();

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!email.trim()) {
      setError('Ingresa tu correo electrónico.');
      return;
    }
    if (!isValidEmail(email)) {
      setError('El correo no tiene un formato válido.');
      return;
    }

    setIsLoading(true);
    setError('');
    setFormError('');

    try {
      await recoverPassword(email.trim());
      setSent(true);
      notify({
        status: 'success',
        title: 'Solicitud enviada',
        message: 'Revisa tu bandeja de entrada para restablecer tu contraseña.',
        dismissAfter: 4500,
      });
    } catch (err: any) {
      setFormError(
        err.response?.data?.error || 'No pudimos procesar la solicitud. Inténtalo de nuevo en unos momentos.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {sent ? (
        <motion.div
          key="sent"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="text-center"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-500 ring-1 ring-emerald-100">
            <MailCheck className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-[23px] font-semibold leading-tight tracking-[-0.025em] text-slate-900 sm:text-[26px]">
            Revisa tu correo
          </h2>
          <p className="mx-auto mt-2 max-w-[34ch] text-[13px] leading-relaxed text-slate-500">
            Si <span className="font-semibold text-slate-700">{email.trim()}</span> está registrado, recibirás un
            enlace seguro para restablecer tu contraseña.
          </p>

          <div className="mt-6 space-y-2.5">
            <AuthButton type="button" onClick={() => setSent(false)}>
              Enviar otro enlace
            </AuthButton>
            <Link
              to="/login"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-semibold text-slate-600 transition-all duration-200 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3750f0]/15"
            >
              <ArrowLeft className="h-4 w-4" />
              Volver a iniciar sesión
            </Link>
          </div>
        </motion.div>
      ) : (
        <motion.form
          key="form"
          onSubmit={handleSubmit}
          noValidate
          initial="hidden"
          animate="show"
          variants={staggerContainer}
          className="space-y-3.5 [@media(max-height:720px)_and_(min-height:621px)]:space-y-2.5 [@media(max-height:620px)]:space-y-2"
        >
          <AuthHeading
            title="Recupera tu acceso"
            subtitle="Te enviaremos un enlace seguro para restablecer tu contraseña."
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
              if (error) setError('');
            }}
            error={error}
            valid={isValidEmail(email)}
          />

          <AnimatePresence initial={false}>{formError && <AuthAlert>{formError}</AuthAlert>}</AnimatePresence>

          <motion.div variants={fieldVariants}>
            <AuthButton type="submit" loading={isLoading} loadingLabel="Enviando enlace...">
              Enviar enlace de recuperación
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </AuthButton>
          </motion.div>

          <motion.div variants={fieldVariants} className="pt-1 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 transition-colors hover:text-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a iniciar sesión
            </Link>
          </motion.div>
        </motion.form>
      )}
    </AnimatePresence>
  );
};
