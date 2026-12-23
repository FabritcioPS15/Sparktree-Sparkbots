import { useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { BriefcaseBusiness, ContactRound, FileText, Goal, Users } from 'lucide-react';
import { usePermissions } from '../../../hooks/usePermissions';

const sections = [
  { to: '/crm', label: 'Resumen CRM', permission: 'crm.read', icon: BriefcaseBusiness, end: true },
  { to: '/clients', label: 'Contactos', permission: 'contacts.read', icon: ContactRound, end: false },
  { to: '/leads', label: 'Leads', permission: 'leads.read', icon: Users, end: true },
  { to: '/pipeline', label: 'Pipeline', permission: 'crm.read', icon: Goal, end: true },
  { to: '/cotizaciones', label: 'Cotizaciones', permission: 'quotes.read', icon: FileText, end: true },
] as const;

export const CrmSectionNav = () => {
  const { can } = usePermissions();
  const visibleSections = sections.filter((section) => can(section.permission));
  const { pathname } = useLocation();
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = strip.current;
    const active = bar?.querySelector('[aria-current="page"]');
    if (!bar || !active) return;
    const bounds = bar.getBoundingClientRect();
    const link = active.getBoundingClientRect();
    if (link.right > bounds.right) bar.scrollLeft += link.right - bounds.right;
    else if (link.left < bounds.left) bar.scrollLeft += link.left - bounds.left;
  }, [pathname, can]);

  if (visibleSections.length < 2) return null;

  return (
    <nav aria-label="Secciones del CRM" className="mb-5 border-b border-slate-200 dark:border-slate-800">
      <div ref={strip} className="flex min-w-0 items-center gap-1 overflow-x-auto custom-scrollbar">
        {visibleSections.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `group relative inline-flex min-h-11 shrink-0 items-center gap-2 px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500 sm:px-4 ${isActive
              ? 'text-accent-700 dark:text-accent-400'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
          >
            {({ isActive }) => (
              <>
                <Icon aria-hidden="true" className="h-4 w-4" />
                <span>{label}</span>
                <span className={`absolute inset-x-3 bottom-0 h-0.5 rounded-full transition-colors sm:inset-x-4 ${isActive ? 'bg-accent-500' : 'bg-transparent group-hover:bg-slate-300 dark:group-hover:bg-slate-600'}`} />
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
};
