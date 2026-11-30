import { useEffect, useRef, useState, type CSSProperties, type ComponentType } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion, useReducedMotion, type Variants } from 'framer-motion';
import { useAuth } from '../../contexts/AuthContext';
import { PageLoader } from '../../components/layout/PageLoader';
import { AuthVisualPanel } from './components/AuthVisualPanel';
import { AuthLogo, AUTH_YEAR } from './constants';
import { LoginForm } from './forms/LoginForm';
import { RegisterForm } from './forms/RegisterForm';
import { RecoverForm } from './forms/RecoverForm';
import { InvitationForm } from './forms/InvitationForm';
import { getPublicOrganizationBranding } from '../../services/api';

type AuthView = 'login' | 'register' | 'recover' | 'invitation';

interface PublicOrganization {
  id: string;
  name: string;
  logo_url?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
}

const VIEW_BY_PATH: Record<string, AuthView> = {
  '/login': 'login',
  '/register': 'register',
  '/recover-password': 'recover',
  '/accept-invitation': 'invitation',
};

const VIEW_ORDER: Record<AuthView, number> = {
  login: 0,
  register: 1,
  recover: 2,
  invitation: 3,
};

const formVariants: Variants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 46 }),
  center: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.36, ease: [0.22, 1, 0.36, 1] },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction * -46,
    transition: { duration: 0.22, ease: [0.4, 0, 1, 1] },
  }),
};

const AUTH_FORMS: Record<AuthView, ComponentType> = {
  login: LoginForm,
  register: RegisterForm,
  recover: RecoverForm,
  invitation: InvitationForm,
};

export const AuthExperience = () => {
  const location = useLocation();
  const { user, loading } = useAuth();
  const reduce = useReducedMotion();
  const [organization, setOrganization] = useState<PublicOrganization | null>(null);

  const view = VIEW_BY_PATH[location.pathname] ?? 'login';
  const previousView = useRef<AuthView>(view);
  const direction = VIEW_ORDER[view] >= VIEW_ORDER[previousView.current] ? 1 : -1;

  useEffect(() => {
    previousView.current = view;
  }, [view]);

  useEffect(() => {
    let cancelled = false;
    void getPublicOrganizationBranding()
      .then((data) => {
        if (!cancelled) setOrganization(data?.organization || null);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    document.title = organization?.name ? `${organization.name} · SparkBot` : 'SparkBot';
  }, [organization]);

  if (loading) return <PageLoader sectionName="Acceso" isInitial />;
  if (user && view !== 'recover' && view !== 'invitation') return <Navigate to="/" replace />;

  const ActiveForm = AUTH_FORMS[view];

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative flex min-h-dvh bg-[#f6f7fb] text-slate-900 selection:bg-[#3750f0]/20"
        style={{
          ...(organization?.primary_color ? { '--accent-500': organization.primary_color } : {}),
          ...(organization?.secondary_color ? { '--accent-400': organization.secondary_color } : {}),
        } as CSSProperties}
      >
        <AuthVisualPanel />

        <main className="relative flex min-h-dvh w-full flex-1 flex-col">
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_78%_-8%,#e6ecff_0%,transparent_62%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_45%_at_0%_100%,#eef1ff_0%,transparent_60%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(#c7d2fe_0.6px,transparent_0.6px)] bg-[size:22px_22px] opacity-40 [mask-image:radial-gradient(ellipse_65%_60%_at_50%_45%,black,transparent_78%)]" />
          </div>

          <div className="relative z-10 flex min-h-dvh flex-col items-center justify-center px-4 py-4 sm:px-8 [@media(max-height:720px)]:py-2 sm:[@media(min-height:721px)]:py-5">
            <motion.div
              initial={reduce ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="mb-4 lg:hidden [@media(max-height:700px)]:mb-1"
            >
              <AuthLogo compact />
            </motion.div>

            <div className="w-full max-w-[436px]">
              {organization && view !== 'invitation' && (
                <div className="mb-3 flex items-center justify-center gap-2.5 text-slate-600">
                  {organization.logo_url && <img src={organization.logo_url} alt="" className="h-7 w-7 rounded-lg object-contain" />}
                  <span className="text-sm font-semibold">{organization.name}</span>
                </div>
              )}
              <motion.div
                layout
                data-auth-card
                initial={reduce ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.5,
                  ease: [0.22, 1, 0.36, 1],
                  layout: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
                }}
                className="relative rounded-[26px] border border-slate-200/70 bg-white/90 p-5 shadow-[0_30px_80px_-45px_rgba(15,23,42,0.55),0_2px_8px_rgba(15,23,42,0.03)] backdrop-blur-xl [@media(max-height:620px)]:p-3.5 [@media(min-height:621px)_and_(max-height:720px)]:p-4 sm:[@media(min-height:721px)]:p-7"
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#3750f0]/35 to-transparent"
                />

                <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                  <motion.div
                    key={view}
                    custom={direction}
                    variants={formVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    className="w-full"
                  >
                    <ActiveForm />
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            </div>

            <p className="mt-4 text-center text-[10.5px] font-medium text-slate-400 [@media(max-height:770px)]:hidden">
              © {AUTH_YEAR} SparkBot · Automatización multicanal, CRM y ERP
            </p>
          </div>
        </main>
      </div>
    </MotionConfig>
  );
};
