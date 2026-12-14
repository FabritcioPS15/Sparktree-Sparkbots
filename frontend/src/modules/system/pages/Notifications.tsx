import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Bell, Inbox, CheckCheck, Trash2, MailOpen, Mail, ExternalLink,
  ChevronLeft, ChevronRight, ListFilter, Info, AlertTriangle,
  CheckCircle2, XCircle, Send, Users, Link2, Clock3, Settings2,
} from 'lucide-react';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';

import { PageBody } from '../../../components/layout/PageBody';
import { Dropdown } from '../../../components/ui/Dropdown';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { SearchBar } from '../../../components/ui/SearchBar';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Modal } from '../../../components/ui/Modal';
import { Loader } from '../../../components/ui/Loader';
import { LIST_HEADER, LIST_CELL, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications, type Notification, type NotificationKind } from '../../../contexts/NotificationContext';
import { publishNotification } from '../../../services/api';
import { NotificationPreferencesPanel } from '../components/NotificationPreferencesPanel';
import { queryKeys } from '../../../services/queryKeys';

const PAGE_SIZE = 10;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const severityOptions: Array<{ value: NotificationKind; label: string }> = [
  { value: 'info', label: 'Información' },
  { value: 'success', label: 'Éxito' },
  { value: 'warning', label: 'Advertencia' },
  { value: 'error', label: 'Error' },
];

const roleOptions = [
  { value: 'super_admin', label: 'Superadministrador' },
  { value: 'admin', label: 'Administrador' },
  { value: 'staff', label: 'Personal (staff)' },
  { value: 'agent', label: 'Agente' },
];

const permissionOptions = [
  'dashboard.read',
  'conversations.read',
  'conversations.respond',
  'conversations.assign',
  'conversations.transfer',
  'contacts.read',
  'contacts.create',
  'contacts.update',
  'contacts.delete',
  'leads.read',
  'leads.update',
  'leads.assign',
  'crm.read',
  'crm.manage',
  'pipelines.read',
  'pipelines.manage',
  'automations.read',
  'automations.create',
  'automations.update',
  'automations.delete',
  'automations.execute',
  'ai.use',
  'ai.configure',
  'integrations.read',
  'integrations.manage',
  'knowledge.read',
  'knowledge.manage',
  'team.read',
  'team.manage',
  'billing.read',
  'billing.manage',
  'settings.read',
  'settings.profile.read',
  'settings.profile.update',
  'settings.manage',
  'notifications.read',
  'notifications.manage',
  'reports.read',
  'reports.advanced',
  'platform.manage',
];

const planOptions = [
  { value: 'free', label: 'Gratuito' },
  { value: 'starter', label: 'Starter' },
  { value: 'professional', label: 'Profesional' },
  { value: 'enterprise', label: 'Empresarial' },
];

const featureOptions = [
  { value: 'crm', label: 'CRM' },
  { value: 'omnichannel', label: 'Omnicanal' },
  { value: 'basic_automations', label: 'Automatizaciones básicas' },
  { value: 'advanced_automations', label: 'Automatizaciones avanzadas' },
  { value: 'ai_assistant', label: 'Asistente de IA' },
  { value: 'advanced_analytics', label: 'Analítica avanzada' },
  { value: 'api_access', label: 'Acceso a API' },
  { value: 'custom_integrations', label: 'Integraciones personalizadas' },
  { value: 'priority_support', label: 'Soporte prioritario' },
  { value: 'sla', label: 'SLA' },
];

const inputClassName = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-accent-500 focus:ring-4 focus:ring-accent-500/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white';
const labelClassName = 'block text-sm font-bold text-slate-700 dark:text-slate-200';
const helpClassName = `${LIST_SECONDARY} mt-1.5 leading-relaxed`;
const errorClassName = 'mt-1.5 text-sm font-semibold text-rose-600 dark:text-rose-400';
const checkboxClassName = 'h-4 w-4 shrink-0 rounded border-slate-300 text-accent-600 focus:ring-accent-500 dark:border-slate-600 dark:bg-slate-800';

type AudienceKey = 'roles' | 'permissions' | 'plans' | 'features';
type PublishErrors = Partial<Record<'title' | 'message' | 'category' | 'expiresAt' | 'actionLabel' | 'actionPath' | 'userIds', string>>;

interface PublishFormState {
  title: string;
  message: string;
  severity: NotificationKind;
  category: string;
  scope: 'user' | 'organization';
  expiresAt: string;
  actionEnabled: boolean;
  actionLabel: string;
  actionPath: string;
  userIdsText: string;
  roles: string[];
  permissions: string[];
  plans: string[];
  features: string[];
}

const emptyPublishForm = (): PublishFormState => ({
  title: '',
  message: '',
  severity: 'info',
  category: 'general',
  scope: 'user',
  expiresAt: '',
  actionEnabled: false,
  actionLabel: '',
  actionPath: '',
  userIdsText: '',
  roles: [],
  permissions: [],
  plans: [],
  features: [],
});

const toLocalDateTimeValue = (date: Date) => {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return adjusted.toISOString().slice(0, 16);
};

const parseUserIds = (value: string) => [...new Set(
  value.split(/[\s,;]+/).map((id) => id.trim()).filter(Boolean),
)];

interface AudienceCheckboxGroupProps {
  legend: string;
  description: string;
  options: Array<{ value: string; label: string }>;
  selected: string[];
  onToggle: (value: string) => void;
  disabled: boolean;
}

const AudienceCheckboxGroup = ({ legend, description, options, selected, onToggle, disabled }: AudienceCheckboxGroupProps) => (
  <fieldset className="space-y-2">
    <legend className="text-sm font-bold text-slate-700 dark:text-slate-200">{legend}</legend>
    <p className={helpClassName}>{description}</p>
    <div className={`grid gap-2 sm:grid-cols-2 ${options.length > 10 ? 'max-h-56 overflow-y-auto pr-1 custom-scrollbar' : ''}`}>
      {options.map((option) => (
        <label key={option.value} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-sm text-slate-700 transition hover:border-accent-400 hover:bg-accent-500/5 dark:border-slate-700 dark:text-slate-200">
          <input
            type="checkbox"
            className={checkboxClassName}
            value={option.value}
            checked={selected.includes(option.value)}
            onChange={() => onToggle(option.value)}
            disabled={disabled}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  </fieldset>
);

const typeLabels: Record<NotificationKind, string> = {
  info: 'Información',
  success: 'Éxito',
  warning: 'Advertencia',
  error: 'Error',
};

const typeStyles: Record<NotificationKind, { badge: string; icon: string }> = {
  info: { badge: 'bg-sky-500/10 text-sky-700 dark:text-sky-400', icon: 'bg-sky-500/10 text-sky-500' },
  success: { badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400', icon: 'bg-emerald-500/10 text-emerald-500' },
  warning: { badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400', icon: 'bg-amber-500/10 text-amber-500' },
  error: { badge: 'bg-rose-500/10 text-rose-700 dark:text-rose-400', icon: 'bg-rose-500/10 text-rose-500' },
};

const renderTypeIcon = (type: NotificationKind) => {
  if (type === 'success') return <CheckCircle2 className="h-5 w-5" />;
  if (type === 'warning' || type === 'error') return <AlertTriangle className="h-5 w-5" />;
  return <Info className="h-5 w-5" />;
};

const formatTimestamp = (timestamp: Date) => (
  <>
    {timestamp.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}
    <span className="mx-1.5 opacity-50">·</span>
    {timestamp.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
  </>
);

export const Notifications = () => {
  const {
    notifications, refreshNotifications, markAsRead, markAsUnread, markAllAsRead,
    removeNotification, clearNotifications, addNotification, unreadCount,
  } = useNotifications();
  const { permissions, organizationId } = useAuth();
  const queryClient = useQueryClient();
  const canManageNotifications = permissions.includes('notifications.manage');
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'recent' | 'all' | 'preferences'>('recent');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterScope, setFilterScope] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Notification | 'all' | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishForm, setPublishForm] = useState<PublishFormState>(emptyPublishForm);
  const [publishErrors, setPublishErrors] = useState<PublishErrors>({});
  const [publishError, setPublishError] = useState('');
  const titleInputRef = useRef<HTMLInputElement>(null);

  const publishMutation = useMutation({
    mutationFn: publishNotification,
    onSuccess: async (published) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications.list(organizationId) });
      await refreshNotifications();
      const recipientCount = Array.isArray(published) ? published.length : 0;
      addNotification({
        type: recipientCount > 0 ? 'success' : 'warning',
        title: recipientCount > 0 ? 'Notificación publicada' : 'Sin destinatarios',
        message: recipientCount > 0
          ? `La notificación se envió a ${recipientCount} ${recipientCount === 1 ? 'destinatario' : 'destinatarios'}.`
          : 'Ningún miembro activo cumple la audiencia y el plan o beneficios seleccionados.',
      });
      setPublishOpen(false);
    },
    onError: (error: unknown) => {
      const apiError = error as { response?: { data?: { error?: string } } };
      const messageError = apiError.response?.data?.error || 'No se pudo publicar la notificación. Inténtalo de nuevo.';
      setPublishError(messageError);
      addNotification({ type: 'error', title: 'Error al publicar', message: messageError });
    },
  });
  const publishing = publishMutation.isLoading;

  const recentThreshold = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentNotifications = useMemo(
    () => notifications.filter((notification) => notification.timestamp.getTime() >= recentThreshold),
    [notifications, recentThreshold],
  );

  const baseNotifications = activeTab === 'recent' ? recentNotifications : notifications;
  const categories = useMemo(() => [...new Set(notifications.map((notification) => notification.category))].sort(), [notifications]);
  const filteredNotifications = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return baseNotifications.filter((notification) => {
      const matchesSearch = !query || `${notification.title} ${notification.message}`.toLowerCase().includes(query);
      const matchesStatus = filterStatus === 'all'
        || (filterStatus === 'unread' && !notification.read)
        || (filterStatus === 'read' && notification.read);
      const matchesType = filterType === 'all' || notification.type === filterType;
      const matchesCategory = filterCategory === 'all' || notification.category === filterCategory;
      const matchesScope = filterScope === 'all' || notification.scope === filterScope;
      return matchesSearch && matchesStatus && matchesType && matchesCategory && matchesScope;
    });
  }, [baseNotifications, searchTerm, filterStatus, filterType, filterCategory, filterScope]);

  const totalPages = Math.max(1, Math.ceil(filteredNotifications.length / PAGE_SIZE));
  const pageNotifications = filteredNotifications.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const resetPage = () => setCurrentPage(1);

  useEffect(() => {
    if (!publishOpen) return;
    setPublishForm(emptyPublishForm());
    setPublishErrors({});
    setPublishError('');
    publishMutation.reset();
    const frame = requestAnimationFrame(() => titleInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [publishOpen]);

  const updatePublishField = <K extends keyof PublishFormState>(field: K, value: PublishFormState[K]) => {
    setPublishForm((current) => ({ ...current, [field]: value }));
    if (field in publishErrors) {
      setPublishErrors((current) => ({ ...current, [field]: undefined }));
    }
  };

  const toggleAudienceValue = (field: AudienceKey, value: string) => {
    setPublishForm((current) => ({
      ...current,
      [field]: current[field].includes(value)
        ? current[field].filter((item) => item !== value)
        : [...current[field], value],
    }));
  };

  const clearAudience = () => {
    setPublishForm((current) => ({ ...current, userIdsText: '', roles: [], permissions: [], plans: [], features: [] }));
    setPublishErrors((current) => ({ ...current, userIds: undefined }));
  };

  const closePublishModal = () => {
    if (publishing) return;
    setPublishOpen(false);
  };

  const handlePublish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (publishing) return;

    const errors: PublishErrors = {};
    const title = publishForm.title.trim();
    const message = publishForm.message.trim();
    const category = publishForm.category.trim();
    const actionLabel = publishForm.actionLabel.trim();
    const actionPath = publishForm.actionPath.trim();
    const userIds = parseUserIds(publishForm.userIdsText);

    if (!title) errors.title = 'Escribe un título para la notificación.';
    if (!message) errors.message = 'Escribe el mensaje que verán los destinatarios.';
    if (!category) errors.category = 'Escribe una categoría.';
    if (publishForm.expiresAt) {
      const expiresAt = new Date(publishForm.expiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        errors.expiresAt = 'Selecciona una fecha y hora futuras.';
      }
    }
    if (publishForm.actionEnabled) {
      if (!actionLabel) errors.actionLabel = 'Escribe el texto del botón de acción.';
      if (!actionPath) errors.actionPath = 'Escribe la ruta interna de destino.';
      else if (!actionPath.startsWith('/') || actionPath.startsWith('//') || actionPath.includes('\\')) {
        errors.actionPath = 'Usa una ruta interna que empiece por una sola barra, como /conversations.';
      }
    }
    if (userIds.length > 200) errors.userIds = 'Puedes seleccionar como máximo 200 destinatarios.';
    else if (userIds.some((id) => !UUID_PATTERN.test(id))) errors.userIds = 'Todos los IDs deben ser UUID válidos.';

    setPublishErrors(errors);
    setPublishError('');
    if (Object.keys(errors).length > 0) {
      const formElement = event.currentTarget;
      requestAnimationFrame(() => {
        formElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }

    const audience = {
      ...(userIds.length > 0 ? { userIds } : {}),
      ...(publishForm.roles.length > 0 ? { roles: publishForm.roles } : {}),
      ...(publishForm.permissions.length > 0 ? { permissions: publishForm.permissions } : {}),
      ...(publishForm.plans.length > 0 ? { plans: publishForm.plans } : {}),
      ...(publishForm.features.length > 0 ? { features: publishForm.features } : {}),
    };

    publishMutation.mutate({
      category,
      severity: publishForm.severity,
      title,
      message,
      scope: publishForm.scope,
      expiresAt: publishForm.expiresAt ? new Date(publishForm.expiresAt).toISOString() : undefined,
      action: publishForm.actionEnabled ? { label: actionLabel, path: actionPath } : undefined,
      audience,
    });
  };

  const clearFilters = () => {
    setSearchTerm('');
    setFilterStatus('all');
    setFilterType('all');
    setFilterCategory('all');
    setFilterScope('all');
    setCurrentPage(1);
  };

  const handleNotificationClick = (notification: Notification) => {
    markAsRead(notification.id);
    if (notification.action) navigate(notification.action.path);
  };

  const handleToggleRead = (notification: Notification) => {
    if (notification.read) markAsUnread(notification.id);
    else markAsRead(notification.id);
  };

  const confirmDelete = () => {
    if (deleteTarget === 'all') clearNotifications();
    else if (deleteTarget) removeNotification(deleteTarget.id);
    setDeleteTarget(null);
  };

  const renderActions = (notification: Notification) => (
    <KebabMenu actions={[
      {
        label: notification.read ? 'Marcar como no leída' : 'Marcar como leída',
        icon: notification.read ? <Mail className="h-4 w-4" /> : <MailOpen className="h-4 w-4" />,
        onClick: () => handleToggleRead(notification),
      },
      ...(notification.action ? [{
        label: notification.action.label,
        icon: <ExternalLink className="h-4 w-4" />,
        onClick: () => handleNotificationClick(notification),
      }] : []),
      {
        label: 'Eliminar',
        icon: <Trash2 className="h-4 w-4" />,
        onClick: () => setDeleteTarget(notification),
        variant: 'danger' as const,
      },
    ]} />
  );

  return (
    <PageContainer>
      <PageBody>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Centro de <span className="text-accent-500">Notificaciones</span></h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">Historial de alertas, avisos del sistema y publicaciones.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <CountBadge count={unreadCount} label="sin leer" />
            {canManageNotifications && (
              <HeaderButton onClick={() => setPublishOpen(true)} icon={<Send className="w-4 h-4" />}>
                Publicar
              </HeaderButton>
            )}
            <HeaderButton
              variant="secondary"
              onClick={markAllAsRead}
              disabled={unreadCount === 0}
              icon={<CheckCheck className="w-4 h-4" />}
            >
              Marcar todo leído
            </HeaderButton>
            <HeaderButton
              variant="ghost"
              icon={<Trash2 className="w-4 h-4" />}
              onClick={() => setDeleteTarget('all')}
              disabled={notifications.length === 0}
            >
              Borrar historial
            </HeaderButton>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900/95">
          <div className="border-b border-slate-200 px-4 pt-4 dark:border-slate-700 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800 sm:inline-flex" role="tablist" aria-label="Historial de notificaciones">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'recent'}
                  onClick={() => { setActiveTab('recent'); resetPage(); }}
                  className={`rounded-lg px-4 py-2 text-sm font-bold transition-all ${activeTab === 'recent' ? 'bg-white text-accent-600 shadow-sm dark:bg-slate-700 dark:text-accent-400' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'}`}
                >
                  Recientes <span className="ml-1 opacity-70">{recentNotifications.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'all'}
                  onClick={() => { setActiveTab('all'); resetPage(); }}
                  className={`rounded-lg px-4 py-2 text-sm font-bold transition-all ${activeTab === 'all' ? 'bg-white text-accent-600 shadow-sm dark:bg-slate-700 dark:text-accent-400' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'}`}
                >
                  Todas <span className="ml-1 opacity-70">{notifications.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'preferences'}
                  onClick={() => setActiveTab('preferences')}
                  className={`rounded-lg px-4 py-2 text-sm font-bold transition-all ${activeTab === 'preferences' ? 'bg-white text-accent-600 shadow-sm dark:bg-slate-700 dark:text-accent-400' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'}`}
                >
                  <span className="inline-flex items-center gap-1.5"><Settings2 className="h-3.5 w-3.5" /> Preferencias</span>
                </button>
              </div>
              <p className={`${LIST_SECONDARY} pb-2`}>
                {activeTab === 'recent' ? 'Alertas de los últimos 7 días' : 'Historial completo de alertas'}
              </p>
            </div>
          </div>

          {activeTab === 'preferences' ? (
            <NotificationPreferencesPanel />
          ) : (
          <>
          <div className="grid gap-3 border-b border-slate-200 p-4 dark:border-slate-700 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_12rem_12rem_12rem_12rem] sm:p-6">
            <SearchBar
              value={searchTerm}
              onChange={(event) => { setSearchTerm(event.target.value); resetPage(); }}
              onClear={() => { setSearchTerm(''); resetPage(); }}
              placeholder="Buscar por título o mensaje..."
            />
            <Dropdown
              value={filterStatus}
              onChange={(value) => { setFilterStatus(value); resetPage(); }}
              className="w-full"
              options={[
                { value: 'all', label: 'Todos los estados', icon: ListFilter },
                { value: 'unread', label: 'No leídas', icon: Mail },
                { value: 'read', label: 'Leídas', icon: MailOpen },
              ]}
            />
            <Dropdown
              value={filterType}
              onChange={(value) => { setFilterType(value); resetPage(); }}
              className="w-full"
              options={[
                { value: 'all', label: 'Todos los tipos', icon: ListFilter },
                { value: 'info', label: 'Información', icon: Info },
                { value: 'success', label: 'Éxito', icon: CheckCircle2 },
                { value: 'warning', label: 'Advertencia', icon: AlertTriangle },
                { value: 'error', label: 'Error', icon: XCircle },
              ]}
            />
            <Dropdown
              value={filterCategory}
              onChange={(value) => { setFilterCategory(value); resetPage(); }}
              className="w-full"
              options={[
                { value: 'all', label: 'Todas las categorías', icon: ListFilter },
                ...categories.map((category) => ({ value: category, label: category, icon: Info })),
              ]}
            />
            <Dropdown
              value={filterScope}
              onChange={(value) => { setFilterScope(value); resetPage(); }}
              className="w-full"
              options={[
                { value: 'all', label: 'Todos los alcances', icon: ListFilter },
                { value: 'user', label: 'Para mí', icon: Mail },
                { value: 'organization', label: 'Organización', icon: CheckCheck },
              ]}
            />
          </div>

          {pageNotifications.length > 0 ? (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700">
                      <th className={LIST_HEADER}>Notificación</th>
                      <th className={LIST_HEADER}>Tipo</th>
                      <th className={LIST_HEADER}>Fecha</th>
                      <th className={`${LIST_HEADER} text-right`}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageNotifications.map((notification) => (
                      <tr
                        key={notification.id}
                        tabIndex={0}
                        onClick={() => handleNotificationClick(notification)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleNotificationClick(notification);
                          }
                        }}
                        className={`cursor-pointer border-b border-slate-100 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-white/5 ${!notification.read ? 'bg-sky-500/5 dark:bg-sky-500/5' : ''}`}
                      >
                        <td className="max-w-xl px-6 py-4">
                          <div className="flex items-start gap-3">
                            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${typeStyles[notification.type].icon}`}>
                              {renderTypeIcon(notification.type)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className={`${LIST_PRIMARY} truncate`}>{notification.title}</p>
                                {!notification.read && <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500" aria-label="No leída" />}
                              </div>
                              <p className={`${LIST_SECONDARY} mt-1 leading-relaxed`}>{notification.message}</p>
                              {notification.action && (
                                <button
                                  type="button"
                                  onClick={(event) => { event.stopPropagation(); handleNotificationClick(notification); }}
                                  className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-accent-600 hover:text-accent-700 dark:text-accent-400"
                                >
                                  {notification.action.label}
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${typeStyles[notification.type].badge}`}>
                            {typeLabels[notification.type]}
                          </span>
                          <p className={`${LIST_SECONDARY} mt-2`}>{notification.read ? 'Leída' : 'No leída'} · {notification.category}</p>
                        </td>
                        <td className={`${LIST_CELL} whitespace-nowrap px-6 py-4 text-slate-500 dark:text-slate-400`}>
                          {formatTimestamp(notification.timestamp)}
                        </td>
                        <td className="px-6 py-4 text-right">{renderActions(notification)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 p-4 md:hidden">
                {pageNotifications.map((notification) => (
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
                    className={`rounded-xl border p-4 transition-colors ${!notification.read ? 'border-sky-300 bg-sky-50/60 dark:border-sky-500/30 dark:bg-sky-500/5' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/50'}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${typeStyles[notification.type].icon}`}>
                        {renderTypeIcon(notification.type)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-2">
                          <p className={`${LIST_PRIMARY} min-w-0 flex-1`}>{notification.title}</p>
                          {renderActions(notification)}
                        </div>
                        <p className={`${LIST_SECONDARY} mt-2 leading-relaxed`}>{notification.message}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-2 py-1 text-xs font-bold ${typeStyles[notification.type].badge}`}>
                            {typeLabels[notification.type]}
                          </span>
                          <span className={`${LIST_SECONDARY}`}>{notification.read ? 'Leída' : 'No leída'} · {notification.category}</span>
                        </div>
                        <p className={`${LIST_SECONDARY} mt-3`}>{formatTimestamp(notification.timestamp)}</p>
                        {notification.action && (
                          <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); handleNotificationClick(notification); }}
                            className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-accent-600 hover:text-accent-700 dark:text-accent-400"
                          >
                            {notification.action.label}
                            <ExternalLink className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex min-h-72 flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
                <Inbox className="h-8 w-8 text-slate-400" />
              </div>
              <h3 className={LIST_PRIMARY}>{notifications.length === 0 ? 'Todavía no tienes notificaciones' : 'No hay coincidencias'}</h3>
              <p className={`${LIST_SECONDARY} mt-2 max-w-sm`}>
                {notifications.length === 0
                  ? 'Cuando ocurra una alerta, la encontrarás aquí y permanecerá en tu historial.'
                  : 'Prueba con otra búsqueda o cambia los filtros seleccionados.'}
              </p>
              {notifications.length > 0 && (
                <HeaderButton className="mt-5" onClick={clearFilters}>Limpiar filtros</HeaderButton>
              )}
            </div>
          )}

          {filteredNotifications.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-4 dark:border-slate-700 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className={`${LIST_SECONDARY}`}>
                Mostrando {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredNotifications.length)} de {filteredNotifications.length}
              </p>
              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <span className={`${LIST_SECONDARY}`}>Página {currentPage} de {totalPages}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => page - 1)}
                    disabled={currentPage === 1}
                    className="rounded-lg p-2 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800"
                    aria-label="Página anterior"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => page + 1)}
                    disabled={currentPage === totalPages}
                    className="rounded-lg p-2 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800"
                    aria-label="Página siguiente"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
          </>
          )}
        </div>
      </PageBody>

      {canManageNotifications && (
        <Modal
          open={publishOpen}
          onClose={closePublishModal}
          title="Publicar notificación"
          subtitle="Envía una alerta segmentada a miembros de tu organización"
          icon={<Send className="h-5 w-5 text-accent-500" />}
          size="full"
          decorated={false}
          footer={
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <HeaderButton type="button" onClick={closePublishModal} disabled={publishing}>
                Cancelar
              </HeaderButton>
              <HeaderButton
                variant="primary"
                type="submit"
                form="publish-notification-form"
                icon={publishing ? <Loader size="xs" /> : <Send className="h-4 w-4" />}
                disabled={publishing}
              >
                {publishing ? 'Publicando...' : 'Publicar notificación'}
              </HeaderButton>
            </div>
          }
        >
          <form
            id="publish-notification-form"
            onSubmit={handlePublish}
            noValidate
            className="space-y-6"
            aria-busy={publishing}
          >
            {publishError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                {publishError}
              </div>
            )}

            <section className="space-y-4" aria-labelledby="publish-content-title">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-accent-500" />
                <h4 id="publish-content-title" className="font-bold text-slate-900 dark:text-white">Contenido</h4>
              </div>
              <div>
                <label htmlFor="publish-title" className={labelClassName}>Título <span aria-hidden="true" className="text-rose-500">*</span></label>
                <input
                  ref={titleInputRef}
                  id="publish-title"
                  data-autofocus
                  type="text"
                  value={publishForm.title}
                  onChange={(event) => updatePublishField('title', event.target.value)}
                  maxLength={200}
                  required
                  disabled={publishing}
                  aria-invalid={Boolean(publishErrors.title)}
                  aria-describedby={publishErrors.title ? 'publish-title-error' : 'publish-title-help'}
                  className={`${inputClassName} mt-1.5`}
                  placeholder="Ej. Mantenimiento programado"
                />
                {publishErrors.title
                  ? <p id="publish-title-error" className={errorClassName}>{publishErrors.title}</p>
                  : <p id="publish-title-help" className={helpClassName}>Máximo 200 caracteres.</p>}
              </div>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="publish-message" className={labelClassName}>Mensaje <span aria-hidden="true" className="text-rose-500">*</span></label>
                  <span className={LIST_SECONDARY}>{publishForm.message.length}/4000</span>
                </div>
                <textarea
                  id="publish-message"
                  value={publishForm.message}
                  onChange={(event) => updatePublishField('message', event.target.value)}
                  maxLength={4000}
                  rows={5}
                  required
                  disabled={publishing}
                  aria-invalid={Boolean(publishErrors.message)}
                  aria-describedby={publishErrors.message ? 'publish-message-error' : undefined}
                  className={`${inputClassName} mt-1.5 resize-y`}
                  placeholder="Explica con claridad qué ha ocurrido y qué deben saber los destinatarios."
                />
                {publishErrors.message && <p id="publish-message-error" className={errorClassName}>{publishErrors.message}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="publish-severity" className={labelClassName}>Severidad <span aria-hidden="true" className="text-rose-500">*</span></label>
                  <select
                    id="publish-severity"
                    value={publishForm.severity}
                    onChange={(event) => updatePublishField('severity', event.target.value as NotificationKind)}
                    required
                    disabled={publishing}
                    className={`${inputClassName} mt-1.5`}
                  >
                    {severityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="publish-category" className={labelClassName}>Categoría <span aria-hidden="true" className="text-rose-500">*</span></label>
                  <input
                    id="publish-category"
                    type="text"
                    value={publishForm.category}
                    onChange={(event) => updatePublishField('category', event.target.value)}
                    maxLength={100}
                    required
                    disabled={publishing}
                    aria-invalid={Boolean(publishErrors.category)}
                    aria-describedby={publishErrors.category ? 'publish-category-error' : 'publish-category-help'}
                    className={`${inputClassName} mt-1.5`}
                    placeholder="general"
                  />
                  {publishErrors.category
                    ? <p id="publish-category-error" className={errorClassName}>{publishErrors.category}</p>
                    : <p id="publish-category-help" className={helpClassName}>Máximo 100 caracteres.</p>}
                </div>
              </div>
            </section>

            <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-700" aria-labelledby="publish-delivery-title">
              <div className="flex items-center gap-2">
                <Clock3 className="h-4 w-4 text-accent-500" />
                <h4 id="publish-delivery-title" className="font-bold text-slate-900 dark:text-white">Entrega</h4>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="publish-scope" className={labelClassName}>Alcance <span aria-hidden="true" className="text-rose-500">*</span></label>
                  <select
                    id="publish-scope"
                    value={publishForm.scope}
                    onChange={(event) => updatePublishField('scope', event.target.value as PublishFormState['scope'])}
                    required
                    disabled={publishing}
                    aria-describedby="publish-scope-help"
                    className={`${inputClassName} mt-1.5`}
                  >
                    <option value="user">Usuario</option>
                    <option value="organization">Organización</option>
                  </select>
                  <p id="publish-scope-help" className={helpClassName}>El alcance se guarda como metadato; los destinatarios los determina la audiencia.</p>
                </div>
                <div>
                  <label htmlFor="publish-expires-at" className={labelClassName}>Expiración <span className={`${LIST_SECONDARY} font-normal`}>(opcional)</span></label>
                  <input
                    id="publish-expires-at"
                    type="datetime-local"
                    value={publishForm.expiresAt}
                    min={toLocalDateTimeValue(new Date())}
                    onChange={(event) => updatePublishField('expiresAt', event.target.value)}
                    disabled={publishing}
                    aria-invalid={Boolean(publishErrors.expiresAt)}
                    aria-describedby={publishErrors.expiresAt ? 'publish-expires-error' : 'publish-expires-help'}
                    className={`${inputClassName} mt-1.5`}
                  />
                  {publishErrors.expiresAt
                    ? <p id="publish-expires-error" className={errorClassName}>{publishErrors.expiresAt}</p>
                    : <p id="publish-expires-help" className={helpClassName}>La notificación se ocultará después de esta fecha y hora.</p>}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={publishForm.actionEnabled}
                    onChange={(event) => updatePublishField('actionEnabled', event.target.checked)}
                    disabled={publishing}
                    className={`${checkboxClassName} mt-0.5`}
                  />
                  <span>
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                      <Link2 className="h-4 w-4 text-accent-500" /> Añadir acción interna
                    </span>
                    <span className={`${helpClassName} block`}>Muestra un botón que lleva a una ruta de esta aplicación.</span>
                  </span>
                </label>
                {publishForm.actionEnabled && (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="publish-action-label" className={labelClassName}>Texto del botón <span aria-hidden="true" className="text-rose-500">*</span></label>
                      <input
                        id="publish-action-label"
                        type="text"
                        value={publishForm.actionLabel}
                        onChange={(event) => updatePublishField('actionLabel', event.target.value)}
                        required
                        disabled={publishing}
                        aria-invalid={Boolean(publishErrors.actionLabel)}
                        aria-describedby={publishErrors.actionLabel ? 'publish-action-label-error' : undefined}
                        className={`${inputClassName} mt-1.5`}
                        placeholder="Ver conversaciones"
                      />
                      {publishErrors.actionLabel && <p id="publish-action-label-error" className={errorClassName}>{publishErrors.actionLabel}</p>}
                    </div>
                    <div>
                      <label htmlFor="publish-action-path" className={labelClassName}>Ruta interna <span aria-hidden="true" className="text-rose-500">*</span></label>
                      <input
                        id="publish-action-path"
                        type="text"
                        value={publishForm.actionPath}
                        onChange={(event) => updatePublishField('actionPath', event.target.value)}
                        required
                        disabled={publishing}
                        aria-invalid={Boolean(publishErrors.actionPath)}
                        aria-describedby={publishErrors.actionPath ? 'publish-action-path-error' : 'publish-action-path-help'}
                        className={`${inputClassName} mt-1.5`}
                        placeholder="/conversations"
                      />
                      {publishErrors.actionPath
                        ? <p id="publish-action-path-error" className={errorClassName}>{publishErrors.actionPath}</p>
                        : <p id="publish-action-path-help" className={helpClassName}>Debe empezar por /; no se permiten URLs externas.</p>}
                    </div>
                  </div>
                )}
              </div>
            </section>

            <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-700" aria-labelledby="publish-audience-title">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-accent-500" />
                  <div>
                    <h4 id="publish-audience-title" className="font-bold text-slate-900 dark:text-white">Audiencia</h4>
                    <p className={helpClassName}>Sólo se incluyen miembros activos de la organización.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearAudience}
                  disabled={publishing || (!publishForm.userIdsText && !publishForm.roles.length && !publishForm.permissions.length && !publishForm.plans.length && !publishForm.features.length)}
                  className="text-sm font-bold text-accent-600 hover:text-accent-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-accent-400"
                >
                  Limpiar audiencia
                </button>
              </div>

              <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-relaxed text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
                <p className="font-bold">Cómo se combinan los filtros</p>
                <p className="mt-1">
                  Los grupos seleccionados se combinan entre sí con AND. Dentro de IDs, roles, permisos y planes basta con cumplir uno de los valores; en beneficios deben cumplirse todos. Plan y beneficios se evalúan sobre la organización, no sobre cada usuario.
                </p>
                <p className="mt-1">Si dejas todos los grupos vacíos, la audiencia serán todos los miembros activos.</p>
              </div>

              <div>
                <label htmlFor="publish-user-ids" className={labelClassName}>IDs de usuarios específicos</label>
                <textarea
                  id="publish-user-ids"
                  value={publishForm.userIdsText}
                  onChange={(event) => updatePublishField('userIdsText', event.target.value)}
                  rows={3}
                  disabled={publishing}
                  aria-invalid={Boolean(publishErrors.userIds)}
                  aria-describedby={publishErrors.userIds ? 'publish-user-ids-error' : 'publish-user-ids-help'}
                  className={`${inputClassName} mt-1.5 resize-y font-mono text-xs`}
                  placeholder="Pega uno o más UUID separados por comas o saltos de línea"
                />
                {publishErrors.userIds
                  ? <p id="publish-user-ids-error" className={errorClassName}>{publishErrors.userIds}</p>
                  : <p id="publish-user-ids-help" className={helpClassName}>Opcional · Máximo 200 UUID. Los miembros que no coincidan quedarán excluidos.</p>}
              </div>

              <AudienceCheckboxGroup
                legend="Roles"
                description="Basta con que el miembro tenga uno de los roles seleccionados."
                options={roleOptions}
                selected={publishForm.roles}
                onToggle={(value) => toggleAudienceValue('roles', value)}
                disabled={publishing}
              />
              <AudienceCheckboxGroup
                legend="Permisos"
                description="Basta con que el miembro tenga uno de los permisos seleccionados."
                options={permissionOptions.map((value) => ({ value, label: value }))}
                selected={publishForm.permissions}
                onToggle={(value) => toggleAudienceValue('permissions', value)}
                disabled={publishing}
              />
              <AudienceCheckboxGroup
                legend="Planes"
                description="Basta con que el plan actual de la organización coincida con uno de los seleccionados."
                options={planOptions}
                selected={publishForm.plans}
                onToggle={(value) => toggleAudienceValue('plans', value)}
                disabled={publishing}
              />
              <AudienceCheckboxGroup
                legend="Beneficios"
                description="La organización debe tener todos los beneficios seleccionados."
                options={featureOptions}
                selected={publishForm.features}
                onToggle={(value) => toggleAudienceValue('features', value)}
                disabled={publishing}
              />
            </section>
          </form>
        </Modal>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={deleteTarget === 'all' ? 'Borrar historial' : 'Eliminar notificación'}
        message={deleteTarget === 'all'
          ? 'Se eliminarán todas las notificaciones de tu historial. Esta acción no se puede deshacer.'
          : 'La notificación se eliminará de tu historial. Esta acción no se puede deshacer.'}
        confirmText={deleteTarget === 'all' ? 'Borrar todo' : 'Eliminar'}
        variant="danger"
      />
    </PageContainer>
  );
};
