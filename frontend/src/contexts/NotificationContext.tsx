import { EmojiText } from '../components/ui/EmojiText';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bell, AlertTriangle, CheckCircle, Info, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { clearNotifications as clearStoredNotifications, deleteNotification as deleteStoredNotification, getConversations, getLeads, getNotificationPreferences, getNotifications, markAllNotificationsRead, setNotificationRead } from '../services/api';
import type { NotificationPreferences } from '../services/domains/notifications';
import { useNotifications as useReapopNotifications } from 'reapop';
import { useAuth } from './AuthContext';
import { LIST_CELL, LIST_PRIMARY, LIST_SECONDARY } from '../components/ui/listStyles';
import { getPortalContainer } from '../utils/themePortal';

export type NotificationKind = 'info' | 'success' | 'warning' | 'error';

export interface NotificationAction {
  label: string;
  path: string;
}

export interface Notification {
  id: string;
  dedupeKey?: string;
  type: NotificationKind;
  category: string;
  scope: 'user' | 'organization';
  title: string;
  message: string;
  timestamp: Date;
  read: boolean;
  expiresAt?: string | null;
  audience?: Record<string, unknown>;
  action?: NotificationAction;
  persisted?: boolean;
}

export type NotificationInput = Omit<Notification, 'id' | 'timestamp' | 'read' | 'dedupeKey' | 'persisted'> & {
  dedupeKey?: string;
  category?: string;
  scope?: 'user' | 'organization';
};

interface NotificationContextType {
  notifications: Notification[];
  notificationPreferences: NotificationPreferences;
  refreshNotificationPreferences: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  addNotification: (notification: NotificationInput) => void;
  markAsRead: (id: string) => void;
  markAsUnread: (id: string) => void;
  markAllAsRead: () => void;
  removeNotification: (id: string) => void;
  clearNotifications: () => void;
  unreadCount: number;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);
const MAX_STORED_NOTIFICATIONS = 500;
const TOAST_DEDUPE_WINDOW_MS = 4000;

// El NotificationProvider vive fuera del <Router>, así que el navigate se
// registra desde un componente interno (NotificationBell) vía este holder.
let desktopNavigate: ((path: string) => void) | null = null;
export const registerDesktopNavigate = (fn: (path: string) => void) => {
  desktopNavigate = fn;
};

const loadNotifications = (storageKey: string): Notification[] => {
  try {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.message === 'string')
      .map((item) => {
        const timestamp = new Date(item.timestamp);
        return {
          id: item.id,
          dedupeKey: typeof item.dedupeKey === 'string' ? item.dedupeKey : undefined,
          type: ['info', 'success', 'warning', 'error'].includes(item.type) ? item.type : 'info',
          category: typeof item.category === 'string' ? item.category : 'general',
          scope: item.scope === 'organization' ? 'organization' : 'user',
          title: item.title,
          message: item.message,
          timestamp: Number.isNaN(timestamp.getTime()) ? new Date() : timestamp,
          read: Boolean(item.read),
          expiresAt: typeof item.expiresAt === 'string' ? item.expiresAt : null,
          audience: item.audience && typeof item.audience === 'object' ? item.audience : undefined,
          persisted: item.persisted === true,
          action: item.action && typeof item.action.label === 'string' && typeof item.action.path === 'string'
            ? { label: item.action.label, path: item.action.path }
            : undefined,
        };
      })
      .filter((notification) => !notification.expiresAt || new Date(notification.expiresAt).getTime() > Date.now())
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, MAX_STORED_NOTIFICATIONS);
  } catch {
    return [];
  }
};

const mapServerNotification = (item: any): Notification => ({
  id: item.id,
  dedupeKey: item.dedupeKey || undefined,
  type: ['info', 'success', 'warning', 'error'].includes(item.severity) ? item.severity : 'info',
  category: item.category || 'general',
  scope: item.scope === 'organization' ? 'organization' : 'user',
  title: item.title,
  message: item.message,
  timestamp: new Date(item.timestamp),
  read: Boolean(item.read),
  expiresAt: item.expiresAt || null,
  audience: item.audience,
  action: item.action,
  persisted: true,
});

const mergeNotifications = (...groups: Notification[][]): Notification[] => {
  const merged = new Map<string, Notification>();
  for (const group of groups) {
    for (const notification of group) merged.set(notification.id, notification);
  }
  return [...merged.values()]
    .filter((notification) => !notification.expiresAt || new Date(notification.expiresAt).getTime() > Date.now())
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
    .slice(0, MAX_STORED_NOTIFICATIONS);
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return context;
};

interface NotificationProviderProps {
  children: ReactNode;
}

const DEFAULT_PREFS: NotificationPreferences = {
  mutedCategories: [],
  desktopEnabled: true,
  soundEnabled: true,
  quietHours: null,
};

/** true si la hora local actual cae dentro de la ventana quietHours (soporta cruce de medianoche). */
const isQuietHoursNow = (quietHours: { start: string; end: string } | null): boolean => {
  if (!quietHours) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = quietHours.start.split(':').map(Number);
  const [eh, em] = quietHours.end.split(':').map(Number);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start === end) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
};

export const NotificationProvider: React.FC<NotificationProviderProps> = ({ children }) => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const prefsRef = useRef<NotificationPreferences>(DEFAULT_PREFS);
  const notificationsRef = useRef<Notification[]>([]);
  const loadedStorageKey = useRef<string | null>(null);
  const skipNextPersist = useRef(false);
  const { user, organizationId } = useAuth();
  const { notify } = useReapopNotifications();
  const permissionRequestedRef = useRef(false);
  const seenServerNotificationIdsRef = useRef<Set<string> | null>(null);
  // H4.6 — dedupe de toasts: misma firma (tipo+título+mensaje) dentro de la
  // ventana no vuelve a disparar un toast (la notificación de campana sí se
  // registra; solo se evita el spam visual).
  const recentToastSignaturesRef = useRef<Map<string, number>>(new Map());
  const storageKey = user
    ? `sparkbot_notifications:${user.id}:${organizationId || user.organization_id || 'global'}`
    : null;

  const replaceNotifications = useCallback((next: Notification[]) => {
    notificationsRef.current = next;
    setNotifications(next);
  }, []);

  // Preferencias de notificación del usuario (H5). Se recargan al cambiar de
  // usuario/organización y bajo demanda desde la página de notificaciones.
  const refreshNotificationPreferences = useCallback(async () => {
    if (!user) {
      prefsRef.current = DEFAULT_PREFS;
      setNotificationPreferences(DEFAULT_PREFS);
      return;
    }
    try {
      const res = await getNotificationPreferences();
      const prefs = res?.preferences || DEFAULT_PREFS;
      prefsRef.current = prefs;
      setNotificationPreferences(prefs);
    } catch {
      // Si el endpoint no existe aún (pre-migración), mantener defaults.
      prefsRef.current = DEFAULT_PREFS;
      setNotificationPreferences(DEFAULT_PREFS);
    }
  }, [user]);

  useEffect(() => {
    void refreshNotificationPreferences();
  }, [refreshNotificationPreferences, organizationId]);

  const isCategoryMuted = useCallback(
    (category?: string) => Boolean(category) && prefsRef.current.mutedCategories.includes(category!),
    []
  );

  const shouldFireDesktop = useCallback((n: { category?: string; type?: string }): boolean => {
    const prefs = prefsRef.current;
    if (!prefs.desktopEnabled) return false;
    if (isCategoryMuted(n.category)) return false;
    if (n.type !== 'error' && isQuietHoursNow(prefs.quietHours)) return false;
    return true;
  }, [isCategoryMuted]);

  // Notificaciones de escritorio (Notification API del navegador)
  const fireDesktopNotification = useCallback((notification: Pick<Notification, 'id' | 'dedupeKey' | 'type' | 'title' | 'message' | 'action' | 'category'>) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    if (!shouldFireDesktop(notification)) return;
    try {
      const desktop = new Notification(notification.title, {
        body: notification.message,
        icon: '/brand/sparktree-symbol.png',
        tag: notification.dedupeKey || notification.id,
      });
      desktop.onclick = () => {
        window.focus();
        if (notification.action?.path) {
          if (desktopNavigate) desktopNavigate(notification.action.path);
          else window.location.assign(notification.action.path);
        }
        desktop.close();
      };
    } catch (error) {
      console.error('No se pudo mostrar la notificación de escritorio:', error);
    }
  }, [shouldFireDesktop]);

  // Pedir permiso de notificaciones con el primer gesto del usuario
  useEffect(() => {
    if (!user || permissionRequestedRef.current || typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'default') return;

    const askPermission = () => {
      permissionRequestedRef.current = true;
      void Notification.requestPermission().catch(() => {});
    };
    window.addEventListener('pointerdown', askPermission, { once: true });
    window.addEventListener('keydown', askPermission, { once: true });
    return () => {
      window.removeEventListener('pointerdown', askPermission);
      window.removeEventListener('keydown', askPermission);
    };
  }, [user]);

  const syncNotifications = useCallback(async () => {
    if (!storageKey) return;
    try {
      const response = await getNotifications({ limit: 200 });
      const serverNotifications = Array.isArray(response) ? response.map(mapServerNotification) : [];

      // Notificar en escritorio solo las persistidas nuevas no leídas.
      // La primera sincronización solo registra los IDs para no spamear el historial.
      if (seenServerNotificationIdsRef.current === null) {
        seenServerNotificationIdsRef.current = new Set(serverNotifications.map((n) => n.id));
      } else {
        for (const notification of serverNotifications) {
          if (!seenServerNotificationIdsRef.current.has(notification.id)) {
            seenServerNotificationIdsRef.current.add(notification.id);
            if (!notification.read) fireDesktopNotification(notification);
          }
        }
      }

      replaceNotifications(mergeNotifications(serverNotifications, notificationsRef.current.filter((notification) => !notification.persisted)));
    } catch (error) {
      console.error('No se pudieron sincronizar las notificaciones:', error);
    }
  }, [replaceNotifications, storageKey, fireDesktopNotification]);

  useEffect(() => {
    if (!storageKey) {
      notificationsRef.current = [];
      loadedStorageKey.current = null;
      skipNextPersist.current = true;
      seenServerNotificationIdsRef.current = null;
      setNotifications([]);
      return;
    }

    seenServerNotificationIdsRef.current = null;

    const stored = loadNotifications(storageKey);
    notificationsRef.current = stored;
    loadedStorageKey.current = storageKey;
    skipNextPersist.current = true;
    setNotifications(stored);
    void syncNotifications();
    const interval = setInterval(() => void syncNotifications(), 60000);
    return () => clearInterval(interval);
  }, [storageKey, syncNotifications]);

  useEffect(() => {
    if (!storageKey || loadedStorageKey.current !== storageKey) return;
    if (skipNextPersist.current) {
      skipNextPersist.current = false;
      return;
    }
    const serialized = notifications.slice(0, MAX_STORED_NOTIFICATIONS).map((notification) => ({
      ...notification,
      timestamp: notification.timestamp.toISOString(),
    }));
    try {
      localStorage.setItem(storageKey, JSON.stringify(serialized));
    } catch {
      console.error('No se pudieron guardar las notificaciones.');
    }
  }, [notifications, storageKey]);

  const updateNotifications = useCallback((updater: (current: Notification[]) => Notification[]) => {
    replaceNotifications(updater(notificationsRef.current));
  }, [replaceNotifications]);

  const addNotification = (notification: NotificationInput) => {
    if (notification.dedupeKey && notificationsRef.current.some((item) => item.dedupeKey === notification.dedupeKey)) {
      return;
    }

    const newNotification: Notification = {
      ...notification,
      category: notification.category || 'general',
      scope: notification.scope || 'user',
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date(),
      read: false,
      persisted: false,
    };
    replaceNotifications([newNotification, ...notificationsRef.current].slice(0, MAX_STORED_NOTIFICATIONS));

    // H5 — Preferencias: categoría silenciada u horario silencioso suprimen el
    // toast (la notificación igual queda en la campana). 'error' siempre avisa.
    const prefs = prefsRef.current;
    const muted = isCategoryMuted(notification.category);
    const quiet = notification.type !== 'error' && isQuietHoursNow(prefs.quietHours);
    const signature = `${notification.type}|${notification.title}|${notification.message}`;
    const lastToastAt = recentToastSignaturesRef.current.get(signature) ?? 0;
    const isDuplicateToast = Date.now() - lastToastAt < TOAST_DEDUPE_WINDOW_MS;
    recentToastSignaturesRef.current.set(signature, Date.now());
    if (recentToastSignaturesRef.current.size > 100) {
      const cutoff = Date.now() - TOAST_DEDUPE_WINDOW_MS;
      for (const [key, ts] of recentToastSignaturesRef.current) {
        if (ts < cutoff) recentToastSignaturesRef.current.delete(key);
      }
    }
    if (!muted && !quiet && !isDuplicateToast) {
      notify({
        title: notification.title,
        message: notification.message,
        status: notification.type,
        dismissible: true,
        dismissAfter: 6000,
        buttons: notification.action ? [{
          name: notification.action.label,
          primary: true,
          onClick: () => { window.location.href = notification.action!.path; },
        }] : [],
      });
    }

    // Las de tipo 'success' son confirmaciones de acciones propias: no van al escritorio.
    if (notification.type !== 'success') {
      fireDesktopNotification(newNotification);
    }
  };

  const setReadState = (id: string, read: boolean) => {
    const target = notificationsRef.current.find((notification) => notification.id === id);
    if (!target) return;
    const previous = notificationsRef.current;
    updateNotifications((current) => current.map((notification) =>
      notification.id === id ? { ...notification, read } : notification
    ));
    if (target.persisted) {
      void setNotificationRead(id, read).catch((error) => {
        console.error('No se pudo actualizar la notificación:', error);
        replaceNotifications(previous);
      });
    }
  };

  const markAsRead = (id: string) => setReadState(id, true);

  const markAsUnread = (id: string) => setReadState(id, false);

  const markAllAsRead = () => {
    const previous = notificationsRef.current;
    const hasStored = previous.some((notification) => notification.persisted && !notification.read);
    updateNotifications((current) => current.map((notification) => ({ ...notification, read: true })));
    if (hasStored) {
      void markAllNotificationsRead().catch((error) => {
        console.error('No se pudieron marcar las notificaciones:', error);
        replaceNotifications(previous);
      });
    }
  };

  const removeNotification = (id: string) => {
    const target = notificationsRef.current.find((notification) => notification.id === id);
    if (!target) return;
    const previous = notificationsRef.current;
    updateNotifications((current) => current.filter((notification) => notification.id !== id));
    if (target.persisted) {
      void deleteStoredNotification(id).catch((error) => {
        console.error('No se pudo eliminar la notificación:', error);
        replaceNotifications(previous);
      });
    }
  };

  const clearNotifications = () => {
    const previous = notificationsRef.current;
    const hasStored = previous.some((notification) => notification.persisted);
    replaceNotifications([]);
    if (hasStored) {
      void clearStoredNotifications().catch((error) => {
        console.error('No se pudo limpiar el historial:', error);
        replaceNotifications(previous);
      });
    }
  };

  useEffect(() => {
    if (!user) return;
    let lastLatestMessageTime: string | null = null;
    const handoffAlerted = new Set<string>();
    // Los leads cambian poco: se cachean 10 min para no pedirlos en cada tick.
    let leadPhonesCache: { phones: Set<string>; fetchedAt: number } | null = null;
    const LEADS_CACHE_TTL = 10 * 60 * 1000;

    const checkNewMessages = async () => {
      try {
        const now = Date.now();
        if (!leadPhonesCache || now - leadPhonesCache.fetchedAt > LEADS_CACHE_TTL) {
          const leadsResponse = await getLeads().catch(() => []);
          const leads = Array.isArray(leadsResponse) ? leadsResponse : [];
          leadPhonesCache = {
            phones: new Set(leads.map((lead: any) => lead.phone_number || lead.phone).filter(Boolean)),
            fetchedAt: now,
          };
        }
        const leadPhones = leadPhonesCache.phones;
        // Límite máximo del backend (200): antes usaba el default de 50 y los
        // handoffs fuera de esa página nunca generaban notificación.
        const conversationsResponse = await getConversations({ limit: 200 });
        const conversations = Array.isArray(conversationsResponse) ? conversationsResponse : [];
        const latestConversation = [...conversations].sort((a: any, b: any) =>
          new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime()
        )[0];
        const latestTime = latestConversation?.lastMessageAt;

        if (lastLatestMessageTime && latestTime && new Date(latestTime) > new Date(lastLatestMessageTime)) {
          const conversationId = latestConversation._id || latestConversation.id;
          const phoneNumber = latestConversation.contactId?.phoneNumber;

          if (phoneNumber && leadPhones.has(phoneNumber)) {
            const contactName = latestConversation.contactId?.name;
            const contactInfo = contactName && contactName !== 'Sin nombre' ? contactName : phoneNumber;
            addNotification({
              dedupeKey: `message:${conversationId}:${latestTime}`,
              type: 'info',
              title: 'Interacción de Cliente Potencial',
              message: `${contactInfo} ha enviado un nuevo mensaje.`,
              action: {
                label: 'Ver Chat',
                path: `/conversations/${conversationId}`,
              },
            });
          }
        }

        if (latestTime) lastLatestMessageTime = latestTime;

        const handoffConversations = conversations.filter((conversation: any) =>
          conversation.botState === 'handoff' && (conversation._id || conversation.id) && !handoffAlerted.has(conversation._id || conversation.id)
        );

        for (const conversation of handoffConversations) {
          const conversationId = conversation._id || conversation.id;
          handoffAlerted.add(conversationId);
          const phoneNumber = conversation.contactId?.phoneNumber;
          const contactName = conversation.contactId?.name;
          const contactInfo = contactName && contactName !== 'Sin nombre' ? contactName : (phoneNumber || 'Un cliente');
          addNotification({
            dedupeKey: `handoff:${conversationId}`,
            type: 'warning',
            title: 'Solicitud de asistente humano',
            message: `${contactInfo} pide hablar con un agente.`,
            action: {
              label: 'Atender',
              path: `/conversations/${conversationId}`,
            },
          });
        }
      } catch (error) {
        console.error('Error checking new messages:', error);
      }
    };

    let interval: ReturnType<typeof setInterval> | undefined = setInterval(checkNewMessages, 30000);
    checkNewMessages();

    const onVisibility = () => {
      if (document.hidden) {
        if (interval) clearInterval(interval);
        interval = undefined;
      } else if (!interval) {
        checkNewMessages();
        interval = setInterval(checkNewMessages, 30000);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (interval) clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, organizationId]);

  const unreadCount = notifications.filter((notification) => !notification.read).length;

  return (
    <NotificationContext.Provider value={{
      notifications,
      notificationPreferences,
      refreshNotificationPreferences,
      refreshNotifications: syncNotifications,
      addNotification,
      markAsRead,
      markAsUnread,
      markAllAsRead,
      removeNotification,
      clearNotifications,
      unreadCount,
    }}>
      {children}
    </NotificationContext.Provider>
  );
};

const renderNotificationIcon = (type: NotificationKind) => {
  if (type === 'success') return <CheckCircle className="h-4 w-4 text-emerald-500" />;
  if (type === 'warning') return <AlertTriangle className="h-4 w-4 text-amber-500" />;
  if (type === 'error') return <AlertTriangle className="h-4 w-4 text-red-500" />;
  return <Info className="h-4 w-4 text-blue-500" />;
};

export const NotificationBell: React.FC = () => {
  const { notifications, markAsRead, markAllAsRead, unreadCount } = useNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const [panelPosition, setPanelPosition] = useState({ top: 0, left: 0, width: 320 });
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  // Registrar navigate para que las notificaciones de escritorio puedan navegar
  // (este componente sí está dentro del <Router>).
  useEffect(() => {
    registerDesktopNavigate(navigate);
  }, [navigate]);

  const updatePanelPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 24);
    setPanelPosition({
      top: rect.bottom + 8,
      left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
      width,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePanelPosition();
    window.addEventListener('scroll', updatePanelPosition, true);
    window.addEventListener('resize', updatePanelPosition);
    return () => {
      window.removeEventListener('scroll', updatePanelPosition, true);
      window.removeEventListener('resize', updatePanelPosition);
    };
  }, [isOpen, updatePanelPosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const clickedPanel = target instanceof Element && target.closest('[data-notification-panel]');
      if (ref.current && !ref.current.contains(target) && !clickedPanel) setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleNotificationClick = (notification: Notification) => {
    markAsRead(notification.id);
    if (notification.action) navigate(notification.action.path);
    setIsOpen(false);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="relative rounded-lg p-2 text-slate-500 transition-all hover:bg-white hover:text-slate-700 dark:hover:bg-[#242424] dark:hover:text-slate-300"
        aria-label={`Notificaciones${unreadCount > 0 ? ` (${unreadCount} no leídas)` : ''}`}
        aria-expanded={isOpen}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && createPortal(
        <div
          data-notification-panel
          style={{ position: 'fixed', top: panelPosition.top, left: panelPosition.left, width: panelPosition.width, zIndex: 80 }}
          className="flex max-h-[calc(100vh_-_5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
            <div>
              <h3 className={LIST_PRIMARY}>Notificaciones</h3>
              <p className={`${LIST_SECONDARY} mt-0.5`}>Últimas alertas</p>
            </div>
            <span className={`${LIST_SECONDARY} rounded-full bg-slate-100 px-2 py-1 font-bold dark:bg-slate-800`}>
              {unreadCount} sin leer
            </span>
          </div>

          {notifications.length > 0 ? (
            <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
              {notifications.slice(0, 8).map((notification) => (
                <div
                  key={notification.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleNotificationClick(notification)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      handleNotificationClick(notification);
                    }
                  }}
                  className={`cursor-pointer border-b border-slate-100 p-4 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-white/5 ${!notification.read ? 'bg-blue-50/60 dark:bg-blue-500/5' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 shrink-0">{renderNotificationIcon(notification.type)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <p className={`${LIST_PRIMARY} min-w-0 flex-1`}><EmojiText>{notification.title}</EmojiText></p>
                        {!notification.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" aria-label="No leída" />}
                      </div>
                      <p className={`${LIST_SECONDARY} mt-1 leading-relaxed`}><EmojiText>{notification.message}</EmojiText></p>
                      <p className={`${LIST_SECONDARY} mt-2 opacity-70`}>
                        {notification.timestamp.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} · {notification.timestamp.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                      {notification.action && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleNotificationClick(notification);
                          }}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-accent-600 hover:text-accent-700 dark:text-accent-400"
                        >
                          {notification.action.label}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
                <Bell className="h-6 w-6 text-slate-400" />
              </div>
              <p className={`${LIST_PRIMARY}`}>No tienes notificaciones</p>
              <p className={`${LIST_SECONDARY} mt-1`}>Las alertas aparecerán aquí</p>
            </div>
          )}

          <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-slate-200 p-3 dark:border-slate-700">
            <button
              type="button"
              onClick={markAllAsRead}
              disabled={unreadCount === 0}
              className="rounded-lg px-2 py-2 text-xs font-bold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200"
            >
              Marcar leídas
            </button>
            <button
              type="button"
              onClick={() => { navigate('/notifications'); setIsOpen(false); }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold text-accent-600 transition-colors hover:bg-accent-500/5 dark:text-accent-400"
            >
              Ver todas
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>,
        getPortalContainer(triggerRef.current),
      )}
    </div>
  );
};
