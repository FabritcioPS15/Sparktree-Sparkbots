import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Moon, Sun, Menu, LogOut, User,
  ChevronDown, Building2, Users, Search, CreditCard,
  Share2, Palette, Lock
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { NotificationBell } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import { useConnections } from '../../contexts/ConnectionsContext';
import { useCustomization, STATUS_GROUPS, BADGE_VARIANTS, LOCKED_STATUS_VARIANTS, isLockedStatus } from '../../contexts/CustomizationContext';
import { hasRouteAccess } from '../../modules/auth/constants';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger } from 'react-icons/fa';
import { SiTiktok } from 'react-icons/si';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { getOrganizations } from '../../services/api';

interface HeaderProps {
  onMenuClick?: () => void;
}

interface OrganizationOption {
  id: string;
  name: string;
  role?: string;
}

const getSearchResults = (query: string, role: string) => {
  const q = query.trim().toLowerCase();
  const allowedItems = SEARCH_ITEMS.filter((item) => hasRouteAccess(role, item.path));
  if (!q) return allowedItems;
  return allowedItems.filter((item) =>
    item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q)
  );
};

const SEARCH_ITEMS = [
  { label: 'Dashboard', path: '/', keywords: 'inicio panel dashboard home' },
  { label: 'Clientes', path: '/clients', keywords: 'clientes contactos directorio crm' },
  { label: 'Conversaciones', path: '/conversations', keywords: 'conversaciones chats mensajes inbox whatsapp telegram instagram facebook tiktok' },
  { label: 'Catálogos', path: '/catalogs', keywords: 'catalogos productos servicios' },
  { label: 'Todos los leads', path: '/leads', keywords: 'todos leads potenciales prospectos oportunidades ventas' },
  { label: 'Analíticas', path: '/analytics', keywords: 'analiticas metricas graficos rendimiento' },
  { label: 'Reportes', path: '/reports', keywords: 'reportes informes datos' },
  { label: 'Flujos', path: '/flow-manager', keywords: 'flujos bots chatbot automatizacion flow' },
  { label: 'Plantillas', path: '/message-templates', keywords: 'plantillas mensajes templates' },
  { label: 'Horarios de Atención', path: '/business-hours', keywords: 'horarios atencion disponibilidad' },
  { label: 'Knowledge Bases', path: '/knowledge-bases', keywords: 'knowledge bases conocimiento' },
  { label: 'Atención', path: '/support', keywords: 'soporte atencion central' },
  { label: 'Agentes', path: '/agents', keywords: 'agentes soporte equipo' },
  { label: 'Base de Conocimiento', path: '/knowledge-base', keywords: 'base conocimiento articulos guias' },
  { label: 'Notificaciones', path: '/notifications', keywords: 'notificaciones alertas avisos' },
  { label: 'Webhooks', path: '/webhooks', keywords: 'webhooks api integraciones' },
  { label: 'Roles y Permisos', path: '/roles-permissions', keywords: 'roles permisos accesos' },
  { label: 'Auditoría', path: '/audit-logs', keywords: 'auditoria logs registro' },
  { label: 'Facturación', path: '/billing', keywords: 'facturacion billing' },
  { label: 'Planes', path: '/billing/plans', keywords: 'planes precios suscripcion' },
  { label: 'Pagos', path: '/billing/payments', keywords: 'pagos metodos facturas' },
  { label: 'Uso', path: '/billing/usage', keywords: 'uso consumo recursos' },
  { label: 'Ajustes', path: '/settings', keywords: 'ajustes configuracion settings' },
  { label: 'Conexiones', path: '/connections', keywords: 'conexiones canales' },
  { label: 'WhatsApp', path: '/whatsapp-qr', keywords: 'whatsapp qr escanear' },
  { label: 'Multi WhatsApp', path: '/multi-whatsapp', keywords: 'multi whatsapp numeros lineas' },
  { label: 'Telegram', path: '/telegram-config', keywords: 'telegram bot' },
  { label: 'Instagram', path: '/instagram-config', keywords: 'instagram' },
  { label: 'Facebook', path: '/facebook-config', keywords: 'facebook messenger' },
  { label: 'TikTok', path: '/tiktok-config', keywords: 'tiktok' },
  { label: 'CRM', path: '/crm', keywords: 'crm clientes relacion' },
  { label: 'Embudo de ventas', path: '/pipeline', keywords: 'pipeline embudo ventas kanban etapas oportunidades' },
  { label: 'Email', path: '/email', keywords: 'correo email bandeja' },
  { label: 'Calendario', path: '/calendar', keywords: 'calendario agenda citas eventos' },
  { label: 'Pedidos', path: '/orders', keywords: 'pedidos ordenes compras' },
  { label: 'Promociones', path: '/promotions', keywords: 'promociones descuentos campañas' },
  { label: 'Campañas', path: '/campaigns', keywords: 'campañas mensajes masivos excel whatsapp broadcast envíos' },
  { label: 'Cotizaciones', path: '/cotizaciones', keywords: 'cotizaciones presupuestos' },
  { label: 'Organizaciones', path: '/admin/organizations', keywords: 'organizaciones empresas admin' },
  { label: 'Personal', path: '/admin/staff', keywords: 'personal staff equipo' },
  { label: 'Empresas', path: '/superadmin/companies', keywords: 'empresas superadmin' },
  { label: 'Métricas del Negocio', path: '/superadmin/business-metrics', keywords: 'metricas negocio superadmin' },
  { label: 'Logs del Sistema', path: '/superadmin/system-logs', keywords: 'logs sistema superadmin' },
  { label: 'Proveedores LLM', path: '/ai/providers', keywords: 'ai proveedores llm inteligencia' },
];

export const Header = ({ onMenuClick }: HeaderProps) => {
  const { theme, toggleTheme } = useTheme();
  const { user, logout, activeProfile, clearProfile, organizationId, primaryOrganizationId, switchOrganization } = useAuth();
  const role = user?.role || 'empresa';
  const canManageWorkspace = hasRouteAccess(role, '/connections');
  const { connections } = useConnections();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSocialOpen, setIsSocialOpen] = useState(false);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [loadingOrganizations, setLoadingOrganizations] = useState(false);
  const [organizationError, setOrganizationError] = useState<string | null>(null);
  const [switchingOrganizationId, setSwitchingOrganizationId] = useState<string | null>(null);
  const [customizeTab, setCustomizeTab] = useState('accent');
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(['Pagos', 'layout']));
  const toggleSection = (key: string) => setOpenSections(prev => { const next = new Set(prev); next.has(key) ? next.delete(key) : next.add(key); return next; });
  const {
    accentColor, setAccentColor,
    customAccentHex, setCustomAccentHex,
    tableDensity, setTableDensity,
    layoutMode, setLayoutMode,
    cardStyle, setCardStyle,
    fontSize, setFontSize,
    fontFamily, setFontFamily,
    radiusSize, setRadiusSize,
    statusColors, setStatusColor,
  } = useCustomization();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isProfileOpen) return;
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
  }, [isProfileOpen]);

  const handleOrganizationSwitch = async (nextOrganizationId: string) => {
    setSwitchingOrganizationId(nextOrganizationId);
    setOrganizationError(null);
    try {
      await switchOrganization(nextOrganizationId);
      setIsProfileOpen(false);
      navigate('/');
    } catch {
      setOrganizationError('No se pudo cambiar de tienda. Inténtalo de nuevo.');
    } finally {
      setSwitchingOrganizationId(null);
    }
  };

  const platformIcons: Record<string, any> = {
    whatsapp: FaWhatsapp,
    telegram: FaTelegram,
    instagram: FaInstagram,
    facebook_messenger: FaFacebookMessenger,
    tiktok: SiTiktok,
  };

  const platformRoutes: Record<string, string> = {
    whatsapp: '/whatsapp-qr',
    telegram: '/telegram-config',
    instagram: '/instagram-config',
    facebook_messenger: '/facebook-config',
    tiktok: '/tiktok-config',
  };

  const platformColors: Record<string, string> = {
    whatsapp: 'text-emerald-500',
    telegram: 'text-sky-500',
    instagram: 'text-pink-500',
    facebook_messenger: 'text-blue-500',
    tiktok: 'text-slate-900 dark:text-white',
  };

  return (
    <header className="sticky top-0 z-[70] bg-[#F8FAFC] dark:bg-[#1a1a1a] transition-colors duration-300 shadow-sm">
      <div className="relative flex items-center justify-between h-14 px-6">

        {/* Left: mobile menu + search */}
        <div className="flex items-center gap-3">
          <button
            onClick={onMenuClick}
            className="md:hidden p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Abrir menú"
          >
            <Menu className="w-4 h-4 text-slate-600 dark:text-slate-400" />
          </button>

          {/* Mobile search icon (icon next to menu, dropdown centered on screen) */}
          <div className="md:hidden relative">
            <button
              onClick={() => { setIsSearchOpen(!isSearchOpen); setIsSocialOpen(false); setIsProfileOpen(false); }}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-500"
              title="Buscar"
            >
              <Search className="w-4 h-4" />
            </button>
            {isSearchOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsSearchOpen(false)} />
                <div className="fixed left-1/2 top-16 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <input
                    type="text"
                    placeholder="Buscar módulos..."
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const results = getSearchResults(searchQuery, role);
                        if (results.length > 0) {
                          navigate(results[0].path);
                          setIsSearchOpen(false);
                          setSearchQuery('');
                        }
                      }
                    }}
                    className="w-full px-4 py-3 bg-transparent text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 outline-none border-b border-[#E5E7EB] dark:border-[#3a3a3a]"
                  />
                  <div className="max-h-72 overflow-y-auto py-1.5">
                    {getSearchResults(searchQuery, role).length === 0 ? (
                      <div className="px-4 py-4 text-center text-xs text-slate-400">Sin resultados</div>
                    ) : (
                      getSearchResults(searchQuery, role).slice(0, 8).map((item) => (
                        <button
                          key={item.path}
                          onClick={() => { navigate(item.path); setIsSearchOpen(false); setSearchQuery(''); }}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left"
                        >
                          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          {item.label}
                          <span className="ml-auto text-[10px] text-slate-400">{item.path}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Desktop search */}
          <div className="hidden md:block relative">
            <button
              onClick={() => { setIsSearchOpen(!isSearchOpen); setIsSocialOpen(false); setIsProfileOpen(false); }}
              className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-lg text-sm font-medium text-slate-400 hover:text-slate-600 dark:hover:text-accent-300 hover:border-slate-300 dark:hover:border-slate-700 transition-all w-56"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="text-xs">Buscar...</span>
              <span className="ml-auto text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 px-1.5 py-0.5 rounded-md">⌘K</span>
            </button>

            {isSearchOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsSearchOpen(false)} />
                <div className="absolute left-0 top-full mt-2 w-80 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <input
                    type="text"
                    placeholder="Buscar módulos..."
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const results = getSearchResults(searchQuery, role);
                        if (results.length > 0) {
                          navigate(results[0].path);
                          setIsSearchOpen(false);
                          setSearchQuery('');
                        }
                      }
                    }}
                    className="w-full px-4 py-3 bg-transparent text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 outline-none border-b border-[#E5E7EB] dark:border-[#3a3a3a]"
                  />
                  <div className="max-h-72 overflow-y-auto py-1.5">
                    {getSearchResults(searchQuery, role).length === 0 ? (
                      <div className="px-4 py-4 text-center text-xs text-slate-400">Sin resultados</div>
                    ) : (
                      getSearchResults(searchQuery, role).slice(0, 8).map((item) => (
                        <button
                          key={item.path}
                          onClick={() => { navigate(item.path); setIsSearchOpen(false); setSearchQuery(''); }}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left"
                        >
                          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          {item.label}
                          <span className="ml-auto text-[10px] text-slate-400">{item.path}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right: channels + notifications + profile */}
        <div className="flex items-center gap-1.5">

          {/* Desktop channel pills */}
          {canManageWorkspace && (
          <div className="hidden md:flex items-center gap-1 px-2 py-1 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-xl">
            {Object.keys(platformIcons).map((platform) => {
              const Icon = platformIcons[platform];
              const conn = connections.find((c) => c.platform_type === platform);
              const isConnected = conn?.status === 'connected';
              const route = platformRoutes[platform];
              const color = platformColors[platform];

              return (
                <button
                  key={platform}
                  onClick={() => navigate(route)}
                  title={`${platform} — ${isConnected ? 'Conectado' : 'Desconectado'}`}
                  className="relative p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Icon className={`w-4 h-4 transition-colors ${isConnected ? color : 'text-slate-300 dark:text-slate-700'}`} />
                  <span className={`absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full border border-white dark:border-[#242424] ${isConnected ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`} />
                </button>
              );
            })}
          </div>
          )}

          {/* Mobile social dropdown */}
          {canManageWorkspace && (
          <div className="md:hidden relative">
            <button
              onClick={() => { setIsSocialOpen(!isSocialOpen); setIsSearchOpen(false); setIsProfileOpen(false); }}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-500"
              title="Redes"
            >
              <Share2 className="w-4 h-4" />
            </button>
            {isSocialOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsSocialOpen(false)} />
                <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="flex items-center gap-1 p-2">
                    {Object.keys(platformIcons).map((platform) => {
                      const Icon = platformIcons[platform];
                      const conn = connections.find((c) => c.platform_type === platform);
                      const isConnected = conn?.status === 'connected';
                      const route = platformRoutes[platform];
                      const color = platformColors[platform];
                      return (
                        <button
                          key={platform}
                          onClick={() => { navigate(route); setIsSocialOpen(false); }}
                          title={`${platform} — ${isConnected ? 'Conectado' : 'Desconectado'}`}
                          className="relative p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Icon className={`w-5 h-5 transition-colors ${isConnected ? color : 'text-slate-300 dark:text-slate-700'}`} />
                          <span className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full border border-white dark:border-[#242424] ${isConnected ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
          )}


          {/* Notifications (consistent with other icon buttons) */}
          {hasRouteAccess(role, '/notifications') && <NotificationBell />}

          {/* Profile dropdown */}
          <div className="relative">
            <button
              onClick={() => { setIsProfileOpen(!isProfileOpen); setIsSearchOpen(false); setIsSocialOpen(false); }}
              aria-label="Abrir menú de usuario"
              aria-expanded={isProfileOpen}
              className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg hover:bg-white dark:hover:bg-[#242424] border border-transparent hover:border-[#E5E7EB] dark:hover:border-[#333333] transition-all"
            >
              <img
                src={`https://ui-avatars.com/api/?name=${activeProfile?.name || user?.full_name || 'Usuario'}&background=random`}
                alt="avatar"
                className="w-7 h-7 rounded-lg object-cover"
              />
              <div className="hidden md:block text-left">
                <p className="text-xs font-semibold text-slate-900 dark:text-white leading-none truncate max-w-[90px]">
                  {activeProfile?.name || user?.full_name || 'Usuario'}
                </p>
                <p className="text-[10px] font-medium text-slate-500 capitalize leading-none mt-0.5">
                  {activeProfile ? 'Equipo' : ({
                    super_admin: 'Super Admin',
                    admin: 'Administrador',
                    empresa: 'Empresa',
                    staff: 'Usuario común',
                    agent: 'Agente',
                  }[user?.role || ''] || 'Usuario')}
                </p>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isProfileOpen ? 'rotate-180' : ''}`} />
            </button>

            {isProfileOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsProfileOpen(false)} />
                <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="px-4 py-4 border-b border-[#E5E7EB] dark:border-[#3a3a3a]">
                    <div className="flex items-center gap-3">
                      <img
                        src={`https://ui-avatars.com/api/?name=${activeProfile?.name || user?.full_name || 'Usuario'}&background=random`}
                        alt="avatar"
                        className="w-10 h-10 rounded-xl object-cover"
                      />
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate max-w-[160px]">
                          {activeProfile?.name || user?.full_name || 'Usuario'}
                        </p>
                        <p className="text-xs text-slate-500 truncate max-w-[160px]">{user?.email}</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-2 space-y-0.5">
                    {(organizations.length > 1 || user?.role === 'super_admin') && (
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
                    {user?.role === 'empresa' && activeProfile && (
                      <MenuItem icon={<Users className="w-4 h-4" />} label="Cambiar Perfil" onClick={() => { clearProfile(); setIsProfileOpen(false); }} />
                    )}
                    {user?.role === 'super_admin' && primaryOrganizationId && primaryOrganizationId !== organizationId && (
                      <MenuItem
                        icon={<Building2 className="w-4 h-4" />}
                        label={switchingOrganizationId === primaryOrganizationId ? 'Cambiando...' : 'Volver a mi empresa'}
                        disabled={Boolean(switchingOrganizationId)}
                        onClick={() => { void handleOrganizationSwitch(primaryOrganizationId); }}
                      />
                    )}
                    <MenuItem icon={<User className="w-4 h-4" />} label="Mi Perfil y Ajustes" onClick={() => { navigate('/settings'); setIsProfileOpen(false); }} />
                    <MenuItem icon={theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />} label={theme === 'light' ? 'Modo Oscuro' : 'Modo Claro'} onClick={(e) => { e.stopPropagation(); toggleTheme(); }} />
                    {canManageWorkspace && <MenuItem icon={<CreditCard className="w-4 h-4" />} label="Facturación" onClick={() => { navigate('/billing'); setIsProfileOpen(false); }} />}
                    {(user?.role === 'admin' || user?.role === 'super_admin') && (
                      <MenuItem icon={<Palette className="w-4 h-4" />} label="Personalizar" onClick={() => { setIsCustomizeOpen(true); setIsProfileOpen(false); }} />
                    )}

                    {(user?.role === 'admin' || user?.role === 'super_admin') && (
                      <>
                        <div className="my-1 border-t border-[#E5E7EB] dark:border-[#3a3a3a]" />
                        <p className="px-3 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Administración</p>
                        <MenuItem icon={<Building2 className="w-4 h-4" />} label="Organizaciones" onClick={() => { navigate('/admin/organizations'); setIsProfileOpen(false); }} />
                        <MenuItem icon={<Users className="w-4 h-4" />} label="Personal (Staff)" onClick={() => { navigate('/admin/staff'); setIsProfileOpen(false); }} />
                      </>
                    )}
                  </div>

                  <div className="border-t border-[#E5E7EB] dark:border-[#3a3a3a] p-2">
                    <button
                      onClick={() => { logout(); setIsProfileOpen(false); }}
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
        </div>
      </div>

      <div className="border-b border-slate-200/60 dark:border-white/5" />

      {/* Customization Modal */}
      <Modal
        open={isCustomizeOpen}
        onClose={() => setIsCustomizeOpen(false)}
        title="Personalizar"
        subtitle="Adapta la interfaz a tu estilo"
        icon={<Palette className="w-5 h-5 text-accent-500" />}
        size="md"
      >
        <div className="flex flex-col h-[580px]">
          {/* Tab bar */}
          <div className="flex gap-1 px-4 py-3 border-b border-slate-200 dark:border-slate-700/50 bg-slate-50/50 dark:bg-white/[0.02]">
            {[
              { key: 'accent', label: 'Color Acento', icon: '🎨' },
              { key: 'status', label: 'Estados', icon: '🏷️' },
              { key: 'appearance', label: 'Apariencia', icon: '✨' },
              { key: 'preview', label: 'Vista Previa', icon: '👁️' },
            ].map((tab) => {
              const isActive = customizeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setCustomizeTab(tab.key)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all ${isActive
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-black shadow-sm'
                      : 'text-slate-400 hover:text-slate-600 dark:hover:text-accent-300 hover:bg-slate-100 dark:hover:bg-white/5'
                    }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Scrollable content area */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {/* TAB: Color Acento */}
            {customizeTab === 'accent' && (
              <div className="space-y-5">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                  <span className="w-4 h-px bg-slate-200 dark:bg-slate-700" />
                  COLORES PREDETERMINADOS
                </p>
                <div className="grid grid-cols-4 gap-3">
                  {[
                    { key: 'violet', hex: '#8b5cf6', label: 'Violeta' },
                    { key: 'blue', hex: '#3b82f6', label: 'Azul' },
                    { key: 'indigo', hex: '#6366f1', label: 'Indigo' },
                    { key: 'cyan', hex: '#06b6d4', label: 'Cian' },
                    { key: 'teal', hex: '#14b8a6', label: 'Teal' },
                    { key: 'emerald', hex: '#10b981', label: 'Esmeralda' },
                    { key: 'lime', hex: '#84cc16', label: 'Lima' },
                    { key: 'amber', hex: '#f59e0b', label: 'Ambar' },
                    { key: 'orange', hex: '#f97316', label: 'Naranja' },
                    { key: 'rose', hex: '#f43f5e', label: 'Rosa' },
                    { key: 'pink', hex: '#ec4899', label: 'Rosa Fuerte' },
                    { key: 'red', hex: '#ef4444', label: 'Rojo' },
                  ].map(({ key, hex, label }) => (
                    <button
                      key={key}
                      onClick={() => setAccentColor(key)}
                      className={`relative flex flex-col items-center gap-2 p-3 rounded-xl transition-all ${accentColor === key
                          ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white bg-slate-50 dark:bg-white/5 shadow-md'
                          : 'hover:bg-slate-50 dark:hover:bg-white/5 hover:shadow-sm'
                        }`}
                    >
                      <span className={`w-10 h-10 rounded-xl shadow-sm transition-transform ${accentColor === key ? 'scale-110' : ''}`} style={{ backgroundColor: hex }} />
                      <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 truncate w-full text-center">{label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <label className="relative cursor-pointer">
                    <input
                      type="color"
                      value={accentColor === 'custom' ? customAccentHex : '#10b981'}
                      onChange={(e) => { setCustomAccentHex(e.target.value); setAccentColor('custom'); }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <span className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all ${accentColor === 'custom'
                        ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white bg-slate-50 dark:bg-white/5 shadow-md'
                        : 'bg-slate-100/50 dark:bg-white/5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'
                      }`}>
                      <span className="w-6 h-6 rounded-lg" style={{ backgroundColor: accentColor === 'custom' ? customAccentHex : '#10b981' }} />
                      Personalizado
                    </span>
                  </label>
                  {accentColor === 'custom' && (
                    <span className="text-[10px] font-mono text-slate-400 bg-slate-100 dark:bg-white/5 px-2 py-1 rounded-lg">{customAccentHex}</span>
                  )}
                </div>
              </div>
            )}

            {/* TAB: Estados */}
            {customizeTab === 'status' && (
              <div className="space-y-2">
                {STATUS_GROUPS.map((group) => {
                  const isOpen = openSections.has(group.name);
                  return (
                    <div key={group.name} className="border border-slate-200 dark:border-slate-700/50 rounded-xl overflow-hidden">
                      <button
                        onClick={() => toggleSection(group.name)}
                        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                      >
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">{group.name}</span>
                        <svg className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                      </button>
                      {isOpen && (
                        <div className="px-4 pb-3 space-y-2 border-t border-slate-100 dark:border-slate-800">
                          {group.keys.map((status) => {
                            const labels: Record<string, string> = {
                              pending: 'Pendiente', paid: 'Pagado', cancelled: 'Cancelado', refunded: 'Reembolsado', overdue: 'Vencido',
                              processing: 'Procesando', sent: 'Enviado', delivered: 'Entregado', returned: 'Devuelto',
                              active: 'Activo', inactive: 'Inactivo', error: 'Error', success: 'Exito', warning: 'Advertencia', info: 'Info',
                              connected: 'Conectado', connecting: 'Conectando', disconnected: 'Desconectado',
                              draft: 'Borrador', accepted: 'Aceptado', rejected: 'Rechazado', expired: 'Expirado',
                            };
                            const currentVariant = isLockedStatus(status) ? LOCKED_STATUS_VARIANTS[status] : (statusColors[status] || 'warning');
                            const colorMap: Record<string, string> = {
                              primary: 'bg-accent-500', success: 'bg-emerald-500', warning: 'bg-amber-500',
                              danger: 'bg-red-500', info: 'bg-sky-500', default: 'bg-slate-400',
                            };
                            const locked = isLockedStatus(status);
                            return (
                              <div key={status} className="flex items-center gap-3 py-1.5">
                                <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 w-28 shrink-0 flex items-center gap-1.5">
                                  {labels[status] || status}
                                  {locked && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                                </span>
                                <div className="flex gap-1.5">
                                  {BADGE_VARIANTS.map((v) => (
                                    <button
                                      key={v}
                                      onClick={() => { if (!locked) setStatusColor(status, v); }}
                                      disabled={locked}
                                      className={`w-6 h-6 rounded-lg ${colorMap[v]} transition-all ${locked
                                          ? 'cursor-not-allowed opacity-25'
                                          : 'opacity-30 hover:opacity-70'
                                        } ${currentVariant === v ? `ring-2 ring-offset-1 ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white ${locked ? '!opacity-100' : 'scale-110'}` : ''
                                        }`}
                                      title={locked ? `${v} (fijo)` : v}
                                    />
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB: Apariencia */}
            {customizeTab === 'appearance' && (
              <div className="space-y-2">
                {/* Layout */}
                <div className="border border-slate-200 dark:border-slate-700/50 rounded-xl overflow-hidden">
                  <button onClick={() => toggleSection('layout')} className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Layout</span>
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${openSections.has('layout') ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </button>
                  {openSections.has('layout') && (
                    <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { key: 'fluid', label: 'Fluido', desc: 'Ancho completo' },
                          { key: 'boxed', label: 'Centrado', desc: 'Maximo 1400px' },
                        ].map(({ key, label, desc }) => (
                          <button key={key} onClick={() => setLayoutMode(key)} className={`relative flex flex-col items-center gap-1.5 p-3 rounded-xl transition-all ${layoutMode === key ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white bg-slate-50 dark:bg-white/5' : 'bg-slate-100/50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10'}`}>
                            <div className="w-full h-6 rounded-md border-2 border-slate-300 dark:border-slate-600 flex items-center justify-center">
                              <div className={`h-1 rounded-full bg-slate-300 dark:bg-slate-600 ${key === 'boxed' ? 'w-3/5' : 'w-full mx-1'}`} />
                            </div>
                            <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300">{label}</span>
                            <span className="text-[8px] text-slate-400 dark:text-slate-500 -mt-1">{desc}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Densidad */}
                <div className="border border-slate-200 dark:border-slate-700/50 rounded-xl overflow-hidden">
                  <button onClick={() => toggleSection('density')} className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Densidad</span>
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${openSections.has('density') ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </button>
                  {openSections.has('density') && (
                    <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-3 gap-2">
                        {[{ key: 'compact', label: 'Compacta' }, { key: 'normal', label: 'Normal' }, { key: 'spacious', label: 'Espaciosa' }].map(({ key, label }) => (
                          <button key={key} onClick={() => setTableDensity(key)} className={`flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-xl text-[10px] font-bold transition-all ${tableDensity === key ? 'bg-slate-900 dark:bg-white text-white dark:text-black' : 'bg-slate-100/50 dark:bg-white/5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'}`}>
                            <div className="flex flex-col gap-0.5">
                              <div className={`w-5 h-0.5 rounded-full ${tableDensity === key ? 'bg-white dark:bg-black' : 'bg-slate-400'}`} />
                              <div className={`w-4 h-0.5 rounded-full ${tableDensity === key ? 'bg-white dark:bg-black' : 'bg-slate-300'}`} />
                              <div className={`w-5 h-0.5 rounded-full ${tableDensity === key ? 'bg-white dark:bg-black' : 'bg-slate-400'}`} />
                            </div>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Tamaño fuente */}
                <div className="border border-slate-200 dark:border-slate-700/50 rounded-xl overflow-hidden">
                  <button onClick={() => toggleSection('fontsize')} className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Tamano de Fuente</span>
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${openSections.has('fontsize') ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </button>
                  {openSections.has('fontsize') && (
                    <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-3 gap-2">
                        {[{ key: 'small', label: 'Pequena', sample: 'Aa', cls: 'text-xs' }, { key: 'normal', label: 'Normal', sample: 'Aa', cls: 'text-sm' }, { key: 'large', label: 'Grande', sample: 'Aa', cls: 'text-lg' }].map(({ key, label, sample, cls }) => (
                          <button key={key} onClick={() => setFontSize(key)} className={`flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-xl transition-all ${fontSize === key ? 'bg-slate-900 dark:bg-white text-white dark:text-black' : 'bg-slate-100/50 dark:bg-white/5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'}`}>
                            <span className={`font-black ${cls} ${fontSize === key ? 'text-white dark:text-black' : 'text-slate-500 dark:text-slate-400'}`}>{sample}</span>
                            <span className="text-[9px] font-bold">{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Tarjetas */}
                <div className="border border-slate-200 dark:border-slate-700/50 rounded-xl overflow-hidden">
                  <button onClick={() => toggleSection('cards')} className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Tarjetas</span>
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${openSections.has('cards') ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </button>
                  {openSections.has('cards') && (
                    <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-3 gap-2">
                        {[{ key: 'bordered', label: 'Borde', cls: 'border border-slate-300 dark:border-slate-600' }, { key: 'flat', label: 'Plano', cls: 'shadow-sm' }, { key: 'glass', label: 'Vidrio', cls: 'bg-white/50 dark:bg-white/5 backdrop-blur' }].map(({ key, label, cls }) => (
                          <button key={key} onClick={() => setCardStyle(key)} className={`flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-xl transition-all ${cardStyle === key ? 'bg-slate-900 dark:bg-white text-white dark:text-black' : 'bg-slate-100/50 dark:bg-white/5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'}`}>
                            <span className={`w-8 h-5 rounded ${cls} ${cardStyle === key ? 'border-white dark:border-black' : ''}`} />
                            <span className="text-[9px] font-bold">{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Redondeo */}
                <div className="border border-slate-200 dark:border-slate-700/50 rounded-xl overflow-hidden">
                  <button onClick={() => toggleSection('radius')} className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Redondeo</span>
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${openSections.has('radius') ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </button>
                  {openSections.has('radius') && (
                    <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-3 gap-2">
                        {[{ key: 'small', label: 'Pequeno', cls: 'rounded-md' }, { key: 'normal', label: 'Normal', cls: 'rounded-xl' }, { key: 'large', label: 'Grande', cls: 'rounded-3xl' }].map(({ key, label, cls }) => (
                          <button key={key} onClick={() => setRadiusSize(key)} className={`flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-xl transition-all ${radiusSize === key ? 'bg-slate-900 dark:bg-white text-white dark:text-black' : 'bg-slate-100/50 dark:bg-white/5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'}`}>
                            <span className={`w-8 h-5 bg-slate-400 ${cls} ${radiusSize === key ? 'bg-white dark:bg-black' : ''}`} />
                            <span className="text-[9px] font-bold">{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Tipografia */}
                <div className="border border-slate-200 dark:border-slate-700/50 rounded-xl overflow-hidden">
                  <button onClick={() => toggleSection('typography')} className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Tipografia</span>
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${openSections.has('typography') ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </button>
                  {openSections.has('typography') && (
                    <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-5 gap-2">
                        {[{ key: 'inter', label: 'Inter' }, { key: 'system', label: 'System' }, { key: 'mono', label: 'Mono' }, { key: 'sans', label: 'Sans' }, { key: 'serif', label: 'Serif' }].map(({ key, label }) => (
                          <button key={key} onClick={() => setFontFamily(key)} className={`relative flex flex-col items-center gap-1.5 p-2 rounded-xl transition-all ${fontFamily === key ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white bg-slate-50 dark:bg-white/5' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                            <span className={`text-lg font-black transition-transform ${fontFamily === key ? 'scale-110' : ''} ${key === 'mono' ? 'font-mono' : key === 'sans' ? 'font-sans' : key === 'serif' ? 'font-serif' : ''} ${fontFamily === key ? 'text-accent-500' : 'text-slate-500 dark:text-slate-400'}`}>Aa</span>
                            <span className="text-[8px] font-semibold text-slate-500 dark:text-slate-400 truncate w-full text-center">{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: Vista Previa */}
            {customizeTab === 'preview' && (
              <div className="space-y-4">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                  <span className="w-4 h-px bg-slate-200 dark:bg-slate-700" />
                  VISTA PREVIA EN VIVO
                </p>

                {/* Card preview */}
                <div className={`p-4 ${cardStyle === 'bordered' ? 'border border-slate-300 dark:border-slate-600' : cardStyle === 'flat' ? 'shadow-sm' : 'bg-white/50 dark:bg-white/5 backdrop-blur'} rounded-xl`}>
                  <div className="flex items-center gap-3 mb-3">
                    <span className="w-10 h-10 rounded-xl bg-accent-500 flex items-center justify-center text-black font-black text-sm">SP</span>
                    <div className="flex-1 min-w-0">
                      <div className={`h-2.5 rounded-full bg-slate-300 dark:bg-slate-600 ${tableDensity === 'compact' ? 'w-1/2' : tableDensity === 'spacious' ? 'w-3/4' : 'w-2/3'}`} />
                      <div className={`h-2 rounded-full bg-slate-200 dark:bg-slate-700 mt-1.5 ${tableDensity === 'compact' ? 'w-1/3' : tableDensity === 'spacious' ? 'w-full' : 'w-1/2'}`} />
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-accent-500">Preview</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 text-[10px] font-bold">Activo</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 text-[10px] font-bold">Pagado</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 text-[10px] font-bold">Pendiente</span>
                    <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-600 text-[10px] font-bold">Error</span>
                  </div>
                </div>

                {/* Table preview */}
                <div className={`overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700/50`}>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 text-[10px] font-bold uppercase tracking-widest">
                      <tr>
                        <th className="px-3 py-2">Cliente</th>
                        <th className="px-3 py-2">Estado</th>
                        <th className="px-3 py-2">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {[
                        { name: 'Tech Solutions', status: 'paid', total: 'S/. 3,025' },
                        { name: 'Digital Agency', status: 'pending', total: 'S/. 2,178' },
                        { name: 'Global Trade', status: 'cancelled', total: 'S/. 6,292' },
                      ].map((row, i) => (
                        <tr key={i} className={`${i % 2 === 0 ? 'bg-accent-50/30' : ''} transition-colors`}>
                          <td className={`px-3 py-2 text-slate-700 dark:text-slate-300`}>{row.name}</td>
                          <td className="px-3 py-2"><StatusBadge status={row.status} size="xs" /></td>
                          <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">{row.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Button preview */}
                <div className="flex gap-2">
                  <button className="px-4 py-2 bg-accent-500 text-black text-[10px] font-black uppercase tracking-widest rounded-xl">Botón</button>
                  <button className="px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-black text-[10px] font-black uppercase tracking-widest rounded-xl">Secundario</button>
                  <button className="px-4 py-2 border-2 border-red-500 text-red-500 text-[10px] font-black uppercase tracking-widest rounded-xl">Peligro</button>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-slate-200 dark:border-slate-700/50 px-4 py-3 bg-slate-50/50 dark:bg-white/[0.02]">
            <button
              onClick={() => setIsCustomizeOpen(false)}
              className="w-full py-2.5 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:opacity-90 transition-all shadow-md"
            >
              Hecho
            </button>
          </div>
        </div>
      </Modal>
    </header>
  );
};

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
