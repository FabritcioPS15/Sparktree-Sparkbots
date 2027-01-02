import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { useState, useEffect, useDeferredValue } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, UserCheck, Cpu, Eye, Trash2, UserPlus, User, UserX, ListFilter, MessageCircle, Camera, Music2, Send, FileSpreadsheet, Workflow } from 'lucide-react';
import { Loader } from '../../../components/ui/Loader';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger } from 'react-icons/fa';
import { SiTiktok } from 'react-icons/si';
import { Mail } from 'lucide-react';
import { getContacts, getContactsPage, deleteUser, deleteUsersBulk, createCrmClient, updateCrmClient, getTeamUsers, assignAgentToConversation, getLeads, getCrmClients, createCrmDeal, getConversations } from '../../../services/api';
import { ClientConversationModal } from '../components/ClientConversationModal';
import { ClientProfileModal } from '../components/ClientProfileModal';
import { ClientCsvImportModal } from '../components/ClientCsvImportModal';
import { ClientImportRow } from '../utils/clientCsvImport';
import { localDealScope, addLocalDeal } from '../utils/localDeals';
import { formatPhoneNumber } from '../../../utils/phone';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ResponsiveList, ResponsiveColumn } from '../../../components/ui/ResponsiveList';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Dropdown } from '../../../components/ui/Dropdown';
import { CollectionToolbar, useCollectionView } from '../../../components/ui/CollectionToolbar';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { Modal } from '../../../components/ui/Modal';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { TableCard } from '../../../components/ui/TableCard';
import { ErrorState } from '../../../components/ui/ErrorState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useAuth } from '../../../contexts/AuthContext';
import { queryKeys, tenantKey } from '../../../services/queryKeys';
import { usePermissions } from '../../../hooks/usePermissions';
import { Tooltip } from '../../../components/ui/Tooltip';

// Extrae el teléfono real de un contacto (el phone_number puede venir truncado).
const getUserPhone = (user: any): string => {
  let phone = user?.phone_number;
  if (!phone || phone.length > 15) {
    const attrs = user?.custom_attributes;
    if (attrs) {
      phone = attrs.real_phone_number || attrs.whatsapp_jid || attrs.whatsapp_number || attrs.phone || attrs.phoneNumber;
    }
  }
  return phone || user?.phone_number || '';
};

const last9Digits = (value?: string) => (value || '').replace(/\D/g, '').slice(-9);

// Normaliza un contacto crudo de /contacts/paged con la misma forma que
// produce getContacts() (sin conversation_id ni whatsapp_line_number, que
// se resuelven por otras vías en la vista).
const normalizePagedContact = (c: any) => {
  const phoneNumber = c.phone_number || '';
  return {
    ...c,
    id: c.id,
    conversation_id: null,
    phone_number: phoneNumber || 'Desconocido',
    profile_name: c.profile_name || phoneNumber || 'Sin nombre',
    profile_picture: c.profile_picture || null,
    platform_type: c.platform_type || 'whatsapp',
    bot_state: c.bot_state || 'main_menu',
    assigned_to: c.assigned_to || null,
    assigned_agent: c.assigned_agent || null,
    last_active_at: c.last_active_at,
    whatsapp_line_number: '',
    custom_attributes: {
      ...(c.custom_attributes || {}),
      whatsapp_jid: phoneNumber,
      real_phone_number: phoneNumber,
    },
  };
};


// Dropdown de 3 Puntos para las acciones del cliente
const ClientActionsDropdown = ({
  onViewProfile,
  onViewChat,
  onAssignAgent,
  onEdit,
  onDelete,
}: {
  onViewProfile: () => void;
  onViewChat: () => void;
  onAssignAgent: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) => {
  const { can } = usePermissions();
  return <KebabMenu actions={[
    { label: 'Ver perfil', icon: <User className="h-4 w-4" />, onClick: onViewProfile },
    { label: 'Ver conversación', icon: <Eye className="h-4 w-4" />, onClick: onViewChat },
    ...(can('conversations.assign') ? [{ label: 'Asignar agente', icon: <UserCheck className="h-4 w-4" />, onClick: onAssignAgent }] : []),
    ...(can('contacts.update') ? [{ label: 'Editar cliente', icon: <User className="h-4 w-4" />, onClick: onEdit }] : []),
    ...(can('contacts.delete') ? [{ label: 'Eliminar cliente', icon: <Trash2 className="h-4 w-4" />, onClick: onDelete, variant: 'danger' as const }] : []),
  ]} />;
};

export const Clients = ({ defaultTab }: { defaultTab?: 'clients' | 'potentials' } = {}) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { addNotification } = useNotifications();
  const { organizationId, user: sessionUser } = useAuth();
  const dealScope = localDealScope(organizationId, sessionUser?.id);
  const { can } = usePermissions();
  const canCreateContacts = can('contacts.create');
  const canDeleteContacts = can('contacts.delete');
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('search') || '');

  useEffect(() => {
    const s = searchParams.get('search');
    if (s !== null) setSearchTerm(s);
  }, [searchParams]);
  const view = useCollectionView('clients');
  const [currentPage, setCurrentPage] = useState(1);
  const [order, setOrder] = useState<'recent' | 'oldest' | 'name_asc' | 'name_desc'>('recent');
  const [activeTab, setActiveTab] = useState<'clients' | 'potentials'>(defaultTab || 'clients');

  useEffect(() => {
    setActiveTab(location.pathname === '/clients/potentials' ? 'potentials' : 'clients');
  }, [location.pathname]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);

  // Filtros
  const [filterChannel, setFilterChannel] = useState('all');
  const [filterAgent] = useState('all');
  const [filterState, setFilterState] = useState('all');

  // Modales
  const [confirmDelete, setConfirmDelete] = useState<{ id: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);

  // Modal de Asignar Agente
  const [assignModalUser, setAssignModalUser] = useState<any>(null);
  const [selectedAgentForAssign, setSelectedAgentForAssign] = useState('');
  const [assigningAgent, setAssigningAgent] = useState(false);

  // Popup de chat del cliente (vista previa + agregar al pipeline)
  const [chatPopupUser, setChatPopupUser] = useState<any>(null);
  const [profileUser, setProfileUser] = useState<any>(null);

  const itemsPerPage = 8;

  // V6 — paginación híbrida:
  //  - Vista por defecto (pestaña Clientes, sin filtros de canal/agente/
  //    estado): el servidor pagina y busca (GET /contacts/paged), así no se
  //    descarga la colección completa.
  //  - Con filtros de canal/agente/estado o en la pestaña Potenciales: se
  //    mantiene la carga completa + filtrado en cliente, porque detectChannel
  //    y las agrupaciones de bot_state no son portables a SQL sin perder
  //    corrección. La caché de React Query evita repetirla en cada visita.
  const deferredSearch = useDeferredValue(searchTerm.trim());
  const serverPaging =
    activeTab === 'clients' &&
    filterChannel === 'all' &&
    filterAgent === 'all' &&
    filterState === 'all';

  const pageQuery = useQuery({
    queryKey: queryKeys.crm.clientsPage(organizationId, {
      offset: (Math.max(currentPage, 1) - 1) * itemsPerPage,
      search: deferredSearch,
      sort: order,
    }),
    queryFn: () => getContactsPage({
      limit: itemsPerPage,
      offset: (Math.max(currentPage, 1) - 1) * itemsPerPage,
      search: deferredSearch || undefined,
      sort: order,
    }),
    enabled: !!organizationId && serverPaging,
    staleTime: 30_000,
    keepPreviousData: true,
    retry: 1,
  });

  // Colección completa: solo cuando hace falta (filtros cliente o Potenciales).
  const fullQuery = useQuery({
    queryKey: queryKeys.crm.clients(organizationId),
    queryFn: async () => {
      const [contacts, leads] = await Promise.all([
        getContacts(),
        getLeads().catch(() => []),
      ]);
      return {
        users: Array.isArray(contacts) ? contacts : [],
        potentialLeads: Array.isArray(leads) ? leads : [],
      };
    },
    enabled: !!organizationId && !serverPaging,
    staleTime: 60_000,
    retry: 1,
  });

  // Conversaciones para el popup de chat: colección acotada (default 50).
  // Solo se descarga cuando un modal las necesita (evita traer toda la
  // bandeja en la carga inicial de la página).
  const conversationsQuery = useQuery({
    queryKey: queryKeys.conversations.list(organizationId, 'clients-directory'),
    queryFn: () => getConversations().catch(() => []),
    enabled: !!organizationId && !!chatPopupUser,
    staleTime: 60_000,
  });

  const agentsQuery = useQuery({
    queryKey: queryKeys.users.team(organizationId),
    queryFn: async () => (await getTeamUsers()) || [],
    enabled: !!organizationId,
    staleTime: 60_000,
    retry: 1,
  });

  const users = serverPaging
    ? (pageQuery.data?.items ?? []).map(normalizePagedContact)
    : (fullQuery.data?.users ?? []);
  const potentialLeads = fullQuery.data?.potentialLeads ?? [];
  const allConversations = conversationsQuery.data ?? [];
  const systemAgents = agentsQuery.data ?? [];
  const serverTotal = pageQuery.data?.total ?? 0;
  const loading = serverPaging ? pageQuery.isLoading : fullQuery.isLoading;
  const loadError = serverPaging ? pageQuery.isError : fullQuery.isError;

  // V6 — invalidación de las tres cachés relacionadas con el directorio.
  const refreshClients = () => {
    void queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'crm') });
    void queryClient.invalidateQueries({ queryKey: queryKeys.crm.clients(organizationId) });
    void queryClient.invalidateQueries({
      queryKey: tenantKey(organizationId, 'crm', 'clients-page'),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.conversations.list(organizationId, 'clients-directory'),
    });
  };
  const fetchClients = refreshClients;
  const fetchAgents = () => { void agentsQuery.refetch(); };

  // V6 — al cambiar búsqueda, orden o filtros la página vuelve a la primera.
  useEffect(() => {
    setCurrentPage(1);
  }, [deferredSearch, order, filterChannel, filterAgent, filterState, activeTab]);

  // V6 — si el total del servidor encoge, la página actual no puede quedar vacía.
  useEffect(() => {
    if (!serverPaging || !pageQuery.data) return;
    const tp = Math.max(1, Math.ceil(pageQuery.data.total / itemsPerPage));
    if (currentPage > tp) setCurrentPage(tp);
  }, [serverPaging, pageQuery.data, currentPage]);

  const handleCsvImport = async (
    rows: ClientImportRow[],
    onProgress: (percent: number) => void,
  ) => {
    const failures: { rowNumber: number; message: string }[] = [];
    let created = 0;
    let processed = 0;
    const batchSize = 5;
    for (let start = 0; start < rows.length; start += batchSize) {
      const batch = rows.slice(start, start + batchSize);
      const outcomes = await Promise.all(batch.map(async (row) => {
        try {
          await createCrmClient(row.values);
          return { rowNumber: row.rowNumber };
        } catch (error: any) {
          return { rowNumber: row.rowNumber, message: error?.response?.data?.error || 'No se pudo crear el cliente.' };
        }
      }));
      outcomes.forEach((outcome) => {
        processed += 1;
        if (outcome.message !== undefined) failures.push({ rowNumber: outcome.rowNumber, message: outcome.message });
        else created += 1;
      });
      onProgress(Math.round((processed / rows.length) * 100));
    }

    if (created > 0) {
      void queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'crm') });
      void queryClient.invalidateQueries({ queryKey: queryKeys.crm.clients(organizationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.crm(organizationId) });
    }
    return { created, failures };
  };

  const handleDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteUser(confirmDelete.id);
      refreshClients();
      setSelectedIds(prev => {
        const next = new Set(prev);
        next.delete(confirmDelete.id);
        return next;
      });
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cliente eliminado', message: 'El cliente ha sido eliminado exitosamente.' });
    } catch (err) {
      console.error('Error deleting user:', err);
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo eliminar el cliente. Vuelve a intentarlo.' });
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  };

  const handleBulkDelete = async () => {
    if (!selectedIds.size || deleting) return;
    setDeleting(true);
    try {
      await deleteUsersBulk(Array.from(selectedIds));
      refreshClients();
      setSelectedIds(new Set());
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Eliminación masiva', message: 'Los clientes seleccionados han sido eliminados.' });
    } catch (err) {
      console.error('Error deleting users bulk:', err);
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'Error al eliminar masivamente. Algunos clientes podrían no haberse borrado.' });
    } finally {
      setDeleting(false);
      setConfirmBulkDelete(false);
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const phone = (form.elements.namedItem('phone') as HTMLInputElement).value.trim();
    const name = (form.elements.namedItem('name') as HTMLInputElement).value.trim() || 'Sin nombre';
    const email = (form.elements.namedItem('email') as HTMLInputElement)?.value.trim() || '';

    if (!phone || creating) return;

    setCreating(true);
    try {
      if (editingUser) {
        await updateCrmClient(editingUser.id, { name, email, phone, company: '', status: editingUser.status || 'lead', source: 'manual', notes: '' });
        addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cliente actualizado', message: `Se ha actualizado ${name}` });
      } else {
        await createCrmClient({ name, email, phone, company: '', status: 'lead', source: 'manual', notes: '' });
        addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cliente creado', message: `Se ha creado ${name}` });
      }
      setShowCreateModal(false);
      setEditingUser(null);
      fetchClients();
    } catch (err: any) {
      console.error('Error saving client:', err);
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: err.response?.data?.error || 'No se pudo guardar el cliente.' });
    } finally {
      setCreating(false);
    }
  };

  const handleEditUser = (user: any) => {
    setEditingUser(user);
    setShowCreateModal(true);
  };

  const handleAssignAgent = async () => {
    if (!assignModalUser || !selectedAgentForAssign) return;
    const conversationId = assignModalUser.conversation_id || assignModalUser.id;
    setAssigningAgent(true);
    try {
      await assignAgentToConversation(conversationId, selectedAgentForAssign);
      const agent = systemAgents.find(a => a.id === selectedAgentForAssign);
      addNotification({
        scope: 'user', category: 'general',
        type: 'success',
        title: 'Agente asignado',
        message: `Se asignó el agente ${agent?.name || ''} al cliente.`
      });
      setAssignModalUser(null);
      fetchClients();
    } catch (err: any) {
      console.error('Error assigning agent:', err);
      addNotification({
        scope: 'user', category: 'general',
        type: 'error',
        title: 'Error',
        message: err.response?.data?.error || 'No se pudo asignar el agente.'
      });
    } finally {
      setAssigningAgent(false);
    }
  };

  // Conversaciones reales del contacto (getConversations expone contactId.id).
  const convsForUser = (user: any): any[] => {
    if (!user) return [];
    const matched = allConversations.filter((conv: any) => {
      const cid = conv?.contactId?.id || conv?.contactId?._id || conv?.contact_id;
      return cid === user.id;
    });
    if (matched.length > 0) return matched;
    // Fallback: el contacto tiene conversation_id pero la lista no cargó
    if (user.conversation_id) {
      return [{
        id: user.conversation_id,
        channel: detectChannel(user) || 'whatsapp',
        lastMessageAt: user.last_active_at || user.created_at,
        contactId: { id: user.id, phoneNumber: getUserPhone(user), name: user.profile_name },
      }];
    }
    return [];
  };

  // Abre el popup de chat del cliente en lugar de navegar directo
  const viewUserChat = (user: any) => setChatPopupUser(user);

  // Crea un deal en el pipeline para el cliente del popup.
  // Si el contacto no existe como crm_client, lo da de alta primero.
  const handleAddUserToPipeline = async (dealData: { name: string; value: number; stage: string; probability: number }) => {
    const user = chatPopupUser;
    if (!user) throw new Error('No hay cliente seleccionado');
    const phone = getUserPhone(user);
    const name = user.profile_name || 'Sin nombre';

    let clientId = '';
    const key = last9Digits(phone);
    if (key) {
      try {
        const crmClients = await getCrmClients();
        const list = Array.isArray(crmClients) ? crmClients : (crmClients as any)?.clients || [];
        const existing = list.find((c: any) => last9Digits(c.phone) === key);
        if (existing?.id) clientId = existing.id;
      } catch { /* si falla la búsqueda, se crea uno nuevo */ }
    }
    if (!clientId) {
      const created = await createCrmClient({ name, phone, source: 'whatsapp' });
      clientId = created?.id || '';
    }
    if (!clientId) throw new Error('No se pudo registrar el cliente en el CRM');

    try {
      await createCrmDeal({ ...dealData, client_id: clientId });
      void queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'crm') });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.crm(organizationId) });
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Deal creado', message: `"${dealData.name}" fue agregado al pipeline.` });
    } catch {
      addLocalDeal(dealScope, {
        ...dealData,
        client_id: clientId,
        crm_clients: { name, phone },
      });
      addNotification({ scope: 'user', category: 'general', type: 'warning', title: 'Guardado local', message: 'El servidor no respondió; el deal quedó guardado en este navegador.' });
    }
  };

  const toggleSelect = (id: string, selected: boolean) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (selected) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const detectChannel = (user: any) => {
    let channel = null;

    if (user.platform_type) channel = user.platform_type;
    if (!channel && user.channels && Object.keys(user.channels).length > 0) channel = Object.keys(user.channels)[0];
    if (!channel && user.channel) channel = user.channel;
    if (!channel && user.source) channel = user.source;
    if (!channel && user.platform) channel = user.platform;
    if (!channel && user.lastChannel) channel = user.lastChannel;
    if (!channel && user.conversationChannel) channel = user.conversationChannel;
    if (!channel && user.origin) channel = user.origin;

    if (!channel) return '';

    const normalizedChannel = String(channel).toLowerCase().trim();
    const channelMapping: Record<string, string> = {
      'whatsapp': 'whatsapp',
      'whatsapp_cloud': 'whatsapp',
      'wa': 'whatsapp',
      'wsp': 'whatsapp',
      'instagram': 'instagram',
      'ig': 'instagram',
      'tiktok': 'tiktok',
      'telegram': 'telegram',
      'tg': 'telegram',
      'messenger': 'messenger',
      'facebook_messenger': 'messenger',
      'fb': 'messenger',
      'facebook': 'messenger',
      'email': 'email',
      'mail': 'email',
      'correo': 'email'
    };
    return channelMapping[normalizedChannel] || normalizedChannel;
  };

  // En modo servidor la página ya viene filtrada/ordenada por el backend.
  const filteredUsers = serverPaging ? users : (users || []).filter(user => {
    const term = (searchTerm || '').trim().toLowerCase();
    const matchesSearch = !term ||
      (user.phone_number && String(user.phone_number).toLowerCase().includes(term)) ||
      (user.profile_name && String(user.profile_name).toLowerCase().includes(term)) ||
      (user.assigned_agent?.name && String(user.assigned_agent.name).toLowerCase().includes(term));

    const matchesChannel = filterChannel === 'all' || detectChannel(user) === filterChannel;

    let matchesAgent = true;
    if (filterAgent === 'unassigned') {
      matchesAgent = !user.assigned_to && !user.assigned_agent;
    } else if (filterAgent !== 'all') {
      matchesAgent = user.assigned_to === filterAgent || user.assigned_agent?.id === filterAgent;
    }

    let matchesState = true;
    if (filterState === 'human') {
      matchesState = user.bot_state === 'handoff' || user.bot_state === 'human';
    } else if (filterState === 'automation') {
      const state = String(user.bot_state || '').toLowerCase();
      matchesState = Boolean(user.custom_attributes?.active_flow_id || user.active_flow_id) ||
        ['active', 'bot', 'main_menu'].includes(state) ||
        /^(capture_|confirmation_|handoff_offer_)/.test(state);
    } else if (filterState === 'pending') {
      matchesState = user.bot_state === 'pending' || user.bot_state === 'waiting';
    } else if (filterState === 'inactive') {
      matchesState = user.bot_state === 'inactive' || user.bot_state === 'closed';
    }

    return Boolean(matchesSearch && matchesChannel && matchesAgent && matchesState);
  });

  const sortedUsers = serverPaging ? filteredUsers : filteredUsers.sort((a, b) => {
    if (order === 'name_asc' || order === 'name_desc') {
      const comparison = String(a.profile_name || a.name || '').localeCompare(b.profile_name || b.name || '', 'es');
      return order === 'name_desc' ? -comparison : comparison;
    }
    const aTime = new Date(a.last_active_at || a.created_at || 0).getTime();
    const bTime = new Date(b.last_active_at || b.created_at || 0).getTime();
    return order === 'oldest' ? aTime - bTime : bTime - aTime;
  });
  const totalPages = serverPaging
    ? Math.ceil(serverTotal / itemsPerPage)
    : Math.ceil(sortedUsers.length / itemsPerPage);
  const visiblePage = Math.min(currentPage, totalPages || 1);
  const startIndex = (visiblePage - 1) * itemsPerPage;
  const paginatedUsers = serverPaging ? users : sortedUsers.slice(startIndex, startIndex + itemsPerPage);

  // Potenciales: leads marcados por el sistema (is_potential_lead) + contactos
  // etiquetados como potenciales en custom_attributes.
  const isPotentialContact = (user: any) => {
    const attrs = user.custom_attributes || {};
    if (attrs.is_potential_lead === true || attrs.potential === true) return true;
    const tags = Array.isArray(attrs.tags) ? attrs.tags : [];
    return tags.some((t: any) => typeof t === 'string' && /potencial|potential/i.test(t));
  };

  const potentialMap = new Map<string, any>();
  (users || []).filter(isPotentialContact).forEach(u => potentialMap.set(u.id, u));
  (potentialLeads || []).forEach((lead: any) => {
    const id = lead.id || lead._id;
    if (id && !potentialMap.has(id)) {
      potentialMap.set(id, {
        ...lead,
        id,
        phone_number: lead.phone_number || lead.phone,
        profile_name: lead.profile_name || lead.name || lead.profile_name,
      });
    }
  });
  const potentials = Array.from(potentialMap.values());

  const formatDate = (dateString: string) => {
    if (!dateString) return 'Sin fecha';
    return new Date(dateString).toLocaleDateString('es-ES', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const getChannelColor = (channel: string) => {
    const channelLower = channel.toLowerCase();
    switch (channelLower) {
      case 'whatsapp':
      case 'whatsapp_cloud':
        return 'badge-success';
      case 'instagram':
        return 'badge-info';
      case 'tiktok':
        return 'badge-neutral';
      case 'telegram':
        return 'badge-info';
      case 'messenger':
        return 'badge-info';
      case 'email':
        return 'badge-warning';
      default:
        return 'badge-neutral';
    }
  };

  const getChannelIcon = (channel: string) => {
    const channelLower = channel?.toLowerCase() || '';
    switch (channelLower) {
      case 'whatsapp':
      case 'whatsapp_cloud':
        return <FaWhatsapp className="w-3.5 h-3.5" />;
      case 'instagram':
        return <FaInstagram className="w-3.5 h-3.5" />;
      case 'tiktok':
        return <SiTiktok className="w-3.5 h-3.5" />;
      case 'telegram':
        return <FaTelegram className="w-3.5 h-3.5" />;
      case 'messenger':
        return <FaFacebookMessenger className="w-3.5 h-3.5" />;
      case 'email':
        return <Mail className="w-3.5 h-3.5" />;
      default:
        return <MessageSquare className="w-3.5 h-3.5" />;
    }
  };

  const isWhatsAppChannel = (channel: string) => channel === 'whatsapp' || channel === 'whatsapp_cloud';

  const getClientUsername = (user: any) => {
    const attrs = user.custom_attributes || {};
    return (
      attrs.telegram_username ||
      attrs.instagram_username ||
      attrs.tiktok_username ||
      attrs.messenger_username ||
      attrs.username ||
      attrs.user_name ||
      attrs.handle ||
      attrs.social_username ||
      ''
    );
  };

  // formatPhoneNumber imported from utils/phone

  if (loading && !users.length) return <PageLoader sectionName="Directorio" />;

  if (loadError && !users.length) {
    return (
      <PageContainer>
        <PageHeader
          title="Directorio de"
          highlight="Clientes"
          description="No pudimos recuperar los registros de este espacio de trabajo."
          icon={User}
        />
        <PageBody>
          <ErrorState
            title="No se pudo cargar el directorio"
            message="Vuelve a intentar cargar el directorio. Si continúa, revisa tu conexión o permisos."
            onRetry={() => { fetchClients(); fetchAgents(); }}
          />
        </PageBody>
      </PageContainer>
    );
  }

  const responsiveColumns: ResponsiveColumn<any>[] = [
    {
      key: 'phoneNumber',
      header: 'Cliente',
      mobilePriority: 'high',
      render: (_: any, user: any) => {
        const name = user.profile_name || user.name || user.custom_attributes?.name || 'Sin nombre';

        return (
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-sm text-slate-600 dark:text-slate-300 shrink-0">
              {name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className={`${LIST_PRIMARY} truncate`}>{name}</p>
            </div>
          </div>
        );
      }
    },
    {
      key: 'contact',
      header: 'Contacto',
      mobilePriority: 'high',
      render: (_: any, user: any) => {
        const channel = detectChannel(user);
        const phone = getUserPhone(user);
        const { prefix, number } = formatPhoneNumber(phone);
        const formattedPhone = prefix ? `${prefix} ${number}` : number || phone;
        const username = getClientUsername(user);
        const email = user.email || user.custom_attributes?.email;
        const primary = !isWhatsAppChannel(channel) && username
          ? `@${String(username).replace(/^@/, '')}`
          : formattedPhone;

        return (
          <div className="space-y-0.5 min-w-0">
            <span className={`${LIST_SECONDARY} block truncate`}>{primary || 'Sin contacto'}</span>
            {email && <span className={`${LIST_SECONDARY} block truncate`}>{email}</span>}
          </div>
        );
      }
    },
    {
      key: 'attendedBy',
      header: 'Estado',
      mobilePriority: 'medium',
      render: (_: any, user: any) => {
        const botState = user.bot_state || user.status || 'active';
        const activeFlowId = user.custom_attributes?.active_flow_id || user.active_flow_id;
        const activeFlowName = user.custom_attributes?.active_flow_name || user.active_flow_name;

        if (['handoff', 'human'].includes(botState)) {
          return <div className="badge badge-warning"><UserCheck className="w-3.5 h-3.5" /><span>Humano</span></div>;
        }
        if (['pending', 'waiting'].includes(botState)) {
          return <div className="badge badge-warning"><MessageCircle className="w-3.5 h-3.5" /><span>Espera</span></div>;
        }
        if (['inactive', 'closed'].includes(botState)) {
          const isClosed = botState === 'closed';
          return <div className={`badge badge-${isClosed ? 'danger' : 'neutral'}`}><UserX className="w-3.5 h-3.5" /><span>{isClosed ? 'Cerrado' : 'Inactivo'}</span></div>;
        }

        const isAutomation = Boolean(activeFlowId) || ['active', 'bot', 'main_menu'].includes(botState) ||
          /^(capture_|confirmation_|handoff_offer_)/.test(botState);
        if (isAutomation) {
          const label = activeFlowName || 'Automatización activa';
          return (
            <Tooltip content={activeFlowName ? `Automatización actual: ${activeFlowName}` : 'Automatización activa; no hay un flujo específico disponible.'}>
              <span tabIndex={0} aria-label={label} className="badge badge-success cursor-help focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500">
                <Workflow className="w-3.5 h-3.5" />
                <span>Automatización</span>
              </span>
            </Tooltip>
          );
        }

        const stateConfig: Record<string, { label: string; variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral', icon: any }> = {
          'active': { label: 'Activo', variant: 'success', icon: Cpu },
          'bot': { label: 'Bot', variant: 'success', icon: Cpu },
        };

        const config = stateConfig[botState] || stateConfig['active'];
        const Icon = config.icon;

        return (
          <div className="flex items-center gap-2">
            <div className={`badge badge-${config.variant}`}>
              <Icon className="w-3.5 h-3.5" />
              <span>{config.label}</span>
            </div>
          </div>
        );
      }
    },
    {
      key: 'channels',
      header: 'Canal',
      mobilePriority: 'high',
      render: (_: any, user: any) => {
        const channel = detectChannel(user);
        return channel ? (
          <div className={`badge ${getChannelColor(channel)}`}>
            {getChannelIcon(channel)}
            <span>{channel}</span>
          </div>
        ) : (
          <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Sin canal</span>
        );
      }
    },
    {
      key: 'assignedAgent',
      header: 'Agente Asignado',
      mobilePriority: 'medium',
      render: (_: any, user: any) => {
        const agent = user.assigned_agent || user.assignedAgent;
        const agentName = agent?.name || (user.assigned_to ? 'Agente asignado' : null);

        return agentName ? (
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center justify-center border border-emerald-500/20 shadow-sm shrink-0">
              {agentName.charAt(0).toUpperCase()}
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 leading-tight truncate max-w-[130px]">{agentName}</span>
              {agent?.email && <span className={`${LIST_SECONDARY} truncate max-w-[130px]`}>{agent.email}</span>}
            </div>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1.5 rounded-lg border border-slate-200/60 dark:border-slate-700/60">
            <UserX className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            Sin asignar
          </span>
        );
      }
    },
    {
      key: 'lastInteraction',
      header: 'Última interacción',
      mobilePriority: 'medium',
      render: (_: any, user: any) => (
        <span className={`${LIST_SECONDARY} font-medium`}>{formatDate(user.last_active_at)}</span>
      )
    }
  ];

  const potentialColumns: ResponsiveColumn<any>[] = [
    {
      key: 'lead',
      header: 'Lead',
      mobilePriority: 'high',
      render: (_: any, user: any) => {
        const name = user.profile_name || 'Sin nombre';
        const attrs = user.custom_attributes || {};
        const tags = Array.isArray(attrs.tags) ? attrs.tags.filter((t: any) => typeof t === 'string' && /potencial|potential/i.test(t)) : [];
        return (
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-500/10 flex items-center justify-center font-black text-accent-600 dark:text-accent-400 text-sm shrink-0">
              {name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className={`${LIST_PRIMARY} truncate`}>{name}</div>
              <div className="flex gap-1 mt-1 flex-wrap">
                {attrs.is_potential_lead === true && (
                  <span className={LIST_SECONDARY}>Lead</span>
                )}
                {tags.slice(0, 2).map((t: string, i: number) => (
                  <span key={i} className={LIST_SECONDARY}>{t}</span>
                ))}
              </div>
            </div>
          </div>
        );
      }
    },
    {
      key: 'contact',
      header: 'Contacto',
      mobilePriority: 'high',
      render: (_: any, user: any) => {
        let realPhone = user.phone_number;
        if (!realPhone || realPhone.length > 15) {
          const attrs = user.custom_attributes || {};
          realPhone = attrs.real_phone_number || attrs.whatsapp_jid || attrs.whatsapp_number || attrs.phone || attrs.phoneNumber;
        }
        if (!realPhone) realPhone = user.phone_number;
        const { prefix, number } = formatPhoneNumber(realPhone);
        const channel = detectChannel(user);
        return (
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              {prefix && <span className="text-accent-500">{prefix}</span>}
              <span className="truncate">{number || realPhone || 'Sin número'}</span>
            </div>
            {channel && (
              <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg ${LIST_SECONDARY} border ${getChannelColor(channel)}`}>
                {getChannelIcon(channel)}
                <span>{channel}</span>
              </div>
            )}
          </div>
        );
      }
    },
    {
      key: 'lastInteraction',
      header: 'Última interacción',
      mobilePriority: 'medium',
      render: (_: any, user: any) => (
        <span className={`${LIST_SECONDARY} font-medium`}>{formatDate(user.last_active_at || user.created_at)}</span>
      )
    },
    {
      key: 'actions',
      header: '',
      className: 'w-12',
      render: (_: any, user: any) => (
        <KebabMenu actions={[
          {
            label: 'Ver Chat',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: () => viewUserChat(user),
          },
        ]} />
      )
    }
  ];

  return (
    <PageContainer>
      <PageBody className="pt-4">
        {loading && <p role="status" className="crm-copy mb-3">Actualizando clientes…</p>}
        {loadError && <p role="alert" className="crm-copy mb-3">No se pudo actualizar el directorio. <button className="underline" onClick={fetchClients}>Reintentar</button></p>}

        {activeTab === 'clients' ? (
        <TableCard>
          <CollectionToolbar count={serverPaging ? serverTotal : filteredUsers.length} search={searchTerm}
            orderInFiltersOnly
            placeholder="Buscar por número, nombre o agente"
            onSearch={value => { setSearchTerm(value); setCurrentPage(1); }}
            order={{ label: 'Ordenar por', value: order, onChange: value => { setOrder(value as typeof order); setCurrentPage(1); },
              options: [
                { value: 'recent', label: 'Actividad más reciente' },
                { value: 'oldest', label: 'Actividad más antigua' },
                { value: 'name_asc', label: 'Nombre A–Z' },
                { value: 'name_desc', label: 'Nombre Z–A' },
              ] }}
            filters={[
              { label: 'Estado', value: filterState, onChange: value => { setFilterState(value); setCurrentPage(1); }, options: [
                  { value: 'all', label: 'Todos los Estados', icon: ListFilter },
                  { value: 'human', label: 'Humano', icon: User },
                  { value: 'automation', label: 'Automatización', icon: Cpu },
                  { value: 'pending', label: 'En Espera', icon: MessageCircle },
                  { value: 'inactive', label: 'Inactivo', icon: UserX },
                ] },
              { label: 'Canal', value: filterChannel, onChange: value => { setFilterChannel(value); setCurrentPage(1); }, options: [
                  { value: 'all', label: 'Todos los Canales', icon: ListFilter },
                  { value: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp },
                  { value: 'instagram', label: 'Instagram', icon: FaInstagram },
                  { value: 'tiktok', label: 'TikTok', icon: SiTiktok },
                  { value: 'telegram', label: 'Telegram', icon: FaTelegram },
                  { value: 'messenger', label: 'Messenger', icon: FaFacebookMessenger },
                  { value: 'email', label: 'Correo', icon: Mail },
                ] },
            ]}
            actions={(
              <div className="flex items-center gap-1.5">
                {canCreateContacts && (
                  <HeaderButton variant="primary" onClick={() => setShowCreateModal(true)} icon={<UserPlus className="w-4 h-4" />}>
                    Nuevo cliente
                  </HeaderButton>
                )}
                {(canCreateContacts || canDeleteContacts) && (
                  <KebabMenu
                    triggerClassName="h-11 w-11 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700"
                    actions={[
                      ...(canDeleteContacts ? [{
                        label: selectionMode ? 'Cancelar selección' : 'Seleccionar clientes',
                        icon: <UserCheck className="w-4 h-4" />,
                        onClick: () => {
                          if (selectionMode) setSelectedIds(new Set());
                          setSelectionMode(!selectionMode);
                        },
                      }] : []),
                      ...(canCreateContacts ? [{
                        label: 'Importar al CRM',
                        icon: <FileSpreadsheet className="w-4 h-4" />,
                        onClick: () => setShowImportModal(true),
                      }] : []),
                      ...(canDeleteContacts && selectedIds.size > 0 ? [{
                        label: `Eliminar ${selectedIds.size} seleccionados`,
                        icon: <Trash2 className="w-4 h-4" />,
                        variant: 'danger' as const,
                        onClick: () => setConfirmBulkDelete(true),
                      }] : []),
                    ]}
                  />
                )}
              </div>
            )} />
          <ResponsiveList
            view={view.value}
            columns={responsiveColumns}
            data={paginatedUsers}
            emptyState={<EmptyState
                  icon={MessageSquare}
                  title={searchTerm.trim() || filterState !== 'all' || filterChannel !== 'all' ? 'No encontramos coincidencias' : 'Aún no hay clientes'}
                  description={searchTerm.trim() || filterState !== 'all' || filterChannel !== 'all'
                    ? 'Prueba otra búsqueda o quita algunos filtros.'
                    : 'Agrega un cliente para comenzar a organizar sus conversaciones y seguimientos.'}
                  actionLabel={searchTerm.trim() || filterState !== 'all' || filterChannel !== 'all'
                    ? 'Limpiar filtros'
                    : canCreateContacts ? 'Nuevo cliente' : undefined}
                  onAction={searchTerm.trim() || filterState !== 'all' || filterChannel !== 'all'
                    ? () => { setSearchTerm(''); setFilterState('all'); setFilterChannel('all'); }
                    : canCreateContacts ? () => setShowCreateModal(true) : undefined}
                />}
            onRowClick={user => setProfileUser(user)}
            onRowSelect={canDeleteContacts && selectionMode ? (user, selected) => toggleSelect(user.id, selected) : undefined}
            selectedIds={selectedIds}
            getId={user => user.id}
            actions={user => [{ element: (
              <ClientActionsDropdown
                      onViewProfile={() => setProfileUser(user)}
                      onViewChat={() => viewUserChat(user)}
                      onAssignAgent={() => {
                        setSelectedAgentForAssign(user.assigned_to || user.assigned_agent?.id || '');
                        setAssignModalUser(user);
                      }}
                      onEdit={() => handleEditUser(user)}
                      onDelete={() => setConfirmDelete({ id: user.id })}
                    />
            ) }]}
            pagination={{ currentPage: visiblePage, totalPages, onPageChange: setCurrentPage }}
          />
        </TableCard>
        ) : (
        <TableCard>
          <div className="mb-4">
            <SearchBar
              placeholder="Buscar lead potencial por nombre o teléfono..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            />
          </div>

          <ResponsiveList
            columns={potentialColumns}
            loading={loading}
            data={potentials.filter((user: any) => {
              const term = (searchTerm || '').trim().toLowerCase();
              if (!term) return true;
              return (user.profile_name || '').toLowerCase().includes(term) ||
                String(user.phone_number || user.phone || '').toLowerCase().includes(term);
            })}
            emptyMessage={searchTerm.trim()
              ? 'No hay clientes potenciales que coincidan con la búsqueda.'
              : 'Todavía no hay clientes potenciales.'}
            onRowClick={(user) => {
              const conversationId = user.conversation_id || user.id;
              navigate(`/conversations?conversationId=${conversationId}`);
            }}
            getId={(user) => user.id}
          />
        </TableCard>
        )}

        <ClientConversationModal
          open={!!chatPopupUser}
          onClose={() => setChatPopupUser(null)}
          client={chatPopupUser ? {
            name: chatPopupUser.profile_name || 'Sin nombre',
            phone: getUserPhone(chatPopupUser),
          } : null}
          conversations={convsForUser(chatPopupUser)}
          onAddToPipeline={handleAddUserToPipeline}
        />

        <ClientProfileModal
          open={!!profileUser}
          onClose={() => setProfileUser(null)}
          client={profileUser}
          conversations={profileUser ? convsForUser(profileUser) : []}
          getPhone={getUserPhone}
          detectChannel={detectChannel}
        />
      </PageBody>

      <ClientCsvImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImport={handleCsvImport}
      />

      <ConfirmDialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete} isLoading={deleting}
        title="Eliminar Cliente"
        message="¿Eliminar cliente y sus conversaciones? Esta acción no se puede deshacer."
        confirmText="Eliminar"
        variant="danger"
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        onClose={() => setConfirmBulkDelete(false)}
        onConfirm={handleBulkDelete} isLoading={deleting}
        title="Eliminar Clientes"
        message={`¿Eliminar los ${selectedIds.size} clientes seleccionados y sus chats?`}
        confirmText={`Eliminar (${selectedIds.size})`}
        variant="danger"
      />

      <Modal
        open={showCreateModal}
        onClose={() => { setShowCreateModal(false); setEditingUser(null); }}
        title={editingUser ? "Editar cliente" : "Agregar cliente"}
        size="md" loading={creating}
        footer={<div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={creating} onClick={() => { setShowCreateModal(false); setEditingUser(null); }}>Cancelar</Button>
          <Button type="submit" form="client-editor" isLoading={creating}>{editingUser ? 'Guardar cambios' : 'Agregar cliente'}</Button>
        </div>}
      >
        <form id="client-editor" onSubmit={handleCreateClient} className="space-y-4">
          <Input id="client-phone" name="phone" type="tel" label="Teléfono *" required pattern=".*\S.*"
            data-autofocus disabled={creating} defaultValue={editingUser?.phone_number || editingUser?.phone || ''}
            helperText="Incluye el código de país." />
          <Input id="client-name" name="name" label="Nombre" disabled={creating}
            defaultValue={editingUser?.profile_name || editingUser?.name || ''} />
          <Input id="client-email" name="email" type="email" label="Correo electrónico" disabled={creating}
            defaultValue={editingUser?.email || ''} />
        </form>
      </Modal>

      <Modal
        open={assignModalUser !== null} loading={assigningAgent}
        onClose={() => setAssignModalUser(null)}
        title="Asignar Agente"
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><UserCheck className="w-5 h-5 text-accent-600" /></div>}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Selecciona el agente responsable para el cliente <span className="font-bold text-slate-900 dark:text-white">{assignModalUser?.profile_name || assignModalUser?.phone_number}</span>.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">Agente de Atención</label>
            <Dropdown
              value={selectedAgentForAssign}
              onChange={setSelectedAgentForAssign}
              placeholder="-- Seleccionar agente --"
              options={[
                { value: '', label: '-- Seleccionar agente --' },
                ...systemAgents.map((agent) => ({
                  value: agent.id,
                  label: `${agent.name || agent.full_name || agent.email} (${agent.email})`,
                })),
              ]}
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAssignModalUser(null)}
              className="flex-1 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!selectedAgentForAssign || assigningAgent}
              onClick={handleAssignAgent}
              className="flex-1 py-2.5 bg-accent-500 text-black text-sm font-bold rounded-xl hover:bg-accent-600 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {assigningAgent ? <Loader size="xs" /> : <UserCheck className="w-4 h-4" />}
              {assigningAgent ? 'Guardando...' : 'Asignar'}
            </button>
          </div>
        </div>
      </Modal>
    </PageContainer>
  );
};
