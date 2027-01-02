import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Menu, Search, User, MessageSquare, Loader2,
  Palette, Lock, ChevronRight, ChevronsLeft, ChevronsRight, RotateCcw
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { isConnectedWhatsAppCloudApi, useConnections } from '../../contexts/ConnectionsContext';
import { useCustomization, STATUS_GROUPS, BADGE_VARIANTS, LOCKED_STATUS_VARIANTS, isLockedStatus } from '../../contexts/CustomizationContext';
import { useTheme } from '../../contexts/ThemeContext';
import { THEME_OPTIONS, ThemePreview } from './UserMenu';
import { getRoutePermission, hasRouteAccess } from '../../modules/auth/constants';
import { usePermissions } from '../../hooks/usePermissions';
import type { Permission } from '../../types/permissions';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger } from 'react-icons/fa';
import { SiTiktok } from 'react-icons/si';
import { IoShareSocialSharp } from 'react-icons/io5';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ColorPicker } from '../ui/ColorPicker';
import { StatusBadge } from '../ui/StatusBadge';
import { getBreadcrumbs } from './breadcrumbs';
import { searchContactsGlobal, searchConversationsGlobal } from '../../services/api';
import { queryKeys } from '../../services/queryKeys';
import { useCollectionView } from '../ui/CollectionToolbar';
import { ViewToggle } from '../ui/ViewToggle';
import { DashboardTutorial } from '../../modules/dashboard/components/DashboardTutorial';
import { ConversationsTutorial } from '../../modules/inbox/components/ConversationsTutorial';
import { ModuleTutorial } from './ModuleTutorial';

interface HeaderProps {
  onMenuClick?: () => void;
}

const getSearchResults = (query: string, role: string, can: (p: Permission) => boolean, hasConnectedCloudApi: boolean) => {
  const q = query.trim().toLowerCase();
  const allowedItems = SEARCH_ITEMS.filter((item) => {
    if (item.path === '/whatsapp-templates' && !hasConnectedCloudApi) return false;
    if (!hasRouteAccess(role, item.path)) return false;
    const required = getRoutePermission(item.path);
    return !required || can(required);
  });
  if (!q) return allowedItems;
  return allowedItems.filter((item) =>
    item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q)
  );
};

const SEARCH_ITEMS = [
  { label: 'Mi día', path: '/my-day', keywords: 'mi dia trabajo pendientes hoy' },
  { label: 'Tareas', path: '/tasks', keywords: 'tareas actividades pendientes equipo' },
  { label: 'Recordatorios', path: '/reminders', keywords: 'recordatorios avisos seguimiento' },
  { label: 'SLA', path: '/sla', keywords: 'sla nivel servicio cumplimiento' },
  { label: 'Reglas, simulador e historial', path: '/assignment-rules', keywords: 'asignacion reglas agentes simulador historial enrutamiento' },
  { label: 'Dashboard', path: '/', keywords: 'inicio panel dashboard home resumen' },
  { label: 'Clientes', path: '/clients', keywords: 'clientes contactos directorio crm' },
  { label: 'Conversaciones', path: '/conversations', keywords: 'conversaciones chats mensajes inbox whatsapp telegram instagram facebook tiktok' },
  { label: 'Catálogos', path: '/catalogs', keywords: 'catalogos productos servicios' },
  { label: 'Leads', path: '/leads', keywords: 'leads potenciales prospectos oportunidades ventas clientes potenciales calificacion' },
  { label: 'Analíticas', path: '/analytics', keywords: 'analiticas metricas graficos rendimiento' },
  { label: 'Reportes', path: '/reports', keywords: 'reportes informes datos' },
  { label: 'Automatizaciones', path: '/flow-manager', keywords: 'automatizaciones automatizacion flujos bots chatbot flow' },
  { label: 'Plantillas de mensajes', path: '/message-templates', keywords: 'plantillas mensajes internas texto' },
  { label: 'Templates WhatsApp', path: '/whatsapp-templates', keywords: 'templates whatsapp meta cloud api oficiales' },
  { label: 'Horarios de Atención', path: '/business-hours', keywords: 'horarios atencion disponibilidad' },
  { label: 'Knowledge Bases', path: '/knowledge-bases', keywords: 'knowledge bases conocimiento' },
  { label: 'Atención', path: '/support', keywords: 'soporte atencion central' },
  { label: 'Agentes', path: '/agents', keywords: 'agentes soporte equipo' },
  { label: 'Bases de Conocimiento', path: '/knowledge-bases', keywords: 'knowledge bases conocimiento' },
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
  { label: 'WhatsApp Cloud API', path: '/whatsapp-api', keywords: 'whatsapp api meta número empresa' },
  { label: 'WhatsApp QR', path: '/whatsapp-qr', keywords: 'whatsapp qr escanear' },
  { label: 'Líneas de WhatsApp', path: '/whatsapp', keywords: 'whatsapp lineas numeros conectadas' },
  { label: 'Telegram', path: '/telegram-config', keywords: 'telegram bot' },
  { label: 'Instagram', path: '/instagram-config', keywords: 'instagram' },
  { label: 'Messenger', path: '/facebook-config', keywords: 'facebook messenger' },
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
  { label: 'Proveedores de IA', path: '/ai/providers', keywords: 'ai proveedores llm inteligencia' },
];

export const Header = ({ onMenuClick }: HeaderProps) => {
  const { user, organizationId } = useAuth();
  const { can } = usePermissions();
  const role = user?.role || 'empresa';
  const canManageWorkspace = can('integrations.read') && hasRouteAccess(role, '/connections');
  const { connections } = useConnections();
  const hasConnectedCloudApi = connections.some(isConnectedWhatsAppCloudApi);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSocialOpen, setIsSocialOpen] = useState(false);
  const [socialsCollapsed, setSocialsCollapsed] = useState(() => localStorage.getItem('header-socials-collapsed') === 'true');
  const toggleSocials = () => {
    setSocialsCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('header-socials-collapsed', String(next));
      return next;
    });
  };
  const [customizeTab, setCustomizeTab] = useState('accent');
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(['Pagos', 'theme', 'layout']));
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
    isCustomizeOpen, setIsCustomizeOpen,
    resetCustomization,
  } = useCustomization();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const breadcrumbs = getBreadcrumbs(location.pathname, location.search);
  const current = breadcrumbs[breadcrumbs.length - 1];
  const parent = breadcrumbs[breadcrumbs.length - 2];
  const compactTitle = current && ['/whatsapp', '/whatsapp-api', '/whatsapp-qr', '/instagram-config', '/facebook-config', '/telegram-config', '/tiktok-config'].includes(current.path)
    ? current.label : '';

  // Toggle tabla/cuadrícula en el top header para módulos con vista dual.
  // Comparte estado con la página vía useCollectionView (misma key + evento).
  const viewModule = location.pathname.startsWith('/clients') ? 'clients'
    : location.pathname.startsWith('/cotizaciones') ? 'quotes'
    : null;
  const collectionView = useCollectionView(viewModule ?? '__none__');

  // Búsqueda global de entidades (contactos y conversaciones), con debounce.
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // V5 — las búsquedas de entidades respetan permisos y aíslan la caché por
  // organización (las claves ya no comparten datos entre tenants).
  const canSearchContacts = can('contacts.read') || can('conversations.read');
  const canSearchConversations = can('conversations.read');
  const entitySearchEnabled = isSearchOpen && debouncedQuery.length >= 2;
  const { data: contactResults = [], isFetching: searchingContacts } = useQuery({
    queryKey: queryKeys.conversations.searchContacts(organizationId, debouncedQuery),
    queryFn: () => searchContactsGlobal(debouncedQuery),
    enabled: entitySearchEnabled && canSearchContacts,
    staleTime: 30_000,
  });
  const { data: conversationResults = [], isFetching: searchingConversations } = useQuery({
    queryKey: queryKeys.conversations.searchGlobal(organizationId, debouncedQuery),
    queryFn: () => searchConversationsGlobal(debouncedQuery),
    enabled: entitySearchEnabled && canSearchConversations,
    staleTime: 30_000,
  });
  const isSearchingEntities = entitySearchEnabled && (searchingContacts || searchingConversations);
  const hasEntityResults = contactResults.length > 0 || conversationResults.length > 0;
  const moduleResults = getSearchResults(searchQuery, role, can, hasConnectedCloudApi);

  const closeSearch = () => { setIsSearchOpen(false); setSearchQuery(''); };

  const searchResultsContent = (
    <div className="max-h-80 overflow-y-auto py-1.5">
      {entitySearchEnabled && (
        <>
          {isSearchingEntities && !hasEntityResults && (
            <div className="px-4 py-3 flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Buscando...
            </div>
          )}
          {contactResults.length > 0 && (
            <div>
              <p className="px-4 pt-2 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">Contactos</p>
              {contactResults.map((c: any) => (
                <button
                  key={c.id}
                  onClick={() => { navigate(`/clients?search=${encodeURIComponent(c.profile_name || c.phone_number || '')}`); closeSearch(); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left"
                >
                  <User className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                  <span className="truncate">{c.profile_name || 'Sin nombre'}</span>
                  <span className="ml-auto text-[10px] text-slate-400 truncate">{c.phone_number}</span>
                </button>
              ))}
            </div>
          )}
          {conversationResults.length > 0 && (
            <div>
              <p className="px-4 pt-2 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">Conversaciones</p>
              {conversationResults.map((c: any) => {
                const convId = c.id || c._id;
                const name = c.contactId?.name || c.contactId?.profile_name || c.contact?.name || 'Conversación';
                return (
                  <button
                    key={convId}
                    onClick={() => { navigate(`/conversations?conversationId=${convId}`); closeSearch(); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">{name}</span>
                    <span className="ml-auto text-[10px] text-slate-400 uppercase">{c.channel || c.platform_type || ''}</span>
                  </button>
                );
              })}
            </div>
          )}
          {hasEntityResults && moduleResults.length > 0 && (
            <div className="border-t border-[#E5E7EB] dark:border-[#3a3a3a] mt-1" />
          )}
        </>
      )}
      {!entitySearchEnabled && moduleResults.length === 0 && (
        <div className="px-4 py-4 text-center text-xs text-slate-400">Escribe para buscar módulos, contactos y conversaciones</div>
      )}
      {entitySearchEnabled && !hasEntityResults && !isSearchingEntities && moduleResults.length === 0 && (
        <div className="px-4 py-4 text-center text-xs text-slate-400">Sin resultados</div>
      )}
      {moduleResults.slice(0, 8).map((item) => (
        <button
          key={item.path}
          onClick={() => { navigate(item.path); closeSearch(); }}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left"
        >
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          {item.label}
          <span className="ml-auto text-[10px] text-slate-400">{item.path}</span>
        </button>
      ))}
    </div>
  );

  const platformIcons: Record<string, any> = {
    whatsapp: FaWhatsapp,
    telegram: FaTelegram,
    instagram: FaInstagram,
    facebook_messenger: FaFacebookMessenger,
    tiktok: SiTiktok,
  };

  const platformRoutes: Record<string, string> = {
    whatsapp: '/whatsapp',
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
      <div className="relative flex items-center justify-between h-14 px-2 md:px-4">

        {/* Left: mobile menu + search */}
        <div className="flex min-w-0 items-center gap-1 md:gap-3 md:max-w-[calc(100%_-_23rem)]">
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
              onClick={() => { setIsSearchOpen(!isSearchOpen); setIsSocialOpen(false); }}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-500"
              title="Buscar"
            >
              <Search className="w-4 h-4" />
            </button>
            {isSearchOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsSearchOpen(false)} />
                <div className="fixed left-1/2 top-16 -translate-x-1/2 w-[calc(100%_-_2rem)] max-w-md bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <input
                    type="text"
                    placeholder="Buscar módulos..."
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const results = getSearchResults(searchQuery, role, can, hasConnectedCloudApi);
                        if (results.length > 0) {
                          navigate(results[0].path);
                          setIsSearchOpen(false);
                          setSearchQuery('');
                        }
                      }
                    }}
                    className="w-full px-4 py-3 bg-transparent text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 outline-none border-b border-[#E5E7EB] dark:border-[#3a3a3a]"
                  />
                  {searchResultsContent}
                </div>
              </>
            )}
          </div>

          {compactTitle && parent && (
            <Link to={parent.path} aria-label={`Volver a ${parent.label} desde ${compactTitle}`}
              className="flex min-w-0 items-center gap-1 py-2 text-sm font-semibold dark:text-white md:hidden">
              <ChevronRight aria-hidden className="h-4 w-4 shrink-0 rotate-180" />
              <span className="truncate">{compactTitle}</span>
            </Link>
          )}
          {breadcrumbs.length > 0 && (
            <nav
              aria-label="Breadcrumb"
              className="hidden md:flex items-center gap-1.5 text-base min-w-0"
            >
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <span key={crumb.path + crumb.label} className="flex items-center gap-1 min-w-0">
                    {index > 0 && <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />}
                    {isLast ? (
                      <span aria-current="page" className="font-bold text-slate-800 dark:text-slate-100 truncate">{crumb.label}</span>
                    ) : (
                      <Link
                        to={crumb.path}
                        className="font-medium text-slate-600 dark:text-slate-300 hover:underline truncate"
                      >
                        {crumb.label}
                      </Link>
                    )}
                  </span>
                );
              })}
            </nav>
          )}
          {viewModule && (
            <div className="hidden md:flex items-center ml-2 shrink-0">
              <ViewToggle value={collectionView.value} onChange={collectionView.onChange} />
            </div>
          )}
        </div>

        {/* Center: desktop search (pegado a las redes) */}
        <div className="hidden md:flex flex-1 justify-end px-4 min-w-0">
          <div className="relative">
            <button
              onClick={() => { setIsSearchOpen(!isSearchOpen); setIsSocialOpen(false); }}
              className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-lg text-sm font-medium text-slate-400 hover:text-slate-600 dark:hover:text-accent-300 hover:border-slate-300 dark:hover:border-slate-700 transition-all w-32 xl:w-64"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="text-xs">Buscar...</span>
              <span className="ml-auto text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 px-1.5 py-0.5 rounded-md">⌘K</span>
            </button>

            {isSearchOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsSearchOpen(false)} />
                <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-80 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <input
                    type="text"
                    placeholder="Buscar módulos..."
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const results = getSearchResults(searchQuery, role, can, hasConnectedCloudApi);
                        if (results.length > 0) {
                          navigate(results[0].path);
                          setIsSearchOpen(false);
                          setSearchQuery('');
                        }
                      }
                    }}
                    className="w-full px-4 py-3 bg-transparent text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 outline-none border-b border-[#E5E7EB] dark:border-[#3a3a3a]"
                  />
                  {searchResultsContent}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right: channels */}
        <div className="flex items-center gap-1.5">

          {location.pathname === '/' && <DashboardTutorial userId={user?.id} />}
          {location.pathname.startsWith('/conversations') && <ConversationsTutorial userId={user?.id} />}
          {location.pathname !== '/' && !location.pathname.startsWith('/conversations') && <ModuleTutorial pathname={location.pathname} />}

          {/* Desktop social channels: fila horizontal colapsable */}
          {canManageWorkspace && !socialsCollapsed && (
            <div className="hidden md:flex items-center gap-0.5 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-lg px-1.5 py-1">
              {Object.keys(platformIcons).map((platform) => {
                const Icon = platformIcons[platform];
                const conn = connections.find((c) => c.platform_type === platform);
                const isConnected = conn?.status === 'connected';
                const route = platformRoutes[platform];
                const color = platformColors[platform];
                const label = platform === 'facebook_messenger' ? 'Messenger' : platform.charAt(0).toUpperCase() + platform.slice(1);
                return (
                  <button
                    key={platform}
                    onClick={() => navigate(route)}
                    title={`${label} — ${isConnected ? 'Conectado' : 'Desconectado'}`}
                    aria-label={label}
                    className="relative p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                  >
                    <Icon className={`w-4 h-4 transition-colors ${isConnected ? color : 'text-slate-300 dark:text-slate-600'}`} />
                    <span className={`absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                  </button>
                );
              })}
              <button
                onClick={toggleSocials}
                title="Colapsar redes"
                aria-label="Colapsar redes"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {canManageWorkspace && socialsCollapsed && (
            <button
              onClick={toggleSocials}
              title="Mostrar redes sociales"
              aria-label="Mostrar redes sociales"
              className="hidden md:flex items-center gap-1 px-2.5 py-1.5 bg-white dark:bg-[#1a1a1a] border border-[#E5E7EB] dark:border-[#3a3a3a] rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-accent-300 hover:border-slate-300 dark:hover:border-slate-700 transition-all"
            >
              <IoShareSocialSharp className="w-4 h-4" />
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Mobile social dropdown */}
          {canManageWorkspace && (
          <div className="md:hidden relative">
            <button
              onClick={() => { setIsSocialOpen(!isSocialOpen); setIsSearchOpen(false); }}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-500"
              title="Redes"
            >
              <IoShareSocialSharp className="w-4 h-4" />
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


        </div>
      </div>

      <div className="border-b border-slate-200/60 dark:border-white/5" />

      {/* Customization Modal */}
      <Modal
        open={isCustomizeOpen}
        onClose={() => setIsCustomizeOpen(false)}
        title="Personalizar"
        subtitle="Adapta la interfaz a tu estilo"
        icon={
          <div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center">
            <Palette className="w-5 h-5 text-accent-600" />
          </div>
        }
        size="xl"
      >
        <div className="flex flex-col h-[min(600px,calc(100dvh_-_13rem))]">
          {/* Tab bar */}
          <div className="flex justify-center gap-1 px-4 py-3 border-b border-slate-200 dark:border-slate-700/50 bg-slate-50/50 dark:bg-white/[0.02]">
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
          <div key={customizeTab} className="flex-1 overflow-y-auto px-4 py-4 custom-scrollbar animate-in fade-in slide-in-from-bottom-1 duration-200">
            {/* TAB: Color Acento */}
            {customizeTab === 'accent' && (
              <div className="space-y-5">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                  <span className="w-4 h-px bg-slate-200 dark:bg-slate-700" />
                  COLOR DE ACENTO
                </p>
                <div className="grid grid-cols-6 gap-2.5">
                  {[
                    { key: 'violet', hex: '#8b5cf6' },
                    { key: 'blue', hex: '#3b82f6' },
                    { key: 'indigo', hex: '#6366f1' },
                    { key: 'cyan', hex: '#06b6d4' },
                    { key: 'teal', hex: '#14b8a6' },
                    { key: 'emerald', hex: '#10b981' },
                    { key: 'lime', hex: '#84cc16' },
                    { key: 'amber', hex: '#f59e0b' },
                    { key: 'orange', hex: '#f97316' },
                    { key: 'rose', hex: '#f43f5e' },
                    { key: 'pink', hex: '#ec4899' },
                    { key: 'red', hex: '#ef4444' },
                  ].map(({ key, hex }) => (
                    <button
                      key={key}
                      type="button"
                      aria-label={`Color ${key}`}
                      title={key}
                      onClick={() => setAccentColor(key)}
                      className={`aspect-square rounded-2xl transition-all ${accentColor === key
                          ? 'ring-[3px] ring-offset-[3px] ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white scale-[1.03] shadow-lg'
                          : 'hover:scale-[1.03] hover:shadow-md'
                        }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>

                {/* Otro color */}
                <div className={`rounded-2xl transition-all ${accentColor === 'custom'
                    ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white bg-slate-50 dark:bg-white/5'
                    : 'border border-dashed border-slate-300 dark:border-slate-600'
                  }`}>
                  <button
                    type="button"
                    onClick={() => setShowColorPicker((v) => !v)}
                    className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                  >
                    <span
                      className="w-8 h-8 rounded-xl shrink-0 shadow-sm"
                      style={{ background: 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #06b6d4, #8b5cf6, #ec4899, #ef4444)' }}
                    />
                    <span className="flex-1 text-left text-[11px] font-bold text-slate-600 dark:text-slate-300">Otro color</span>
                    {accentColor === 'custom' && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-lg border border-slate-300 dark:border-slate-600" style={{ backgroundColor: customAccentHex }} />
                        <span className="text-[10px] font-bold tracking-wide text-slate-500 dark:text-slate-400">{customAccentHex}</span>
                      </span>
                    )}
                    <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${showColorPicker ? 'rotate-90' : ''}`} />
                  </button>
                  {showColorPicker && (
                    <div className="px-4 pb-4 pt-1 animate-in fade-in slide-in-from-top-1 duration-150">
                      <ColorPicker
                        value={customAccentHex}
                        onChange={(hex) => {
                          if (/^#[0-9a-f]{6}$/.test(hex)) {
                            setCustomAccentHex(hex);
                            setAccentColor('custom');
                          } else {
                            setCustomAccentHex(hex);
                          }
                        }}
                      />
                    </div>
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
                {/* Tema */}
                <div className="border border-slate-200 dark:border-slate-700/50 rounded-xl overflow-hidden">
                  <button onClick={() => toggleSection('theme')} className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Tema</span>
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${openSections.has('theme') ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </button>
                  {openSections.has('theme') && (
                    <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-2 gap-2">
                        {THEME_OPTIONS.map(({ value, label }) => (
                          <button
                            key={value}
                            onClick={() => setTheme(value)}
                            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl transition-all ${theme === value
                                ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white bg-slate-50 dark:bg-white/5'
                                : 'bg-slate-100/50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10'
                              }`}
                          >
                            <ThemePreview value={value} />
                            <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300">{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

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
                      <div className="grid grid-cols-3 gap-2">
                        {[{ key: 'outfit', label: 'Outfit' }, { key: 'inter', label: 'Inter' }, { key: 'system', label: 'Sistema' }, { key: 'mono', label: 'Mono' }, { key: 'sans', label: 'Arial' }, { key: 'serif', label: 'Serif' }].map(({ key, label }) => (
                          <button key={key} aria-pressed={fontFamily === key} onClick={() => setFontFamily(key)} className={`relative flex flex-col items-center gap-1.5 p-2 rounded-xl transition-all ${fontFamily === key ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#242424] ring-slate-900 dark:ring-white bg-slate-50 dark:bg-white/5' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                            <span className={`text-lg font-black transition-transform ${fontFamily === key ? 'scale-110' : ''} ${key === 'mono' ? 'font-mono' : key === 'sans' ? 'font-sans' : key === 'serif' ? 'font-serif' : ''} ${fontFamily === key ? 'text-accent-500' : 'text-slate-500 dark:text-slate-400'}`}>Aa</span>
                            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate w-full text-center">{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Restablecer */}
                <button
                  onClick={() => setShowResetConfirm(true)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-red-500 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-500/50 hover:bg-red-500/5 transition-all"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restablecer toda la personalización
                </button>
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
          <div className="border-t border-slate-200 dark:border-slate-700/50 px-4 pt-3 pb-2 bg-slate-50/50 dark:bg-white/[0.02] flex gap-2">
            <button
              onClick={() => setIsCustomizeOpen(false)}
              className="flex-1 py-2.5 border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 transition-all"
            >
              Cancelar
            </button>
            <button
              onClick={() => setIsCustomizeOpen(false)}
              className="flex-1 py-2.5 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:opacity-90 transition-all shadow-md"
            >
              Hecho
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={() => {
          resetCustomization();
          setTheme('light');
          setShowResetConfirm(false);
        }}
        title="Restablecer personalización"
        message="Se revertirán todos los cambios: color de acento, colores de estado, densidad, tarjetas, fuente, tipografía, redondeo, tema y layout. Esta acción no se puede deshacer."
        confirmText="Restablecer"
        cancelText="Cancelar"
        variant="warning"
      />
    </header>
  );
};


