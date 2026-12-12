import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LogOut, User, ChevronDown, ChevronLeft, ChevronRight, Building2, Users, CreditCard, Palette,
} from 'lucide-react';
import { useTheme, type Theme } from '../../contexts/ThemeContext';
import { cn } from '../../utils/cn';
import { useAuth } from '../../contexts/AuthContext';
import { useCustomization } from '../../contexts/CustomizationContext';
import { hasRouteAccess } from '../../modules/auth/constants';
import { usePermissions } from '../../hooks/usePermissions';
import { getOrganizations } from '../../services/api';

interface OrganizationOption {
  id: string;
  name: string;
  role?: string;
}

interface UserMenuProps {
  collapsed?: boolean;
}

const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'sidebar-dark', label: 'Medio claro' },
  { value: 'sidebar-light', label: 'Medio oscuro' },
  { value: 'dark', label: 'Oscuro' },
];

function ThemePreview({ value }: { value: Theme }) {
  const sidebarDark = value === 'dark' || value === 'sidebar-dark';
  const contentDark = value === 'dark' || value === 'sidebar-light';
  return (
    <span className="flex h-5 w-9 shrink-0 overflow-hidden rounded-md border border-slate-300 dark:border-slate-600">
      <span className="w-[32%] border-r border-slate-300/60 dark:border-white/10" style={{ background: sidebarDark ? '#1a1a1a' : '#ffffff' }} />
      <span className="flex-1" style={{ background: contentDark ? '#252525' : '#f1f5f9' }} />
    </span>
  );
}

function MenuItem({ icon, label, onClick, disabled }: { icon: React.ReactNode; label: string; onClick: (e: any) => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl transition-colors text-left disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="text-slate-400">{icon}</span>
      {label}
    </button>
  );
}

export const UserMenu = ({ collapsed = false }: UserMenuProps) => {
  const { theme, setTheme } = useTheme();
  const { user, logout, activeProfile, clearProfile, organizationId, primaryOrganizationId, switchOrganization } = useAuth();
  const { can } = usePermissions();
  const { setIsCustomizeOpen } = useCustomization();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [loadingOrganizations, setLoadingOrganizations] = useState(false);
  const [organizationError, setOrganizationError] = useState<string | null>(null);
  const [switchingOrganizationId, setSwitchingOrganizationId] = useState<string | null>(null);

  const role = user?.role || 'empresa';

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoadingOrganizations(true);
    setOrganizationError(null);

    void getOrganizations()
      .then((data) => {
        if (!cancelled) setOrganizations(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setOrganizationError('No se pudieron cargar tus tiendas.');
      })
      .finally(() => {
        if (!cancelled) setLoadingOrganizations(false);
      });

    return () => { cancelled = true; };
  }, [isOpen]);

  const handleOrganizationSwitch = async (nextOrganizationId: string) => {
    setSwitchingOrganizationId(nextOrganizationId);
    setOrganizationError(null);
    try {
      await switchOrganization(nextOrganizationId);
      setIsOpen(false);
      navigate('/');
    } catch {
      setOrganizationError('No se pudo cambiar de tienda. Inténtalo de nuevo.');
    } finally {
      setSwitchingOrganizationId(null);
    }
  };

  if (!user) return null;

  const displayName = activeProfile?.name || user.full_name || user.email || 'Usuario';
  const roleLabel = activeProfile ? 'Equipo' : ({
    super_admin: 'Super Admin',
    admin: 'Administrador',
    empresa: 'Empresa',
    staff: 'Usuario común',
    agent: 'Agente',
  }[user.role || ''] || 'Usuario');

  const themeIndex = Math.max(0, THEME_OPTIONS.findIndex((o) => o.value === theme));
  const currentTheme = THEME_OPTIONS[themeIndex];
  const cycleTheme = (direction: 1 | -1) => {
    const next = THEME_OPTIONS[(themeIndex + direction + THEME_OPTIONS.length) % THEME_OPTIONS.length];
    setTheme(next.value);
  };

  return (
    <div className={`relative ${collapsed ? 'flex justify-center' : ''}`}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Abrir menú de usuario"
        aria-expanded={isOpen}
        className={collapsed
          ? 'flex items-center justify-center p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 transition-colors'
          : 'w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-slate-50/70 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors'}
        title={collapsed ? displayName : undefined}
      >
        <img
          src={`https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=random`}
          alt="avatar"
          className={`${collapsed ? 'w-8 h-8' : 'w-7 h-7'} rounded-lg object-cover shrink-0`}
        />
        {!collapsed && (
          <>
            <div className="overflow-hidden flex-1 min-w-0 text-left">
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate leading-tight">
                {displayName}
              </p>
              <p className="text-[9px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate leading-tight mt-0.5">
                {roleLabel}
              </p>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
          </>
        )}
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className={`absolute z-50 w-64 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 ${collapsed ? 'left-full ml-2 bottom-0' : 'left-0 right-0 bottom-full mb-2 w-full'}`}>
            <div className="px-4 py-4 border-b border-[#E5E7EB] dark:border-[#3a3a3a]">
              <div className="flex items-center gap-3">
                <img
                  src={`https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=random`}
                  alt="avatar"
                  className="w-10 h-10 rounded-xl object-cover"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {displayName}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{user.email}</p>
                </div>
              </div>
            </div>

            <div className="p-2 space-y-0.5">
              {(organizations.length > 1 || user.role === 'super_admin') && (
                <>
                  <p className="px-3 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Mis tiendas</p>
                  {loadingOrganizations ? (
                    <p className="px-3 py-2 text-xs text-slate-400">Cargando tiendas...</p>
                  ) : organizations.length > 0 ? organizations.map((organization) => (
                    <button
                      key={organization.id}
                      type="button"
                      disabled={Boolean(switchingOrganizationId)}
                      onClick={() => void handleOrganizationSwitch(organization.id)}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50"
                    >
                      <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">
                        {organization.name}
                        {organization.id === organizationId && <span className="ml-2 text-[10px] text-emerald-500">Actual</span>}
                      </span>
                      {switchingOrganizationId === organization.id && <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-accent-500" />}
                    </button>
                  )) : (
                    <p className="px-3 py-2 text-xs text-slate-400">No hay membresías de tienda.</p>
                  )}
                  {organizationError && <p role="alert" className="px-3 py-2 text-xs text-red-500">{organizationError}</p>}
                  <div className="my-1 border-t border-[#E5E7EB] dark:border-[#3a3a3a]" />
                </>
              )}
              {user.role === 'empresa' && activeProfile && (
                <MenuItem icon={<Users className="w-4 h-4" />} label="Cambiar Perfil" onClick={() => { clearProfile(); setIsOpen(false); }} />
              )}
              {user.role === 'super_admin' && primaryOrganizationId && primaryOrganizationId !== organizationId && (
                <MenuItem
                  icon={<Building2 className="w-4 h-4" />}
                  label={switchingOrganizationId === primaryOrganizationId ? 'Cambiando...' : 'Volver a mi empresa'}
                  disabled={Boolean(switchingOrganizationId)}
                  onClick={() => { void handleOrganizationSwitch(primaryOrganizationId); }}
                />
              )}
              <MenuItem icon={<User className="w-4 h-4" />} label="Mi Perfil y Ajustes" onClick={() => { navigate('/settings'); setIsOpen(false); }} />

              <p className="px-3 pt-2 pb-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Tema</p>
              <div className="px-3 pb-2">
                <div className="flex items-center gap-1 rounded-xl border border-[#E5E7EB] dark:border-[#3a3a3a] bg-slate-50/70 dark:bg-white/[0.03] px-1.5 py-1.5">
                  <button
                    type="button"
                    aria-label="Tema anterior"
                    onClick={(e) => { e.stopPropagation(); cycleTheme(-1); }}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-white/10 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex flex-1 items-center justify-center gap-2 min-w-0">
                    <ThemePreview value={currentTheme.value} />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{currentTheme.label}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Tema siguiente"
                    onClick={(e) => { e.stopPropagation(); cycleTheme(1); }}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-white/10 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-center gap-1">
                  {THEME_OPTIONS.map((option, index) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-label={`Tema ${option.label}`}
                      onClick={(e) => { e.stopPropagation(); setTheme(option.value); }}
                      className={cn(
                        'h-1 rounded-full transition-all duration-200',
                        index === themeIndex ? 'w-4 bg-accent-500' : 'w-1.5 bg-slate-300 dark:bg-slate-600 hover:bg-slate-400',
                      )}
                    />
                  ))}
                </div>
              </div>
              {can('billing.read') && hasRouteAccess(role, '/billing') && <MenuItem icon={<CreditCard className="w-4 h-4" />} label="Facturación" onClick={() => { navigate('/billing'); setIsOpen(false); }} />}
              {can('settings.manage') && (
                <MenuItem icon={<Palette className="w-4 h-4" />} label="Personalizar" onClick={() => { setIsCustomizeOpen(true); setIsOpen(false); }} />
              )}

              {can('platform.manage') && (
                <>
                  <div className="my-1 border-t border-[#E5E7EB] dark:border-[#3a3a3a]" />
                  <p className="px-3 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Administración</p>
                  <MenuItem icon={<Building2 className="w-4 h-4" />} label="Organizaciones" onClick={() => { navigate('/admin/organizations'); setIsOpen(false); }} />
                  <MenuItem icon={<Users className="w-4 h-4" />} label="Personal (Staff)" onClick={() => { navigate('/admin/staff'); setIsOpen(false); }} />
                </>
              )}
            </div>

            <div className="border-t border-[#E5E7EB] dark:border-[#3a3a3a] p-2">
              <button
                onClick={() => { logout(); setIsOpen(false); }}
                className="w-full flex items-center gap-3 px-3 py-2 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Cerrar Sesión
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
