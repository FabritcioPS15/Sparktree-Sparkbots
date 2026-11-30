import { MessageCircle } from 'lucide-react';
import { cn } from '../../utils/cn';

export const AUTH_YEAR = new Date().getFullYear();

export const AUTH_HOME_BY_ROLE: Record<string, string> = {
  super_admin: '/superadmin/companies',
  admin: '/',
  empresa: '/',
  staff: '/',
  agent: '/conversations',
};

export const ROLE_ALLOWED_PREFIXES: Record<string, string[]> = {
  super_admin: ['*'],
  admin: ['*'],
  empresa: ['*'],
  staff: ['/', '/conversations', '/email', '/calendar', '/clients', '/leads', '/support', '/agents', '/knowledge-base', '/notifications', '/settings'],
  agent: ['/conversations', '/clients', '/knowledge-base', '/notifications', '/settings'],
};

export const ROLE_FALLBACK: Record<string, string> = {
  agent: '/conversations',
  staff: '/',
  admin: '/',
  empresa: '/',
  super_admin: '/superadmin/companies',
};

export const hasRouteAccess = (role: string, pathname: string): boolean => {
  const prefixes = ROLE_ALLOWED_PREFIXES[role] || [];
  if (prefixes.includes('*')) {
    return role === 'admin' ? !pathname.startsWith('/superadmin') : true;
  }
  if (pathname === '/') return prefixes.includes('/');
  const pathSegments = pathname.split('/').filter(Boolean);
  return prefixes.some((prefix) => {
    const prefixSegments = prefix.split('/').filter(Boolean);
    if (prefixSegments.length === 0) return false;
    return prefixSegments.every((segment, index) => pathSegments[index] === segment);
  });
};

export const REMEMBER_EMAIL_KEY = 'sparkbot:remember-email';

export const AuthLogoMark = ({ className }: { className?: string }) => (
  <div
    className={cn(
      'relative flex h-10 w-10 items-center justify-center rounded-[13px] bg-[linear-gradient(140deg,#3750f0_0%,#5b5bf7_55%,#7c5cff_100%)] text-white',
      'shadow-[0_10px_24px_-10px_rgba(55,80,240,0.9)]',
      className
    )}
  >
    <span aria-hidden className="absolute inset-0 rounded-[13px] ring-1 ring-inset ring-white/25" />
    <MessageCircle className="h-[52%] w-[52%]" />
  </div>
);

export const AuthLogo = ({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) => (
  <div className="flex items-center gap-2.5">
    <AuthLogoMark
      className={compact ? 'h-9 w-9 rounded-[11px] [@media(max-height:700px)]:h-6 [@media(max-height:700px)]:w-6 [@media(max-height:700px)]:rounded-[7px]' : undefined}
    />
    <div className="leading-tight">
      <p
        className={cn(
          'font-semibold tracking-[-0.01em]',
          compact ? 'text-[15px] [@media(max-height:700px)]:text-[13px]' : 'text-[16.5px]',
          dark ? 'text-white' : 'text-slate-900'
        )}
      >
        SparkBot
      </p>
      {!compact && (
        <p className={cn('text-[9px] font-medium uppercase tracking-[0.24em]', dark ? 'text-white/35' : 'text-slate-400')}>
          Suite multicanal
        </p>
      )}
    </div>
  </div>
);
