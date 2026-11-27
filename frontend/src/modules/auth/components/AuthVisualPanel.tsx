import { ReactNode, useEffect, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'framer-motion';
import {
  FaFacebookMessenger,
  FaInstagram,
  FaTelegram,
  FaTiktok,
  FaWhatsapp,
} from 'react-icons/fa6';
import { ArrowUpRight, ShieldCheck, Sparkles } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { AuthLogo, AUTH_YEAR } from '../constants';

type ChannelKey = 'whatsapp' | 'instagram' | 'tiktok' | 'telegram' | 'messenger';

const CHANNEL_META: Record<ChannelKey, { icon: typeof FaWhatsapp; label: string; tone: string }> = {
  whatsapp: { icon: FaWhatsapp, label: 'WhatsApp', tone: 'text-emerald-300' },
  instagram: { icon: FaInstagram, label: 'Instagram', tone: 'text-fuchsia-300' },
  tiktok: { icon: FaTiktok, label: 'TikTok', tone: 'text-white' },
  telegram: { icon: FaTelegram, label: 'Telegram', tone: 'text-sky-300' },
  messenger: { icon: FaFacebookMessenger, label: 'Messenger', tone: 'text-violet-300' },
};

const CONVERSATIONS: {
  name: string;
  message: string;
  time: string;
  channel: ChannelKey;
  initials: string;
  tone: string;
}[] = [
  {
    name: 'María González',
    message: '¿Tienen stock del modelo Pro?',
    time: 'Ahora',
    channel: 'whatsapp',
    initials: 'MG',
    tone: 'from-emerald-400 to-teal-500',
  },
  {
    name: 'Carlos Ruiz',
    message: 'Quiero agendar una demo esta semana',
    time: '2 min',
    channel: 'instagram',
    initials: 'CR',
    tone: 'from-violet-400 to-fuchsia-500',
  },
  {
    name: 'Ana Torres',
    message: 'Perfecto, quedamos así 🙌',
    time: '5 min',
    channel: 'tiktok',
    initials: 'AT',
    tone: 'from-cyan-400 to-blue-500',
  },
];

const FloatCard = ({
  children,
  className,
  delay = 0,
  duration = 8,
  distance = 7,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  distance?: number;
}) => {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={cn('absolute z-20', className)}
      animate={reduce ? undefined : { y: [0, -distance, 0] }}
      transition={{ duration, repeat: Infinity, ease: 'easeInOut', delay }}
    >
      {children}
    </motion.div>
  );
};

const glassCard =
  'rounded-xl border border-white/10 bg-white/[0.065] shadow-[0_16px_36px_-22px_rgba(0,0,0,0.95)] backdrop-blur-md';

export const AuthVisualPanel = () => {
  const reduce = useReducedMotion();
  const [activeChat, setActiveChat] = useState(0);

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const parallaxX = useSpring(pointerX, { stiffness: 55, damping: 20, mass: 0.7 });
  const parallaxY = useSpring(pointerY, { stiffness: 55, damping: 20, mass: 0.7 });

  useEffect(() => {
    if (reduce) return;
    const interval = window.setInterval(() => {
      setActiveChat((current) => (current + 1) % CONVERSATIONS.length);
    }, 4200);
    return () => window.clearInterval(interval);
  }, [reduce]);

  const handlePointerMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (reduce) return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointerX.set(((event.clientX - rect.left) / rect.width - 0.5) * 18);
    pointerY.set(((event.clientY - rect.top) / rect.height - 0.5) * 14);
  };

  const resetPointer = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const active = CONVERSATIONS[activeChat];
  const ActiveChannel = CHANNEL_META[active.channel];
  const ActiveChannelIcon = ActiveChannel.icon;

  return (
    <aside className="relative hidden w-[45%] shrink-0 overflow-hidden bg-[#070b1f] text-white lg:flex lg:flex-col xl:w-[44%]">
      {/* Fondo: auroras, grid y líneas de conexión */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="auth-aurora absolute -left-28 -top-24 h-[460px] w-[460px] rounded-full bg-[#3750f0]/35 blur-[130px]" />
        <div className="auth-aurora-slow absolute -right-24 top-[28%] h-[420px] w-[420px] rounded-full bg-[#7c5cff]/30 blur-[130px]" />
        <div className="absolute -bottom-28 left-[22%] h-[340px] w-[340px] rounded-full bg-[#22d3ee]/20 blur-[120px]" />

        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.055)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.055)_1px,transparent_1px)] bg-[size:46px_46px] [mask-image:radial-gradient(ellipse_72%_62%_at_50%_45%,black_22%,transparent_82%)]" />

        <svg className="absolute inset-0 h-full w-full opacity-60" viewBox="0 0 600 900" fill="none" preserveAspectRatio="none">
          <defs>
            <linearGradient id="auth-line" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#3750f0" stopOpacity="0" />
              <stop offset="0.45" stopColor="#6d7cff" stopOpacity="0.5" />
              <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M-30 210 C 140 150, 250 300, 420 220 S 610 260, 640 360" stroke="url(#auth-line)" strokeWidth="1" className="auth-dash" />
          <path d="M-20 620 C 170 540, 260 700, 430 620 S 600 650, 650 720" stroke="url(#auth-line)" strokeWidth="1" className="auth-dash" style={{ animationDelay: '-8s' }} />
        </svg>

        {[
          { left: '12%', top: '18%', size: 'h-1 w-1', delay: '0s' },
          { left: '82%', top: '12%', size: 'h-1.5 w-1.5', delay: '1.1s' },
          { left: '70%', top: '38%', size: 'h-1 w-1', delay: '2.4s' },
          { left: '18%', top: '62%', size: 'h-1.5 w-1.5', delay: '0.6s' },
          { left: '88%', top: '72%', size: 'h-1 w-1', delay: '3s' },
          { left: '8%', top: '86%', size: 'h-1 w-1', delay: '1.8s' },
        ].map((dot) => (
          <span
            key={`${dot.left}-${dot.top}`}
            className={cn('auth-dot absolute rounded-full bg-[#9ec1ff]', dot.size)}
            style={{ left: dot.left, top: dot.top, animationDelay: dot.delay }}
          />
        ))}
      </div>

      <div className="relative z-10 flex h-full flex-col px-10 py-8 xl:px-14 xl:py-10 [@media(max-height:700px)]:py-6">
        <AuthLogo dark />

        <div className="mt-10 [@media(max-height:700px)]:mt-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[9.5px] font-semibold uppercase tracking-[0.2em] text-cyan-100/80 backdrop-blur [@media(max-height:660px)]:hidden">
            <span className="h-1.5 w-1.5 rounded-full bg-[#22d3ee] shadow-[0_0_10px_#22d3ee]" />
            Plataforma unificada
          </span>

          <h1 className="mt-5 text-[30px] font-semibold leading-[1.12] tracking-[-0.025em] xl:text-[38px] [@media(max-height:700px)]:mt-3 [@media(max-height:700px)]:text-[26px]">
            Todas tus conversaciones.
            <span className="block bg-gradient-to-r from-[#8ab4ff] via-[#b39dff] to-[#22d3ee] bg-clip-text text-transparent">
              Un solo lugar.
            </span>
          </h1>

          <p className="mt-4 max-w-[36ch] text-[13.5px] leading-relaxed text-white/50 [@media(max-height:700px)]:hidden">
            WhatsApp, Instagram, TikTok y más canales conectados a tu CRM, con automatización e IA que
            trabajan por ti.
          </p>
        </div>

        {/* Ilustración */}
        <div
          className="relative mt-4 min-h-[228px] flex-1 [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:min-h-[196px]"
          onMouseMove={handlePointerMove}
          onMouseLeave={resetPointer}
        >
          <div
            aria-hidden
            className="absolute left-1/2 top-1/2 h-52 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#3750f0]/25 blur-[70px]"
          />

          <motion.div style={{ x: parallaxX, y: parallaxY }} className="absolute inset-0">
            {/* Bandos flotantes de canales */}
            <FloatCard className="left-0 top-5" delay={0.2} duration={9} distance={6}>
              <div className={cn(glassCard, 'inline-flex items-center gap-2 px-2.5 py-2')}>
                <FaWhatsapp className="h-4 w-4 text-emerald-300" />
                <span className="text-[10.5px] font-medium text-white/80">WhatsApp</span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" />
              </div>
            </FloatCard>

            <FloatCard className="right-0 top-[31%] [@media(max-height:660px)]:hidden" delay={1.1} duration={10} distance={7}>
              <div className={cn(glassCard, 'inline-flex items-center gap-2 px-2.5 py-2')}>
                <FaInstagram className="h-4 w-4 text-fuchsia-300" />
                <span className="text-[10.5px] font-medium text-white/80">Instagram</span>
              </div>
            </FloatCard>

            <FloatCard className="left-0 bottom-[24%] [@media(max-height:660px)]:hidden" delay={0.7} duration={8} distance={6}>
              <div className={cn(glassCard, 'inline-flex items-center gap-2 px-2.5 py-2')}>
                <FaTiktok className="h-4 w-4 text-white" />
                <span className="text-[10.5px] font-medium text-white/80">TikTok</span>
              </div>
            </FloatCard>

            <FloatCard className="right-0 top-[52%] [@media(max-height:760px)]:hidden" delay={1.6} duration={9} distance={7}>
              <div className={cn(glassCard, 'inline-flex items-center gap-2 px-2.5 py-2')}>
                <FaTelegram className="h-4 w-4 text-sky-300" />
                <span className="text-[10.5px] font-medium text-white/80">Telegram</span>
              </div>
            </FloatCard>

            <FloatCard className="right-0 top-0" delay={1.9} duration={7} distance={5}>
              <div className={cn(glassCard, 'px-2.5 py-2')}>
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#c4b5fd]" />
                  <span className="text-[8.5px] font-semibold uppercase tracking-[0.14em] text-white/40">
                    IA activa
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-white/85">98% resueltas</p>
              </div>
            </FloatCard>

            {/* Bandeja unificada */}
            <div className="absolute left-1/2 top-1/2 w-[286px] -translate-x-1/2 -translate-y-1/2 xl:w-[318px]">
              <motion.div
                animate={reduce ? undefined : { y: [0, -6, 0] }}
                transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
                className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b1130]/85 shadow-[0_34px_70px_-34px_rgba(0,0,0,0.95)] backdrop-blur-xl"
              >
                <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5">
                  <div className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-white/20" />
                    <span className="h-1.5 w-1.5 rounded-full bg-white/15" />
                    <span className="h-1.5 w-1.5 rounded-full bg-white/10" />
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[8.5px] font-semibold uppercase tracking-[0.16em] text-white/45">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    </span>
                    En vivo
                  </span>
                </div>

                <div className="p-1.5">
                  <div className="flex items-center justify-between px-2 py-1">
                    <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/35">
                      Bandeja unificada
                    </p>
                    <p className="text-[9px] text-white/30">12 abiertas</p>
                  </div>

                  {CONVERSATIONS.map((chat, index) => {
                    const ChannelIcon = CHANNEL_META[chat.channel].icon;
                    const isActive = index === activeChat;
                    return (
                      <div
                        key={chat.name}
                        className={cn(
                          'flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors duration-500',
                          isActive ? 'bg-white/[0.08]' : 'bg-transparent'
                        )}
                      >
                        <div
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-[9.5px] font-bold text-white',
                            chat.tone
                          )}
                        >
                          {chat.initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-[10.5px] font-semibold text-white/85">{chat.name}</p>
                            <span className="shrink-0 text-[8.5px] text-white/30">{chat.time}</span>
                          </div>
                          <p className="truncate text-[9.5px] text-white/45">{chat.message}</p>
                        </div>
                        <ChannelIcon className={cn('h-3.5 w-3.5 shrink-0', CHANNEL_META[chat.channel].tone)} />
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 border-t border-white/[0.06] bg-white/[0.03] px-3.5 py-2.5">
                  <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[#7c5cff]/20 text-[#c4b5fd]">
                    <Sparkles className="h-3 w-3" />
                  </div>
                  <p className="text-[10px] text-white/55">IA respondiendo automáticamente</p>
                  <span className="ml-auto flex items-end gap-0.5">
                    {[0, 1, 2].map((bar) => (
                      <span
                        key={bar}
                        className="auth-dot h-1 w-1 rounded-full bg-white/40"
                        style={{ animationDelay: `${bar * 0.18}s` }}
                      />
                    ))}
                  </span>
                </div>
              </motion.div>
            </div>

            {/* Tarjeta que aparece y desaparece */}
            <div className="absolute bottom-0 left-1/2 z-30 w-[212px] -translate-x-1/2">
              <AnimatePresence mode="wait">
                <motion.div
                  key={active.name}
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.97 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className="rounded-xl border border-white/10 bg-[#0c1333]/95 px-3 py-2 shadow-[0_20px_44px_-20px_rgba(0,0,0,1)] backdrop-blur-xl"
                >
                  <div className="flex items-center gap-1.5 text-[8.5px] font-semibold uppercase tracking-[0.14em] text-white/35">
                    <ActiveChannelIcon className={cn('h-3 w-3', ActiveChannel.tone)} />
                    {ActiveChannel.label} · nuevo mensaje
                  </div>
                  <p className="mt-1 truncate text-[10.5px] text-white/75">{active.message}</p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Pipeline CRM */}
            <FloatCard className="bottom-0 right-0 [@media(max-height:740px)]:hidden" delay={0.9} duration={12} distance={5}>
              <div className={cn(glassCard, 'w-[142px] px-2.5 py-2')}>
                <div className="flex items-center justify-between">
                  <span className="text-[8.5px] font-semibold uppercase tracking-[0.14em] text-white/35">
                    Pipeline
                  </span>
                  <ArrowUpRight className="h-3 w-3 text-emerald-300/70" />
                </div>
                <p className="mt-1 text-[12px] font-semibold text-white/85">
                  12 oportunidades
                  <span className="ml-1 text-[8.5px] font-medium text-emerald-300/80">+3</span>
                </p>
                <div className="mt-1.5 space-y-1">
                  {['w-4/5 from-[#3750f0] to-[#6d5bff]', 'w-3/5 from-[#6d5bff] to-[#a78bfa]', 'w-2/5 from-[#a78bfa] to-[#22d3ee]'].map(
                    (bar) => (
                      <div key={bar} className="h-1 w-full rounded-full bg-white/[0.06]">
                        <span className={cn('block h-1 rounded-full bg-gradient-to-r', bar)} />
                      </div>
                    )
                  )}
                </div>
              </div>
            </FloatCard>
          </motion.div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-4 border-t border-white/[0.07] pt-4 text-[10px] text-white/30">
          <span>© {AUTH_YEAR} SparkBot</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-white/35" />
            Acceso seguro
          </span>
        </div>
      </div>
    </aside>
  );
};
