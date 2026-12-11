import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getPortalContainer } from '../../utils/themePortal';
import { useAuth } from '../../contexts/AuthContext';
import { UserMenu } from './UserMenu';
import { useNotifications as useNotificationContext } from '../../contexts/NotificationContext';
import {
  LayoutDashboard, Users, MessageSquare, BarChart3,
  TrendingUp, Store,
  ChevronLeft, ChevronRight, ChevronDown,
  ShoppingBag, Tag, MessageSquareText, Sparkles,
  Bot, Bell, Webhook,
  Activity, Globe, DollarSign,
  Mail, Calendar as CalendarIcon, Plus, Minus,
  FileText, Megaphone, Cloud, Settings, HelpCircle,
  PanelLeftClose, PanelLeftOpen, Kanban, Goal
} from 'lucide-react';
import { SiDialogflow } from 'react-icons/si';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger, FaTiktok } from 'react-icons/fa';
import { IoShareSocialSharp } from 'react-icons/io5';
import { usePermissions } from '../../hooks/usePermissions';
import type { Permission } from '../../types/permissions';

interface SubMenuItem {
  label: string;
  path: string;
  icon?: any;
  permission?: Permission;
  subItems?: SubMenuItem[];
}

interface MenuItem {
  icon: any;
  label: string;
  path: string;
  permission?: Permission;
  subItems?: SubMenuItem[];
}

interface SidebarGroup {
  id: string;
  name: string;
  icon: any;
  roles?: string[];
  items: MenuItem[];
}

const sidebarGroups: SidebarGroup[] = [
  {
    id: 'principal',
    name: 'Principal',
    icon: LayoutDashboard,
    items: [
      { icon: LayoutDashboard, label: 'Dashboard', path: '/', permission: 'dashboard.read' },
      { icon: MessageSquare, label: 'Conversaciones', path: '/conversations', permission: 'conversations.read' },
      { icon: Mail, label: 'Correo', path: '/email' },
      { icon: CalendarIcon, label: 'Calendario', path: '/calendar' },
      { icon: BarChart3, label: 'Analíticas', path: '/analytics', permission: 'reports.read' },
    ]
  },
  {
    id: 'pipelines',
    name: 'Pipelines',
    icon: Kanban,
    items: [
      { icon: Goal, label: 'Embudo de ventas', path: '/pipeline', permission: 'pipelines.read' },
      { icon: TrendingUp, label: 'Todos los leads', path: '/leads', permission: 'leads.read' },
    ]
  },
  {
    id: 'crm',
    name: 'Clientes & Atención',
    icon: Users,
    items: [
      { icon: Users, label: 'Clientes', path: '/clients', permission: 'contacts.read' },
      { icon: Sparkles, label: 'Clientes potenciales', path: '/clients/potentials', permission: 'leads.read' },
      { icon: Bell, label: 'Recordatorios', path: '/reminders' },
    ]
  },
  {
    id: 'sales',
    name: 'Ventas & Comercial',
    icon: ShoppingBag,
    items: [
      { icon: Store, label: 'Catálogos', path: '/catalogs', permission: 'crm.read' },
      { icon: ShoppingBag, label: 'Pedidos', path: '/orders', permission: 'crm.read' },
      { icon: FileText, label: 'Cotizaciones', path: '/cotizaciones', permission: 'crm.read' },
      { icon: Tag, label: 'Promociones', path: '/promotions', permission: 'crm.read' },
      { icon: Megaphone, label: 'Campañas', path: '/campaigns', permission: 'crm.read' },
    ]
  },
  {
    id: 'automation',
    name: 'IA & Automatización',
    icon: Bot,
    items: [
      { icon: SiDialogflow, label: 'Constructor de Bots', path: '/flow-manager', permission: 'automations.read' },
      { icon: MessageSquareText, label: 'Plantillas de Mensajes', path: '/message-templates', permission: 'automations.read' },
      { icon: Cloud, label: 'Templates WhatsApp', path: '/whatsapp-templates', permission: 'integrations.read' },
    ]
  },
  {
    id: 'channels',
    name: 'Canales & Integraciones',
    icon: IoShareSocialSharp,
    items: [
      {
        icon: IoShareSocialSharp,
        label: 'Conexiones',
        path: '/connections',
        permission: 'integrations.read',
        subItems: [
          {
            label: 'WhatsApp',
            path: '/whatsapp',
            icon: FaWhatsapp,
            subItems: [
              { label: 'Conectar por QR', path: '/whatsapp-qr' },
              { label: 'API de WhatsApp', path: '/whatsapp-api' },
            ],
          },
          { label: 'Instagram', path: '/instagram-config', icon: FaInstagram },
          { label: 'TikTok', path: '/tiktok-config', icon: FaTiktok },
          { label: 'Telegram', path: '/telegram-config', icon: FaTelegram },
          { label: 'Messenger', path: '/facebook-config', icon: FaFacebookMessenger },
        ],
      },
      { icon: Webhook, label: 'Webhooks / API', path: '/webhooks', permission: 'integrations.read' },
    ]
  },
  {
    id: 'superadmin',
    name: 'Super Admin',
    icon: Globe,
    roles: ['super_admin'],
    items: [
      { icon: Globe, label: 'Todas las Empresas', path: '/superadmin/companies', permission: 'platform.manage' },
      { icon: DollarSign, label: 'Métricas del Negocio', path: '/superadmin/business-metrics', permission: 'platform.manage' },
      { icon: Activity, label: 'Logs del Sistema', path: '/superadmin/system-logs', permission: 'platform.manage' },
    ]
  }
];

interface SidebarProps {
  onCollapsedChange?: (collapsed: boolean) => void;
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
}

export const Sidebar = ({ onCollapsedChange, isMobileOpen, onMobileClose }: SidebarProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { can } = usePermissions();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === 'true');
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set(['/connections', '/whatsapp-qr']));

  // Estado para los grupos abiertos (acordeón)
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set(['principal', 'pipelines', 'crm', 'sales', 'automation', 'channels', 'superadmin']));

  // Filtrar grupos e ítems visibles según el rol del usuario
  const getVisibleGroups = (): SidebarGroup[] => {
    const role = user?.role || 'empresa';
    return sidebarGroups
      .filter(group => !group.roles || group.roles.includes(role))
      .map(group => {
        const filteredItems = group.items.filter(item => {
          // Permisos del catálogo del backend (access.permissions).
          // La autorización real sigue en el servidor; esto solo oculta UI.
          if (item.permission && !can(item.permission)) return false;
          if (role === 'agent') {
            return ['/conversations', '/clients'].includes(item.path);
          }
          if (role === 'staff') {
            return ['/', '/conversations', '/email', '/calendar', '/clients', '/clients/potentials', '/leads', '/agents', '/notifications'].includes(item.path);
          }
          if (role !== 'admin' && role !== 'super_admin') {
            if (item.path === '/admin/organizations') return false;
          }
          return true;
        });
        return { ...group, items: filteredItems };
      })
      .filter(group => group.items.length > 0);
  };

  const visibleGroups = getVisibleGroups();
  const [collapsedMenu, setCollapsedMenu] = useState<{
    groupId: string;
    top: number;
    left: number;
  } | null>(null);
  const collapsedGroupButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const collapsedFlyoutRef = useRef<HTMLDivElement>(null);
  const activeCollapsedGroupId = collapsedMenu?.groupId ?? null;
  const activeCollapsedGroup = visibleGroups.find(group => group.id === activeCollapsedGroupId);

  useEffect(() => {
    setCollapsedMenu(null);
  }, [location.pathname]);

  useEffect(() => {
    if (!collapsed || isMobileOpen) setCollapsedMenu(null);
  }, [collapsed, isMobileOpen]);

  useLayoutEffect(() => {
    if (!collapsedMenu || !collapsedFlyoutRef.current) return;

    const panelHeight = collapsedFlyoutRef.current.offsetHeight;
    const maxTop = Math.max(12, window.innerHeight - panelHeight - 12);
    setCollapsedMenu(current => {
      if (!current || current.top <= maxTop) return current;
      return { ...current, top: maxTop };
    });
  }, [collapsedMenu]);

  useEffect(() => {
    if (!activeCollapsedGroupId) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      const button = collapsedGroupButtons.current[activeCollapsedGroupId];
      if (button?.contains(target) || collapsedFlyoutRef.current?.contains(target)) return;
      setCollapsedMenu(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setCollapsedMenu(null);
      collapsedGroupButtons.current[activeCollapsedGroupId]?.focus();
    };

    const handleResize = () => setCollapsedMenu(null);
    const handleScroll = (event: Event) => {
      if (collapsedFlyoutRef.current?.contains(event.target as Node)) return;
      setCollapsedMenu(null);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [activeCollapsedGroupId]);

  const toggleCollapsedGroup = (groupId: string) => {
    if (activeCollapsedGroupId === groupId) {
      setCollapsedMenu(null);
      return;
    }

    const button = collapsedGroupButtons.current[groupId];
    if (!button) return;

    const rect = button.getBoundingClientRect();
    setCollapsedMenu({
      groupId,
      top: Math.max(12, rect.top - 6),
      left: Math.min(Math.max(80, rect.right + 12), window.innerWidth - 268),
    });
  };

  // Auto-expander el grupo correspondiente a la ruta actual
  useEffect(() => {
    const currentPath = location.pathname;
    visibleGroups.forEach(group => {
      const containsActivePath = group.items.some(item => {
        if (item.path === currentPath) return true;
        if (item.subItems) {
          return item.subItems.some(sub => sub.path === currentPath || sub.subItems?.some(n => n.path === currentPath));
        }
        return false;
      });
      if (containsActivePath) {
        setOpenGroups(prev => new Set([...prev, group.id]));
      }
    });
  }, [location.pathname]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsedMenu(null);
    setCollapsed(next);
    localStorage.setItem('sidebar-collapsed', String(next));
    onCollapsedChange?.(next);
  };

  const toggleGroup = (groupId: string) => {
    setOpenGroups(prev => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  const toggleExpanded = (path: string) => {
    setExpandedItems(prev => {
      const next = new Set(prev);
      if (prev.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const isPathOrChildActive = (item: MenuItem): boolean => {
    if (location.pathname === item.path) return true;
    if (item.subItems) {
      return item.subItems.some(sub => {
        if (location.pathname === sub.path) return true;
        if (sub.subItems) return sub.subItems.some(n => location.pathname === n.path);
        return false;
      });
    }
    return false;
  };

  let unreadNotificationsCount = 0;
  try {
    const notifContext = useNotificationContext();
    unreadNotificationsCount = notifContext?.unreadCount || 0;
  } catch {
    // Fallback silencioso si se monta fuera del provider
  }

  const getFooterActions = () => {
    const role = user?.role || 'empresa';
    const allActions = [
      {
        label: 'Ajustes',
        path: '/settings',
        icon: Settings,
        roles: ['super_admin', 'admin', 'empresa', 'staff', 'agent'],
      },
      {
        label: 'Ayuda',
        path: '/support',
        icon: HelpCircle,
        roles: ['super_admin', 'admin', 'empresa', 'staff'],
      },
      {
        label: 'Centro de Notificaciones',
        path: '/notifications',
        icon: Bell,
        badge: unreadNotificationsCount,
        roles: ['super_admin', 'admin', 'empresa', 'staff'],
      },
    ];
    return allActions.filter(a => !a.roles || a.roles.includes(role));
  };

  const footerActions = getFooterActions();

  const sidebarContent = (mobile: boolean) => {
    const sideCollapsed = collapsed && !mobile;

    return (
      <>
        {/* ===== BRANDING / TITLE & COLLAPSE ===== */}
        <div
          className={`
          flex items-center px-3.5
          bg-gradient-to-b from-slate-50/80 to-transparent dark:from-white/[0.02] to-transparent
          ${sideCollapsed ? 'justify-center h-auto py-3' : 'h-[72px]'}
        `}
        >
          {sideCollapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              title="Expandir sidebar"
              aria-label="Expandir sidebar"
              className="group relative flex h-10 w-10 items-center justify-center rounded-xl transition-transform hover:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1a1a1a]"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 dark:bg-white/10 p-1.5 shadow-md shadow-slate-900/10 dark:shadow-white/5 overflow-hidden">
                <img
                  src="/brand/sparktree-collapsed.png"
                  alt="SparkTree"
                  className="h-full w-full object-contain"
                />
              </div>
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/55 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
              </span>
            </button>
          ) : (
            <div className="flex items-center justify-between w-full gap-2">
              <div className="flex h-14 min-w-0 flex-1 items-center">
                <img
                  src="/Logotipo_SparkTree_Systems.svg"
                  alt="SparkTree Systems"
                  className="h-full w-full object-contain dark:invert"
                />
              </div>
              {!mobile && (
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  title="Colapsar sidebar"
                  aria-label="Colapsar sidebar"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-accent-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              )}
              {mobile && onMobileClose && (
                <button type="button" onClick={onMobileClose} aria-label="Cerrar menú" className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-slate-400">
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Separate divider */}
        <div className="mx-3 h-px bg-gradient-to-r from-slate-200/0 via-slate-200 dark:via-slate-700/50 to-slate-200/0" />

        {/* ===== NAVIGATION (GRUPOS UNIFICADOS) ===== */}
        <nav className="flex-1 px-2 py-3 overflow-y-auto overflow-x-hidden custom-scrollbar space-y-3">
          {visibleGroups.map((group) => {
            const GroupIcon = group.icon;
            const isGroupOpen = openGroups.has(group.id);
            const isGroupActive = group.items.some(item => isPathOrChildActive(item));
            const sideCollapsed = collapsed && !mobile;

            return (
              <div key={group.id} className="space-y-1 pt-1">
                {/* Encabezado del Grupo */}
                {!sideCollapsed ? (
                  <div>
                    <div className="mx-2 mb-1.5 h-px bg-gradient-to-r from-transparent via-slate-200 dark:via-slate-800/80 to-transparent" />
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className={`w-full group/btn flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 ${isGroupActive
                        ? 'bg-accent-500/10 text-slate-900 dark:text-white border border-accent-500/20'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-white/5'
                        }`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <div className={`w-5 h-5 rounded-md flex items-center justify-center transition-colors shrink-0 ${isGroupActive
                          ? 'bg-accent-500 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 group-hover/btn:text-slate-600 dark:group-hover/btn:text-slate-200'
                          }`}>
                          <GroupIcon className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider truncate">{group.name}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-md bg-slate-100/80 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500">
                          {group.items.length}
                        </span>
                        <div className={`w-4 h-4 rounded-md flex items-center justify-center transition-all ${isGroupOpen
                          ? 'bg-accent-500/20 text-accent-500 font-bold'
                          : 'text-slate-400 group-hover/btn:text-slate-600 dark:group-hover/btn:text-slate-200'
                          }`}>
                          {isGroupOpen ? <Minus className="w-3 h-3 stroke-[2.5]" /> : <Plus className="w-3 h-3 stroke-[2.5]" />}
                        </div>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="flex justify-center py-1">
                    <button
                      ref={node => { collapsedGroupButtons.current[group.id] = node; }}
                      type="button"
                      onClick={() => toggleCollapsedGroup(group.id)}
                      aria-label={group.name}
                      aria-expanded={activeCollapsedGroupId === group.id}
                      aria-controls={activeCollapsedGroupId === group.id ? `sidebar-group-${group.id}` : undefined}
                      title={group.name}
                      className={`group/header relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1a1a1a] ${activeCollapsedGroupId === group.id
                        ? 'bg-accent-500 text-white shadow-md shadow-accent-500/20'
                        : isGroupActive
                          ? 'bg-accent-500/15 text-accent-500 dark:text-accent-300 hover:bg-accent-500/25'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white'
                        }`}
                    >
                      <GroupIcon className="h-5 w-5" strokeWidth={isGroupActive ? 2.5 : 2} />
                      {isGroupActive && activeCollapsedGroupId !== group.id && (
                        <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent-500 ring-2 ring-white dark:ring-[#1a1a1a]" />
                      )}
                    </button>
                  </div>
                )}

                {/* Ítems del Grupo */}
                {!sideCollapsed && isGroupOpen && (
                  <div className={`${sideCollapsed ? 'space-y-1' : 'pl-1 space-y-0.5 border-l-2 border-slate-100 dark:border-slate-800 ml-2 mt-0.5'}`}>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = location.pathname === item.path;
                      const hasSubItems = !!item.subItems?.length;
                      const isExpanded = expandedItems.has(item.path);

                      return (
                        <div key={item.path}>
                          <Link
                            to={item.path}
                            title={sideCollapsed ? item.label : undefined}
                            onClick={e => {
                              if (hasSubItems && !sideCollapsed) {
                                e.preventDefault();
                                toggleExpanded(item.path);
                                navigate(item.path);
                                if (mobile && onMobileClose) onMobileClose();
                                return;
                              }
                              if (mobile && onMobileClose) onMobileClose();
                            }}
                            className={`
                            group relative flex items-center gap-2.5 rounded-lg transition-all duration-200
                            ${sideCollapsed ? 'justify-center py-2' : 'px-2 py-1.5'}
                            ${isActive
                                ? 'bg-slate-100 dark:bg-accent-500/10 text-slate-900 dark:text-accent-300 font-semibold shadow-sm'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5 hover:text-slate-700 dark:hover:text-accent-300 font-medium'
                              }
                          `}
                          >
                            {isActive && !sideCollapsed && (
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 bg-slate-900 dark:bg-accent-400 rounded-r-full" />
                            )}

                            <Icon
                              className={`shrink-0 transition-all duration-200 ${sideCollapsed ? 'w-4 h-4' : 'w-3.5 h-3.5'} ${isActive ? 'opacity-100 dark:text-accent-300' : 'opacity-60 group-hover:opacity-100'}`}
                              strokeWidth={isActive ? 2.5 : 2}
                            />

                            {!sideCollapsed && (
                              <>
                                <span className="text-[11.5px] truncate flex-1 leading-none">{item.label}</span>
                                {hasSubItems && (
                                  <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                                )}
                              </>
                            )}

                            {sideCollapsed && (
                              <div className="pointer-events-none absolute left-full ml-3 px-2.5 py-1.5 bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-semibold rounded-lg shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-50">
                                {item.label}
                                <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-slate-900 dark:border-r-white" />
                              </div>
                            )}
                          </Link>

                          {!sideCollapsed && hasSubItems && isExpanded && (
                            <div className="mt-0.5 ml-4 pl-2.5 border-l border-slate-200 dark:border-white/10 space-y-0.5">
                              {item.subItems?.map((sub) => {
                                const SubIcon = sub.icon;
                                const subHasItems = !!sub.subItems?.length;
                                const isSubExpanded = expandedItems.has(sub.path);
                                const isSubActive = location.pathname === sub.path || Boolean(sub.subItems?.some(n => location.pathname === n.path));

                                if (subHasItems) {
                                  return (
                                    <div key={sub.path}>
                                      <button
                                        onClick={() => { toggleExpanded(sub.path); navigate(sub.path); }}
                                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all duration-200 ${isSubActive
                                          ? 'text-slate-900 dark:text-accent-300 font-semibold bg-slate-100 dark:bg-accent-500/10'
                                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-accent-300 hover:bg-slate-50 dark:hover:bg-white/5 font-medium'
                                          }`}
                                      >
                                        {SubIcon && <SubIcon className="w-3.5 h-3.5 shrink-0 opacity-70" />}
                                        <span className="flex-1 text-left">{sub.label}</span>
                                        <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 ${isSubExpanded ? 'rotate-180' : ''}`} />
                                      </button>
                                      {isSubExpanded && (
                                        <div className="ml-4 pl-2.5 border-l border-slate-200 dark:border-white/10 space-y-0.5 mt-0.5">
                                          {sub.subItems?.map((nested) => {
                                            const isNestedActive = location.pathname === nested.path;
                                            return (
                                              <Link
                                                key={nested.path}
                                                to={nested.path}
                                                onClick={() => { if (mobile && onMobileClose) onMobileClose(); }}
                                                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all duration-200 ${isNestedActive
                                                  ? 'text-slate-900 dark:text-accent-300 font-semibold bg-slate-100 dark:bg-accent-500/10'
                                                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-accent-300 hover:bg-slate-50 dark:hover:bg-white/5 font-medium'
                                                  }`}
                                              >
                                                <span>{nested.label}</span>
                                              </Link>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                }

                                return (
                                  <Link
                                    key={sub.path}
                                    to={sub.path}
                                    onClick={() => { if (mobile && onMobileClose) onMobileClose(); }}
                                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all duration-200 ${isSubActive
                                      ? 'text-slate-900 dark:text-accent-300 font-semibold bg-slate-100 dark:bg-accent-500/10'
                                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-accent-300 hover:bg-slate-50 dark:hover:bg-white/5 font-medium'
                                      }`}
                                  >
                                    {SubIcon && <SubIcon className="w-3.5 h-3.5 shrink-0 opacity-70" />}
                                    <span>{sub.label}</span>
                                  </Link>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* ===== FOOTER / ACCIONES RÁPIDAS & COLLAPSE ===== */}
        <div className="border-t border-[#E5E7EB] dark:border-[#3a3a3a] bg-slate-50 dark:bg-[#101010] px-2 py-2 space-y-1">
          {/* Enlaces inferiores: Ajustes y Centro de Notificaciones */}
          <div className="space-y-0.5">
            {footerActions.map((action) => {
              const Icon = action.icon;
              const isActive = location.pathname === action.path;

              return (
                <Link
                  key={action.path}
                  to={action.path}
                  title={sideCollapsed ? action.label : undefined}
                  onClick={() => {
                    if (mobile && onMobileClose) onMobileClose();
                  }}
                  className={`
                  group relative flex items-center gap-2.5 rounded-lg transition-all duration-200
                  ${sideCollapsed ? 'justify-center py-2' : 'px-2 py-1.5'}
                  ${isActive
                      ? 'bg-slate-100 dark:bg-accent-500/10 text-slate-900 dark:text-accent-300 font-semibold shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5 hover:text-slate-700 dark:hover:text-accent-300 font-medium'
                    }
                `}
                >
                  {isActive && !sideCollapsed && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 bg-slate-900 dark:bg-accent-400 rounded-r-full" />
                  )}

                  <div className="relative shrink-0 flex items-center justify-center">
                    <Icon
                      className={`shrink-0 transition-all duration-200 ${sideCollapsed ? 'w-4 h-4' : 'w-3.5 h-3.5'} ${isActive ? 'opacity-100 dark:text-accent-300' : 'opacity-60 group-hover:opacity-100'}`}
                      strokeWidth={isActive ? 2.5 : 2}
                    />
                    {action.badge && action.badge > 0 ? (
                      <span className="absolute -top-1 -right-1.5 flex h-3 min-w-[12px] items-center justify-center rounded-full bg-rose-500 px-0.5 text-[8px] font-bold text-white ring-2 ring-white dark:ring-[#1a1a1a]">
                        {action.badge > 99 ? '99+' : action.badge}
                      </span>
                    ) : null}
                  </div>

                  {!sideCollapsed && (
                    <>
                      <span className="text-[11.5px] truncate flex-1 leading-none">{action.label}</span>
                      {action.badge && action.badge > 0 ? (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400">
                          {action.badge}
                        </span>
                      ) : null}
                    </>
                  )}
                </Link>
              );
            })}
          </div>

          {/* Usuario */}
          <div className={`pt-1.5 mt-1 border-t border-slate-200/80 dark:border-white/10 ${sideCollapsed ? 'flex justify-center' : ''}`}>
            <UserMenu collapsed={sideCollapsed} />
          </div>
        </div>
      </>
    );
  };

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={`hidden md:flex md:flex-col relative transition-all duration-300 ease-in-out
          bg-white dark:bg-[#1a1a1a]
          border-r border-[#E5E7EB] dark:border-[#3a3a3a]
          ${collapsed ? 'w-[68px]' : 'w-[240px]'}
        `}
      >
        {sidebarContent(false)}
      </aside>

      {/* Menú externo del sidebar colapsado */}
      {collapsed && !isMobileOpen && activeCollapsedGroup && collapsedMenu && createPortal(
        <div
          ref={collapsedFlyoutRef}
          id={`sidebar-group-${activeCollapsedGroup.id}`}
          className="fixed z-[80] flex max-h-[calc(100vh-24px)] w-64 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-950/15 dark:border-slate-700 dark:bg-[#202020] dark:shadow-black/40"
          style={{ top: collapsedMenu.top, left: collapsedMenu.left }}
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3 dark:border-white/10">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-500/10 text-accent-500 dark:text-accent-300">
              <activeCollapsedGroup.icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{activeCollapsedGroup.name}</p>
              <p className="text-xs text-slate-400">{activeCollapsedGroup.items.length} opciones</p>
            </div>
          </div>
          <nav className="custom-scrollbar space-y-1 overflow-y-auto p-2" aria-label={`Menú ${activeCollapsedGroup.name}`}>
            {activeCollapsedGroup.items.map(item => {
              const Icon = item.icon;
              const isActive = isPathOrChildActive(item);
              const hasSubItems = !!item.subItems?.length;
              const isExpanded = expandedItems.has(item.path);

              if (hasSubItems) {
                return (
                  <div key={item.path} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => toggleExpanded(item.path)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${isActive
                        ? 'bg-accent-500/10 font-semibold text-accent-600 dark:text-accent-300'
                        : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white'
                        }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-accent-500' : 'text-slate-400'}`} />
                      <span className="flex-1 truncate text-left">{item.label}</span>
                      <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>

                    {isExpanded && (
                      <div className="ml-4 space-y-0.5 border-l border-slate-200 pl-2.5 dark:border-white/10">
                        {item.subItems?.map(sub => {
                          const SubIcon = sub.icon;
                          const subHasItems = !!sub.subItems?.length;
                          const isSubExpanded = expandedItems.has(sub.path);
                          const isSubActive = location.pathname === sub.path || Boolean(sub.subItems?.some(n => location.pathname === n.path));

                          if (subHasItems) {
                            return (
                              <div key={sub.path} className="space-y-0.5">
                                <button
                                  type="button"
                                  onClick={() => toggleExpanded(sub.path)}
                                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors ${isSubActive
                                    ? 'bg-accent-500/10 font-semibold text-accent-600 dark:text-accent-300'
                                    : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white'
                                    }`}
                                >
                                  {SubIcon && <SubIcon className="h-3.5 w-3.5 shrink-0 opacity-75" />}
                                  <span className="flex-1 truncate text-left">{sub.label}</span>
                                  <ChevronDown className={`h-3 w-3 shrink-0 text-slate-400 transition-transform duration-200 ${isSubExpanded ? 'rotate-180' : ''}`} />
                                </button>

                                {isSubExpanded && (
                                  <div className="ml-3.5 space-y-0.5 border-l border-slate-200 pl-2.5 dark:border-white/10">
                                    {sub.subItems?.map(nested => {
                                      const isNestedActive = location.pathname === nested.path;
                                      return (
                                        <Link
                                          key={nested.path}
                                          to={nested.path}
                                          onClick={() => setCollapsedMenu(null)}
                                          className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${isNestedActive
                                            ? 'bg-accent-500/10 font-semibold text-accent-600 dark:text-accent-300'
                                            : 'font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white'
                                            }`}
                                        >
                                          <span className="truncate">{nested.label}</span>
                                        </Link>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          return (
                            <Link
                              key={sub.path}
                              to={sub.path}
                              onClick={() => setCollapsedMenu(null)}
                              className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors ${isSubActive
                                ? 'bg-accent-500/10 font-semibold text-accent-600 dark:text-accent-300'
                                : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white'
                                }`}
                            >
                              {SubIcon && <SubIcon className="h-3.5 w-3.5 shrink-0 opacity-75" />}
                              <span className="truncate">{sub.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setCollapsedMenu(null)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${isActive
                    ? 'bg-accent-500/10 font-semibold text-accent-600 dark:text-accent-300'
                    : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white'
                    }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-accent-500' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>,
        getPortalContainer(collapsedGroupButtons.current[activeCollapsedGroupId ?? ''] ?? null)
      )}

      {/* Mobile sidebar overlay */}
      {isMobileOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[75] md:hidden"
            onClick={onMobileClose}
          />
          <aside
            className="fixed left-0 top-0 bottom-0 z-[80] md:hidden flex flex-col
              w-[280px] bg-white dark:bg-[#1a1a1a]
              border-r border-[#E5E7EB] dark:border-[#3a3a3a]
              animate-in slide-in-from-left duration-300"
          >
            {sidebarContent(true)}
          </aside>
        </>
      )}
    </>
  );
};
