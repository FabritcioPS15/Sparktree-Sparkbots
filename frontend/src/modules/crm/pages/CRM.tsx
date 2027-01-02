import { EmojiText } from '../../../components/ui/EmojiText';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Users, DollarSign, TrendingUp, Plus, Edit, Trash2, UserPlus, Download } from 'lucide-react';
import { getCrmClients, createCrmClient, updateCrmClient, deleteCrmClient, getCrmDashboard } from '../../../services/api';
import { tenantKey } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { Modal } from '../../../components/ui/Modal';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Dropdown } from '../../../components/ui/Dropdown';
import { useNotifications } from '../../../contexts/NotificationContext';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { ResponsiveList } from '../../../components/ui/ResponsiveList';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { SearchBar } from '../../../components/ui/SearchBar';
import { TableCard } from '../../../components/ui/TableCard';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { formatCurrency } from '../../../utils/currency';

export const CRM = () => {
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();
  const { can } = usePermissions();
  const canManageCrm = can('crm.manage');
  const [params, setParams] = useSearchParams();
  const searchTerm = params.get('buscar') || '';
  const statusFilter = params.get('estado') || '';
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const [showModal, setShowModal] = useState(false);
  const [editingClient, setEditingClient] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    company: '',
    status: 'lead',
    source: 'manual',
    notes: ''
  });
  const { addNotification } = useNotifications();

  const crmQuery = useQuery({
    queryKey: tenantKey(organizationId, 'crm', 'overview'),
    queryFn: async () => {
      const [clientsData, dashboardData] = await Promise.all([
        getCrmClients(),
        getCrmDashboard()
      ]);
      return { clients: clientsData, dashboard: dashboardData };
    },
  });
  const clients = crmQuery.data?.clients || [];
  const dashboard = crmQuery.data?.dashboard || null;
  const loading = crmQuery.isLoading;

  const refreshCrm = () =>
    queryClient.invalidateQueries({ queryKey: tenantKey(organizationId, 'crm') });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      if (editingClient) {
        await updateCrmClient(editingClient.id, formData);
        addNotification({ type: 'success', title: 'Cliente actualizado', message: `"${formData.name}" fue actualizado correctamente.` });
      } else {
        await createCrmClient(formData);
        addNotification({ type: 'success', title: 'Cliente creado', message: `"${formData.name}" fue agregado al CRM.` });
      }
      setShowModal(false);
      setEditingClient(null);
      setFormData({ name: '', email: '', phone: '', company: '', status: 'lead', source: 'manual', notes: '' });
      refreshCrm();
    } catch (error) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo guardar el cliente.' });
      console.error('Error saving client:', error);
    } finally { setIsSaving(false); }
  };

  const handleEdit = (client: any) => {
    setEditingClient(client);
    setFormData({
      name: client.name,
      email: client.email || '',
      phone: client.phone || '',
      company: client.company || '',
      status: client.status,
      source: client.source || 'manual',
      notes: client.notes || ''
    });
    setShowModal(true);
  };

  const handleDelete = (client: { id: string; name?: string }) => {
    setDeleteTarget({ id: client.id, name: client.name || 'este cliente' });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteCrmClient(deleteTarget.id);
      setDeleteTarget(null);
      refreshCrm();
    } catch (error) {
      console.error('Error deleting client:', error);
    } finally {
      setIsDeleting(false);
    }
  };

  const term = searchTerm.trim().toLocaleLowerCase();
  const matchesFilters = (client: { status?: string; name?: string; email?: string; company?: string }) =>
    (!statusFilter || client.status === statusFilter) &&
    [client.name, client.email, client.company].some(value => (value || '').toLocaleLowerCase().includes(term));
  const filteredClients = clients.filter(matchesFilters);

  const exportClients = async () => {
    setIsExporting(true);
    try {
      const pageSize = 1000;
      const allClients: any[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const page = await getCrmClients({ limit: pageSize, offset });
        if (!organizationId || page.some((client: { organization_id?: string }) => client.organization_id !== organizationId)) {
          throw new Error('La organización cambió durante la exportación.');
        }
        allClients.push(...page);
        if (page.length < pageSize) break;
      }
      const rows = allClients.filter(matchesFilters);
      const columns = [
        ['Nombre', 'name'], ['Correo', 'email'], ['Teléfono', 'phone'], ['Empresa', 'company'],
        ['Estado', 'status'], ['Origen', 'source'], ['Responsable', 'assigned_to'], ['Notas', 'notes'],
        ['Creado', 'created_at'], ['Actualizado', 'updated_at'],
      ] as const;
      const escapeCell = (value: unknown) => {
        let cell = value == null ? '' : String(value);
        if (/^[=+@\-\t\r]/.test(cell)) cell = `'${cell}`;
        return `"${cell.replace(/"/g, '""')}"`;
      };
      const csv = '\uFEFF' + [
        columns.map(([label]) => escapeCell(label)).join(','),
        ...rows.map(client => columns.map(([, key]) => escapeCell(client[key])).join(',')),
      ].join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `clientes-crm-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      addNotification({ type: 'success', title: 'Exportación lista', message: `Se exportaron ${rows.length} clientes.` });
    } catch (error) {
      console.error('Error exporting CRM clients:', error);
      addNotification({ type: 'error', title: 'No se pudo exportar', message: 'Intenta nuevamente en unos momentos.' });
    } finally {
      setIsExporting(false);
    }
  };

  if (loading) return <PageLoader sectionName="CRM" />;
  if (crmQuery.isError) return (
    <PageContainer><PageHeader title="CRM" /><PageBody>
      <ErrorState message="No se pudieron cargar los clientes." onRetry={() => crmQuery.refetch()} />
    </PageBody></PageContainer>
  );

  return (
    <PageContainer>
      <PageHeader 
        title="CRM"
        highlight="Gestión de Clientes"
        description="Administra tus clientes, oportunidades y pipeline de ventas."
        icon={Users}
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={clients.length} />
            <HeaderButton onClick={exportClients} disabled={isExporting} icon={<Download className="w-4 h-4" />}>
              {isExporting ? 'Exportando…' : 'Exportar CSV'}
            </HeaderButton>
            {canManageCrm && (
              <HeaderButton onClick={() => { setEditingClient(null); setFormData({ name: '', email: '', phone: '', company: '', status: 'lead', source: 'manual', notes: '' }); setShowModal(true); }} icon={<Plus className="w-4 h-4" />}>
                Nuevo Cliente
              </HeaderButton>
            )}
          </div>
        }
      />

      <PageBody scrollable={true}>
        {/* Dashboard Metrics */}
        {dashboard && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div className="bg-white dark:bg-dark-card rounded-xl p-5 border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="p-2.5 bg-accent-500/10 rounded-lg">
                  <Users className="w-5 h-5 text-accent-500" />
                </div>
                <span className="text-xs text-gray-500 font-bold uppercase">Total</span>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-white">{dashboard.totalClients}</p>
              <p className="text-xs text-gray-500 mt-1">Registros en el CRM</p>
            </div>

            <div className="bg-white dark:bg-dark-card rounded-xl p-5 border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="p-2.5 bg-accent-500/10 rounded-lg">
                  <DollarSign className="w-5 h-5 text-accent-500" />
                </div>
                <span className="text-xs text-gray-500 font-bold uppercase">Valor</span>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-white">{formatCurrency(Number(dashboard.pipelineValue ?? dashboard.totalValue ?? 0))}</p>
              <p className="text-xs text-gray-500 mt-1">{dashboard.openDeals || 0} oportunidades abiertas</p>
            </div>

            <div className="bg-white dark:bg-dark-card rounded-xl p-5 border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="p-2.5 bg-accent-500/10 rounded-lg">
                  <TrendingUp className="w-5 h-5 text-accent-500" />
                </div>
                <span className="text-xs text-gray-500 font-bold uppercase">Conversión</span>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-white">{dashboard.conversionRate || 0}%</p>
              <p className="text-xs text-gray-500 mt-1">{dashboard.potentialClients || 0} leads y prospectos en captación</p>
            </div>

            <div className="bg-white dark:bg-dark-card rounded-xl p-5 border border-gray-200 dark:border-gray-800 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="p-2.5 bg-accent-500/10 rounded-lg">
                  <Users className="w-5 h-5 text-accent-500" />
                </div>
                <span className="text-xs text-gray-500 font-bold uppercase">Activos</span>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-white">{dashboard.clientsByStatus?.customer || 0}</p>
              <p className="text-xs text-gray-500 mt-1">Cuentas con estado cliente</p>
            </div>
          </div>
        )}

        {dashboard?.contactSources && (
          <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-dark-card" aria-labelledby="crm-origins-title">
            <div className="mb-3">
              <h2 id="crm-origins-title" className="text-sm font-bold text-slate-900 dark:text-white">Contactos por origen</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Los perfiles del Inbox y destinatarios de envíos se guardan aparte de los clientes CRM. Campañas y recordatorios cuentan registros cargados, así que una persona puede aparecer en más de un envío.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {[
                { label: 'CRM agregados manualmente', value: dashboard.contactSources.crmManual || 0 },
                { label: 'CRM de otros orígenes', value: dashboard.contactSources.crmOtherSources || 0 },
                { label: 'Perfiles de canales / Inbox', value: dashboard.contactSources.channelContacts || 0 },
                { label: 'Destinatarios en campañas', value: dashboard.contactSources.campaignRecipients || 0 },
                { label: 'Destinatarios en recordatorios', value: dashboard.contactSources.reminderRecipients || 0 },
              ].map(item => (
                <div key={item.label} className="min-w-0 rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-900/60">
                  <p className="text-lg font-bold text-slate-900 dark:text-white">{item.value}</p>
                  <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">{item.label}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <TableCard>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchBar aria-label="Buscar clientes" placeholder="Buscar por nombre, correo o empresa"
              value={searchTerm} onChange={e => setFilter('buscar', e.target.value)}
              onClear={() => setFilter('buscar', '')} className="flex-1" />
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              Estado
              <select value={statusFilter} onChange={e => setFilter('estado', e.target.value)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-800">
                <option value="">Todos</option><option value="lead">Contacto inicial</option>
                <option value="prospect">Prospecto</option><option value="customer">Cliente</option>
                <option value="churned">Cliente perdido</option>
              </select>
            </label>
            {(searchTerm || statusFilter) && <HeaderButton variant="ghost" onClick={() => {
              const next = new URLSearchParams(params);
              next.delete('buscar'); next.delete('estado');
              setParams(next, { replace: true });
            }}>Limpiar filtros</HeaderButton>}
          </div>
          <p className={LIST_SECONDARY}>{filteredClients.length} resultados entre {clients.length} clientes cargados</p>
          <ResponsiveList
            data={filteredClients}
            columns={[
              { key: 'name', header: 'Cliente', mobilePriority: 'high', render: (_, client) => <div><p className={LIST_PRIMARY}><EmojiText>{client.name}</EmojiText></p><p className={LIST_SECONDARY}>{client.email || 'Sin correo'}</p></div> },
              { key: 'company', header: 'Empresa', mobilePriority: 'medium', render: value => value || 'Sin empresa' },
              { key: 'status', header: 'Estado', mobilePriority: 'high', render: value => <Badge variant={value === 'customer' ? 'success' : value === 'churned' ? 'danger' : value === 'prospect' ? 'info' : 'warning'}>{({lead: 'Contacto inicial', prospect: 'Prospecto', customer: 'Cliente', churned: 'Cliente perdido'} as Record<string, string>)[value] || value}</Badge> },
              { key: 'phone', header: 'Teléfono', mobilePriority: 'medium', render: value => value || 'Sin teléfono' },
              { key: 'source', header: 'Origen', mobilePriority: 'low' },
            ]}
            actions={canManageCrm ? client => [{ element: <KebabMenu actions={[
              { label: 'Editar cliente', icon: <Edit className="h-4 w-4" />, onClick: () => handleEdit(client) },
              { label: 'Eliminar cliente', icon: <Trash2 className="h-4 w-4" />, onClick: () => handleDelete(client), variant: 'danger' },
            ]} /> }] : undefined}
            emptyMessage={searchTerm || statusFilter ? 'No hay clientes que coincidan con los filtros.' : 'Registra tu primer cliente para empezar.'}
          />
        </TableCard>

        {/* Modal */}
        <Modal
          open={showModal}
          loading={isSaving}
          onClose={() => { setShowModal(false); setEditingClient(null); setFormData({ name: '', email: '', phone: '', company: '', status: 'lead', source: 'manual', notes: '' }); }}
          title={editingClient ? 'Editar Cliente' : 'Nuevo Cliente'}
          subtitle={editingClient ? 'Modifica los datos del cliente seleccionado.' : 'Registra un nuevo cliente en el CRM.'}
          icon={<div className="w-10 h-10 bg-gradient-to-br from-accent-500 to-accent-600 rounded-xl flex items-center justify-center shadow-lg"><UserPlus className="w-5 h-5 text-white" /></div>}
          footer={
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="outline" disabled={isSaving} onClick={() => setShowModal(false)}>
                Cancelar
              </Button>
              <Button type="submit" form="crm-form" isLoading={isSaving}>
                {isSaving ? 'Guardando…' : editingClient ? 'Guardar cambios' : 'Crear cliente'}
              </Button>
            </div>
          }
        >
          <form id="crm-form" onSubmit={handleSubmit} className="space-y-4" aria-busy={isSaving}>
            <fieldset disabled={isSaving} className="space-y-4">
            <div>
              <label htmlFor="crm-name" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">Nombre <span className="text-red-400">*</span></label>
              <input id="crm-name" autoComplete="name" type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400" />
            </div>
            <div>
              <label htmlFor="crm-email" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">Correo electrónico</label>
              <input id="crm-email" autoComplete="email" type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400" />
            </div>
            <div>
              <label htmlFor="crm-phone" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">Teléfono</label>
              <input id="crm-phone" autoComplete="tel" type="tel" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400" />
            </div>
            <div>
              <label htmlFor="crm-company" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">Empresa</label>
              <input id="crm-company" autoComplete="organization" type="text" value={formData.company} onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400" />
            </div>
            <div>
              <label htmlFor="crm-status" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">Estado</label>
              <Dropdown
                id="crm-status" disabled={isSaving}
                value={formData.status}
                onChange={(v) => setFormData({ ...formData, status: v })}
                options={[
                  { value: 'lead', label: 'Contacto inicial' },
                  { value: 'prospect', label: 'Prospecto' },
                  { value: 'customer', label: 'Cliente' },
                  { value: 'churned', label: 'Cliente perdido' },
                ]}
              />
            </div>
            <div>
              <label htmlFor="crm-notes" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200">Notas</label>
              <textarea id="crm-notes" value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={3}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400 resize-none" />
            </div>
            </fieldset>
          </form>
        </Modal>

        <ConfirmDialog
          open={!!deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
          title="¿Eliminar este cliente?"
          message={`Se eliminará "${deleteTarget?.name}" de tu cartera. Esta acción no se puede deshacer.`}
          confirmText="Eliminar definitivamente"
          variant="danger"
          isLoading={isDeleting}
        />
      </PageBody>
    </PageContainer>
  );
};
