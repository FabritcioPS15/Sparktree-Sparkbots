import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { getPortalContainer } from '../../utils/themePortal';
import { useAuth } from '../../contexts/AuthContext';
import { isConnectedWhatsAppCloudApi, useConnections } from '../../contexts/ConnectionsContext';
import { UserMenu } from './UserMenu';
import { useNotifications as useNotificationContext } from '../../contexts/NotificationContext';
import {
  ChevronLeft, ChevronDown, Plus, Minus,
  Bell, Settings, HelpCircle,
  PanelLeftClose, PanelLeftOpen
} from 'lucide-react';
import { usePermissions } from '../../hooks/usePermissions';
import { hasRouteAccess } from '../../modules/auth/constants';
import { filterSidebarGroups, applyHiddenModules, applyOrganizationModules } from './sidebarVisibility';
import { useNavigationPreferences } from '../../hooks/useNavigationPreferences';
import { getOrganizationBusinessProfile } from '../../services/api';
import { queryKeys } from '../../services/queryKeys';
import { sidebarGroups } from './navigationItems';
import type { MenuItem, SidebarGroup, SubMenuItem } from './navigationItems';
import type { Permission } from '../../types/permissions';

// Re-exports de compatibilidad: el catálogo de preferencias y las pruebas
// siguen importando el catálogo desde este módulo.
export { sidebarGroups };
export type { MenuItem, SubMenuItem, SidebarGroup };

const pathMatchesItem = (pathname: string, item: MenuItem): boolean => {
  if (pathname === item.path) return true;
  return !!item.subItems?.some(sub => pathname === sub.path || !!sub.subItems?.some(n => pathname === n.path));
};

interface SidebarProps {
  onCollapsedChange?: (collapsed: boolean) => void;
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
}

export const Sidebar = ({ onCollapsedChange, isMobileOpen, onMobileClose }: SidebarProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, organizationId } = useAuth();
  const { connections } = useConnections();
  const { can } = usePermissions();
  const { hiddenModules } = useNavigationPreferences();
  const businessProfileQuery = useQuery({
    queryKey: queryKeys.organizations.businessProfile(organizationId),
    queryFn: getOrganizationBusinessProfile,
    enabled: !!organizationId,
    staleTime: 5 * 60 * 1000,
  });
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === 'true');
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set(['/connections', '/whatsapp-qr']));

  // Filtrar grupos e ítems visibles según rol (prefijos de ruta) y permisos
  // efectivos de la organización activa. La autorización real sigue en el
  // servidor; esto solo oculta UI.
  const getVisibleGroups = (): SidebarGroup[] => {
    const role = user?.role || 'empresa';
    const hasConnectedCloudApi = connections.some(isConnectedWhatsAppCloudApi);
    const availableGroups = hasConnectedCloudApi
      ? sidebarGroups
      : sidebarGroups.map(group => ({
          ...group,
          items: group.items.filter(item => item.path !== '/whatsapp-templates'),
        }));
    // RBAC primero (autoridad), preferencias personales después (solo ocultan).
    const organizationModules = businessProfileQuery.data?.profile?.enabled_modules;
    const enabled = Array.isArray(organizationModules) ? new Set(organizationModules) : null;
    return applyHiddenModules(applyOrganizationModules(filterSidebarGroups(availableGroups, role, can), enabled), hiddenModules);
  };

  const visibleGroups = getVisibleGroups();

  // V5 — acordeón: solo el grupo que contiene la ruta activa está abierto.
  const activeGroupId = visibleGroups.find(group =>
    group.items.some(item => pathMatchesItem(location.pathname, item))
  )?.id ?? null;

  const [openGroups, setOpenGroups] = useState<Set<string>>(() =>
    new Set(activeGroupId ? [activeGroupId] : [])
  );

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

  // Al cambiar de ruta, el acordeón muestra solo el grupo activo.
  useEffect(() => {
    if (!activeGroupId) return;
    setOpenGroups(prev =>
      prev.size === 1 && prev.has(activeGroupId) ? prev : new Set([activeGroupId])
    );
  }, [activeGroupId]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsedMenu(null);
    setCollapsed(next);
    localStorage.setItem('sidebar-collapsed', String(next));
    onCollapsedChange?.(next);
  };

  const toggleGroup = (groupId: string) => {
    setOpenGroups(prev => {
      // Acordeón: abrir un grupo cierra los demás; pulsar el abierto lo cierra.
      if (prev.size === 1 && prev.has(groupId)) return new Set();
      return new Set([groupId]);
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

  const isPathOrChildActive = (item: MenuItem): boolean => pathMatchesItem(location.pathname, item);

  let unreadNotificationsCount = 0;
  try {
    const notifContext = useNotificationContext();
    unreadNotificationsCount = notifContext?.unreadCount || 0;
  } catch {
    // Fallback silencioso si se monta fuera del provider
  }

  const getFooterActions = () => {
    const allActions = [
      {
        label: 'Ajustes',
        path: '/settings',
        icon: Settings,
        permission: 'dashboard.read' as Permission,
      },
      {
        label: 'Ayuda',
        path: '/support',
        icon: HelpCircle,
        permission: 'conversations.read' as Permission,
      },
      {
        label: 'Notificaciones',
        path: '/notifications',
        icon: Bell,
        badge: unreadNotificationsCount,
        permission: 'notifications.read' as Permission,
      },
    ];
    const role = user?.role || 'empresa';
    return allActions.filter(a => hasRouteAccess(role, a.path) && can(a.permission));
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
          ${sideCollapsed ? 'justify-center h-auto py-3' : 'h-[84px]'}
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
              <div className="flex h-16 min-w-0 flex-1 items-center">
                <img
                  src="/logo.jpg"
                  alt="SparkTree Systems"
                  className="h-full w-full object-contain"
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
            // V5 — grupo de un solo destino sin submenús = acceso directo.
            const singleDirectItem = group.items.length === 1 && !group.items[0].subItems?.length
              ? group.items[0]
              : null;
            const DirectIcon = singleDirectItem?.icon;
            const isDirectActive = !!singleDirectItem && location.pathname === singleDirectItem.path;

            return (
              <div key={group.id} className="space-y-1 pt-1">
                {/* Encabezado del Grupo */}
                {!sideCollapsed ? (
                  <div>
                    <div className="mx-2 mb-1.5 h-px bg-gradient-to-r from-transparent via-slate-200 dark:via-slate-800/80 to-transparent" />
                    {singleDirectItem && DirectIcon ? (
                      <Link
                        to={singleDirectItem.path}
                        onClick={() => { if (mobile && onMobileClose) onMobileClose(); }}
                        aria-current={isDirectActive ? 'page' : undefined}
                        className={`w-full group/btn flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm font-semibold transition-all duration-200 ${isDirectActive
                          ? 'bg-accent-500/10 text-slate-900 dark:text-accent-300 border border-accent-500/20'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-white/5'
                          }`}
                      >
                        <div className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors shrink-0 ${isDirectActive
                          ? 'bg-accent-500 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 group-hover/btn:text-slate-600 dark:group-hover/btn:text-slate-200'
                          }`}>
                          <DirectIcon className="w-3.5 h-3.5" />
                        </div>
                        <span className="truncate flex-1 text-left">{singleDirectItem.label}</span>
                      </Link>
                    ) : (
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
                        <span className="text-xs font-semibold truncate">{group.name}</span>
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
                    )}
                  </div>
                ) : (
                  <div className="flex justify-center py-1">
                    <button
                      ref={node => { collapsedGroupButtons.current[group.id] = node; }}
                      type="button"
                      onClick={() => {
                        if (singleDirectItem) {
                          setCollapsedMenu(null);
                          navigate(singleDirectItem.path);
                          return;
                        }
                        toggleCollapsedGroup(group.id);
                      }}
                      aria-label={singleDirectItem ? singleDirectItem.label : group.name}
                      aria-expanded={singleDirectItem ? undefined : activeCollapsedGroupId === group.id}
                      aria-controls={!singleDirectItem && activeCollapsedGroupId === group.id ? `sidebar-group-${group.id}` : undefined}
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

                {/* Ítems del Grupo (los grupos de acceso directo no listan ítems) */}
                {!sideCollapsed && isGroupOpen && !singleDirectItem && (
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
                                <span className="text-sm truncate flex-1 leading-5">{item.label}</span>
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
                                            const NestedIcon = nested.icon;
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
                                                {NestedIcon && <NestedIcon className="h-3.5 w-3.5 shrink-0" />}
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
                      <span className="text-sm truncate flex-1 leading-5">{action.label}</span>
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
          className="fixed z-[80] flex max-h-[calc(100vh_-_24px)] w-64 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-950/15 dark:border-slate-700 dark:bg-[#202020] dark:shadow-black/40"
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
