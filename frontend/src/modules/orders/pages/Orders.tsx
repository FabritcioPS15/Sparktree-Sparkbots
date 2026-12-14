import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, ShoppingCart, ListFilter, Clock, CreditCard, Truck, CheckCircle2, XCircle, MessageCircle, Camera, Music2, Send, MessageSquare } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { DataTable } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Dropdown } from '../../../components/ui/Dropdown';
import { SearchBar } from '../../../components/ui/SearchBar';
import { ViewToggle, ViewMode } from '../../../components/ui/ViewToggle';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { Modal } from '../../../components/ui/Modal';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { PageLoader } from '../../../components/layout/PageLoader';
import { useNotifications } from '../../../contexts/NotificationContext';
import { getOrders, createOrder, deleteOrder } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { Can } from '../../../components/auth/Can';

interface Order {
  id: string; customer: string; items: number; total: number;
  status: 'pending' | 'paid' | 'sent' | 'delivered' | 'cancelled';
  date: string; channel: string;
}

const CHANNELS = ['WhatsApp', 'Instagram', 'Messenger', 'Telegram', 'TikTok'];

const CHANNEL_ICONS: Record<string, any> = {
  WhatsApp: MessageCircle,
  Instagram: Camera,
  Messenger: MessageSquare,
  Telegram: Send,
  TikTok: Music2,
};

const todayStr = () => new Date().toISOString().split('T')[0];

const mapOrder = (row: any): Order => ({
  id: row.id,
  customer: row.customer,
  items: Number(row.items || 0),
  total: Number(row.total || 0),
  status: row.status,
  date: row.order_date || '',
  channel: row.channel || 'WhatsApp',
});

export const Orders = () => {
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterChannel, setFilterChannel] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();

  const ordersQuery = useQuery({
    queryKey: queryKeys.orders.list(organizationId),
    queryFn: async () => {
      const rows = await getOrders();
      return (Array.isArray(rows) ? rows : []).map(mapOrder);
    },
  });
  const orders = ordersQuery.data || [];
  const loading = ordersQuery.isLoading;

  const createMutation = useMutation({
    mutationFn: (data: any) => createOrder(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(organizationId) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteOrder(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.orders.list(organizationId) });
      const previous = queryClient.getQueryData<Order[]>(queryKeys.orders.list(organizationId));
      queryClient.setQueryData<Order[]>(queryKeys.orders.list(organizationId), (old) => (old || []).filter(o => o.id !== id));
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.orders.list(organizationId), context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(organizationId) });
    },
  });

  const handleCreate = async (customer: string, _product: string, amount: string) => {
    try {
      await createMutation.mutateAsync({
        customer,
        items: 1,
        total: Number(amount) || 0,
        status: 'pending',
        date: todayStr(),
        channel: 'WhatsApp',
      });
      addNotification({ type: 'success', title: 'Pedido creado', message: `Se ha creado el pedido para ${customer}` });
      setShowCreateModal(false);
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo crear el pedido.' });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const order = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteMutation.mutateAsync(order.id);
      addNotification({ type: 'success', title: 'Pedido eliminado', message: `Se ha eliminado el pedido de ${order.customer}` });
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo eliminar el pedido.' });
    }
  };

  const columns = [
    { key: 'id', header: 'Orden ID' },
    { key: 'customer', header: 'Cliente' },
    { key: 'items', header: 'Items' },
    { key: 'total', header: 'Total', render: (v: number) => `S/. ${v.toFixed(2)}` },
    { key: 'status', header: 'Estado', render: (v: string) => <StatusBadge status={v} /> },
    { key: 'date', header: 'Fecha' },
    { key: 'channel', header: 'Canal' },
    { key: 'actions', header: '', className: 'w-12', render: (_v: unknown, row: Order) => (
      <KebabMenu actions={[
        { label: 'Ver detalle', icon: <Edit className="w-3.5 h-3.5" />, onClick: () => {} },
        ...(can('orders.manage') ? [{ label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => { setDeleteTarget(row); }, variant: 'danger' as const }] : []),
      ]} />
    )},
  ];

  const filtered = orders.filter(o =>
    (o.customer.toLowerCase().includes(searchTerm.toLowerCase()) || o.id.toLowerCase().includes(searchTerm.toLowerCase())) &&
    (filterChannel === 'all' || o.channel === filterChannel) &&
    (filterStatus === 'all' || o.status === filterStatus)
  );

  if (loading && orders.length === 0) return <PageLoader sectionName="Pedidos" />;

  return (
    <PageContainer>
      <PageHeader
        title="Pedidos"
        description="Gestiona las órdenes generadas desde el catálogo"
        icon={ShoppingCart}
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={orders.length} />
            <Can permission="orders.manage">
              <HeaderButton onClick={() => setShowCreateModal(true)} icon={<Plus className="w-4 h-4" />}>
                Nuevo Pedido
              </HeaderButton>
            </Can>
          </div>
        }
      />
      <PageBody>
        <div className="bg-white dark:bg-slate-900/95 rounded-xl border border-slate-100 dark:border-slate-600/60 shadow-sm overflow-hidden p-6">
          <div className="flex items-center gap-3 mb-4">
            <SearchBar value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} placeholder="Buscar por cliente o ID..." className="flex-1" />
            <Dropdown value={filterStatus} onChange={(v) => { setFilterStatus(v); setCurrentPage(1); }} options={[
              { value: 'all', label: 'Todos los estados', icon: ListFilter },
              { value: 'pending', label: 'Pendiente', icon: Clock },
              { value: 'paid', label: 'Pagado', icon: CreditCard },
              { value: 'sent', label: 'Enviado', icon: Truck },
              { value: 'delivered', label: 'Entregado', icon: CheckCircle2 },
              { value: 'cancelled', label: 'Cancelado', icon: XCircle },
            ]} />
            <Dropdown value={filterChannel} onChange={(v) => { setFilterChannel(v); setCurrentPage(1); }} options={[
              { value: 'all', label: 'Todos los canales', icon: ListFilter },
              ...CHANNELS.map(c => ({ value: c, label: c, icon: CHANNEL_ICONS[c] })),
            ]} />
            <ViewToggle value={viewMode} onChange={setViewMode} />
          </div>

          {viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((order) => (
                <div key={order.id} className="group bg-white dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/60 hover:border-accent-500/40 hover:shadow-lg hover:shadow-accent-500/5 transition-all">
                  <div className="flex items-start justify-between mb-3">
                    <div className="p-2.5 bg-accent-500/10 rounded-xl text-accent-500"><ShoppingCart className="w-5 h-5" /></div>
                    <StatusBadge status={order.status} />
                  </div>
                  <h3 className="font-black text-slate-900 dark:text-white text-sm mb-1">{order.customer}</h3>
                  <p className={`${LIST_SECONDARY} font-mono mb-2`}>{order.id}</p>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs text-slate-500">{order.items} items · {order.channel}</span>
                    <span className="text-sm font-black text-slate-900 dark:text-white">S/. {order.total.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={LIST_SECONDARY}>{order.date}</span>
                    <button className="p-1.5 rounded-lg text-slate-400 hover:text-accent-500 hover:bg-accent-500/10 transition-all"><Edit className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setDeleteTarget(order)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-all"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <DataTable data={filtered} columns={columns}
              pagination={{ currentPage, totalPages: Math.ceil(filtered.length / 10) || 1, onPageChange: setCurrentPage }}
            />
          )}
        </div>
      </PageBody>

      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Nuevo Pedido"
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><ShoppingCart className="w-5 h-5 text-accent-600" /></div>}
      >
        <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const name = (form.elements.namedItem('name') as HTMLInputElement).value; const product = (form.elements.namedItem('product') as HTMLInputElement).value; const amount = (form.elements.namedItem('amount') as HTMLInputElement).value; handleCreate(name, product, amount); }} className="space-y-4">
          <input type="text" name="name" placeholder="Nombre del cliente" required className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-2xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all font-bold text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          <input type="text" name="product" placeholder="Producto" required className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-2xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all font-bold text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          <input type="number" name="amount" placeholder="Monto" required className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-2xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all font-bold text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          <button type="submit" className="w-full py-3.5 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:from-accent-600 hover:to-accent-700 transition-all shadow-md">Crear Pedido</button>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Eliminar pedido"
        message={`¿Eliminar el pedido de ${deleteTarget?.customer || ''}? Esta acción no se puede deshacer.`}
        confirmText="Eliminar"
        variant="danger"
      />
    </PageContainer>
  );
};
