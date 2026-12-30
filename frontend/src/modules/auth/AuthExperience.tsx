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
        className="relative flex min-h-dvh bg-[#f4f5f2] text-slate-900 selection:bg-[#3750f0]/20"
        style={{
          ...(organization?.primary_color ? { '--accent-500': organization.primary_color } : {}),
          ...(organization?.secondary_color ? { '--accent-400': organization.secondary_color } : {}),
        } as CSSProperties}
      >
        <img
          src="/iniciohero2.jpeg"
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full object-cover"
        />
        <AuthVisualPanel />

        <main className="relative flex min-h-dvh w-full flex-1 flex-col bg-[#f4f5f2]">
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_78%_-8%,#e5e9e2_0%,transparent_62%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_45%_at_0%_100%,#e8ece7_0%,transparent_60%)]" />
            <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,.38),transparent_45%)]" />
          </div>

          <div key={view} className="relative z-10 h-dvh overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-2 sm:px-8">
            <div className="w-full max-w-[436px]">
              <div className="mb-8 flex justify-center lg:hidden">
                <AuthLogo />
              </div>
              {organization && view !== 'invitation' && (
                <div className="mb-2 flex items-center justify-center gap-2.5 text-slate-600">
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
                className="relative"
              >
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
            </div>
          </div>

          <p className="absolute inset-x-0 bottom-2 z-10 text-center text-[10px] font-medium text-slate-300/70 [@media(max-height:770px)]:hidden">
            © {AUTH_YEAR} FJ SYSTEMS S.A.C. · RUC 20616923782 · Automatización multicanal, CRM y ERP
          </p>
        </main>
      </div>
    </MotionConfig>
  );
};
