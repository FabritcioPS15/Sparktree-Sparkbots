import {
  forwardRef,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { AlertCircle, Check, Eye, EyeOff, Lock, type LucideIcon } from 'lucide-react';
import { cn } from '../../../utils/cn';

/* -------------------------------------------------------------------------- */
/*  Shared motion                                                             */
/* -------------------------------------------------------------------------- */

export const staggerContainer: Variants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.045, delayChildren: 0.03 },
  },
};

export const fieldVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
  },
};

export const isValidEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

/* -------------------------------------------------------------------------- */
/*  Field primitives                                                          */
/* -------------------------------------------------------------------------- */

const baseInput =
  'w-full rounded-xl border bg-white py-3 pl-10 pr-4 text-[13.5px] font-medium text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)] outline-none transition-all duration-200 placeholder:font-normal placeholder:text-slate-400 hover:border-slate-300 focus:border-[#3750f0] focus:bg-white focus:ring-4 focus:ring-[#3750f0]/10 [@media(max-height:620px)]:py-1.5 [@media(min-height:621px)_and_(max-height:720px)]:py-2.5';

const labelClass =
  'block text-[10.5px] font-semibold uppercase tracking-[0.13em] text-slate-500';

type AuthFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  id?: string;
  label: string;
  icon: LucideIcon;
  error?: string;
  hint?: ReactNode;
  valid?: boolean;
  rightSlot?: ReactNode;
  containerClassName?: string;
};

export const AuthField = forwardRef<HTMLInputElement, AuthFieldProps>(
  ({ label, icon: Icon, error, hint, valid, rightSlot, containerClassName, className, ...props }, ref) => {
    const generatedId = useId();
    const inputId = props.id ?? generatedId;
    const errorId = `${inputId}-error`;

    return (
      <motion.div variants={fieldVariants} className={cn('space-y-1.5', containerClassName)}>
        <div className="flex items-baseline justify-between gap-3 px-0.5">
          <label htmlFor={inputId} className={labelClass}>
            {label}
          </label>
          {hint && <span className="text-[10px] font-medium text-slate-400">{hint}</span>}
        </div>

        <div className="group relative">
          <Icon
            className={cn(
              'pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors duration-200',
              error ? 'text-red-400' : 'text-slate-400 group-focus-within:text-[#3750f0]'
            )}
          />
          <input
            {...props}
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            className={cn(
              baseInput,
              rightSlot ? 'pr-12' : valid ? 'pr-10' : 'pr-4',
              error
                ? 'border-red-300 hover:border-red-400 focus:border-red-400 focus:ring-red-500/10'
                : 'border-slate-200',
              className
            )}
          />

          <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center">
            {rightSlot ?? (
              <AnimatePresence initial={false}>
                {valid && (
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-50 text-emerald-500"
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </motion.span>
                )}
              </AnimatePresence>
            )}
          </div>
        </div>

        <AnimatePresence initial={false}>
          {error && (
            <motion.p
              id={errorId}
              role="alert"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden px-0.5 text-[11px] font-medium text-red-500"
            >
              <span className="inline-flex items-center gap-1">
                <AlertCircle className="h-3 w-3 shrink-0" />
                {error}
              </span>
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>
    );
  }
);
AuthField.displayName = 'AuthField';

/* -------------------------------------------------------------------------- */
/*  Password field                                                            */
/* -------------------------------------------------------------------------- */

type PasswordFieldProps = Omit<AuthFieldProps, 'type' | 'icon' | 'rightSlot'>;

export const PasswordField = ({ ...props }: PasswordFieldProps) => {
  const [visible, setVisible] = useState(false);

  return (
    <AuthField
      {...props}
      type={visible ? 'text' : 'password'}
      icon={Lock}
      rightSlot={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          className="pointer-events-auto rounded-lg p-1.5 text-slate-400 transition-colors duration-200 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3750f0]/30"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={visible ? 'off' : 'on'}
              initial={{ opacity: 0, rotate: -60, scale: 0.7 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 60, scale: 0.7 }}
              transition={{ duration: 0.16 }}
              className="block"
            >
              {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </motion.span>
          </AnimatePresence>
        </button>
      }
    />
  );
};

/* -------------------------------------------------------------------------- */
/*  Password strength                                                         */
/* -------------------------------------------------------------------------- */

const strengthLevels = [
  { label: 'Muy débil', bar: 'bg-red-400', text: 'text-red-500' },
  { label: 'Débil', bar: 'bg-red-400', text: 'text-red-500' },
  { label: 'Aceptable', bar: 'bg-amber-400', text: 'text-amber-500' },
  { label: 'Buena', bar: 'bg-[#3750f0]', text: 'text-[#3750f0]' },
  { label: 'Excelente', bar: 'bg-emerald-500', text: 'text-emerald-600' },
];

export const getPasswordScore = (password: string) => {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(score, 4);
};

export const PasswordStrength = ({ password }: { password: string }) => {
  const score = getPasswordScore(password);
  const level = strengthLevels[score];

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden px-0.5"
    >
      <div className="flex gap-1.5 pt-1">
        {[1, 2, 3, 4].map((bar) => (
          <motion.span
            key={bar}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors duration-300',
              bar <= score ? level.bar : 'bg-slate-200'
            )}
          />
        ))}
      </div>
      <p className="mt-1.5 text-[10.5px] font-medium text-slate-400">
        Seguridad: <span className={cn('font-semibold', level.text)}>{level.label}</span>
      </p>
    </motion.div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Button / spinner                                                          */
/* -------------------------------------------------------------------------- */

export const AuthSpinner = ({ className }: { className?: string }) => (
  <span
    aria-hidden
    className={cn('h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white', className)}
  />
);

type AuthButtonProps = {
  children: ReactNode;
  loading?: boolean;
  loadingLabel?: string;
  className?: string;
} & Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onClick' | 'disabled' | 'aria-label'>;

export const AuthButton = ({
  children,
  loading,
  loadingLabel = 'Procesando...',
  className,
  type = 'button',
  onClick,
  disabled,
  ...rest
}: AuthButtonProps) => (
  <motion.button
    type={type}
    onClick={onClick}
    disabled={disabled || loading}
    whileHover={disabled || loading ? undefined : { y: -2 }}
    whileTap={disabled || loading ? undefined : { y: 0, scale: 0.99 }}
    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
    className={cn(
      'group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl',
      'bg-[linear-gradient(115deg,#2436b8_0%,#3750f0_48%,#6d5bff_100%)] px-4 py-3.5',
      'text-[13.5px] font-semibold text-white',
      'shadow-[0_14px_30px_-14px_rgba(55,80,240,0.85)]',
      'transition-[box-shadow,filter] duration-300 hover:brightness-105 hover:shadow-[0_18px_38px_-14px_rgba(85,80,240,0.9)]',
      'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3750f0]/25',
      'disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100',
      className
    )}
    {...rest}
  >
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(100deg,transparent,rgba(255,255,255,0.3),transparent)] transition-transform duration-700 ease-out group-hover:translate-x-full"
    />
    {loading ? (
      <>
        <AuthSpinner />
        <span>{loadingLabel}</span>
      </>
    ) : (
      children
    )}
  </motion.button>
);

/* -------------------------------------------------------------------------- */
/*  Alert / heading / checkbox                                                */
/* -------------------------------------------------------------------------- */

export const AuthAlert = ({ children }: { children: ReactNode }) => (
  <motion.div
    role="alert"
    initial={{ opacity: 0, y: -6 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -6 }}
    transition={{ duration: 0.2 }}
    className="flex items-start gap-2.5 rounded-xl border border-red-200/80 bg-red-50/80 px-3.5 py-2.5 text-[12.5px] font-medium leading-relaxed text-red-600"
  >
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
    <span>{children}</span>
  </motion.div>
);

export const AuthHeading = ({
  title,
  subtitle,
  subtitleClassName,
}: {
  title: string;
  subtitle?: string;
  subtitleClassName?: string;
}) => (
  <div className="mb-5 text-center [@media(max-height:620px)]:mb-3 sm:[@media(min-height:621px)]:mb-6">
    <h2 className="text-[23px] font-semibold leading-tight tracking-[-0.025em] text-slate-900 [@media(max-height:620px)]:text-[21px] sm:[@media(min-height:621px)]:text-[26px]">
      {title}
    </h2>
    {subtitle && (
      <p className={cn('mx-auto mt-2 max-w-[36ch] text-[13px] leading-relaxed text-slate-500', subtitleClassName)}>
        {subtitle}
      </p>
    )}
  </div>
);

export const AuthCheckbox = ({
  checked,
  onChange,
  children,
  invalid,
  name,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  invalid?: boolean;
  name?: string;
}) => (
  <label className="group flex cursor-pointer select-none items-start gap-2.5">
    <span className="relative mt-[1px] flex h-[18px] w-[18px] shrink-0 items-center justify-center">
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-invalid={invalid || undefined}
        className={cn(
          'peer h-[18px] w-[18px] appearance-none rounded-[6px] border bg-white transition-all duration-200',
          'checked:border-[#3750f0] checked:bg-[#3750f0]',
          'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3750f0]/15',
          invalid ? 'border-red-300 hover:border-red-400' : 'border-slate-300 hover:border-slate-400'
        )}
      />
      <Check
        className="pointer-events-none absolute h-3 w-3 text-white opacity-0 transition-opacity duration-150 peer-checked:opacity-100"
        strokeWidth={3}
      />
    </span>
    <span className="text-[12.5px] leading-relaxed text-slate-600">{children}</span>
  </label>
);

/* -------------------------------------------------------------------------- */
/*  Links                                                                     */
/* -------------------------------------------------------------------------- */

export const authLinkClass =
  'font-semibold text-[#3750f0] transition-colors duration-200 hover:text-[#2436b8] focus-visible:outline-none focus-visible:underline';
