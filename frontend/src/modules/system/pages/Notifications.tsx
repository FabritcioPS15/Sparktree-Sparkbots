import { useState } from 'react';
import { Plus, Search, Edit, Trash2, List, LayoutGrid, Bell, ListFilter, CheckCircle2, XCircle } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { DataTable } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Dropdown } from '../../../components/ui/Dropdown';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { Modal } from '../../../components/ui/Modal';
import { useNotifications } from '../../../contexts/NotificationContext';

interface Notification {
  id: string;
  name: string;
  type: string;
  trigger: string;
  channels: string[];
  status: 'active' | 'inactive';
}

const mockNotifications: Notification[] = [
  { id: 'NOT-001', name: 'Nuevo Pedido', type: 'Alerta', trigger: 'order_created', channels: ['Email', 'Slack'], status: 'active' },
  { id: 'NOT-002', name: 'Stock Bajo', type: 'Advertencia', trigger: 'stock_low', channels: ['Email'], status: 'active' },
  { id: 'NOT-003', name: 'Cliente VIP', type: 'Info', trigger: 'vip_customer', channels: ['Slack', 'WhatsApp'], status: 'inactive' },
];

export const Notifications = () => {
  const { addNotification } = useNotifications();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [currentPage, setCurrentPage] = useState(1);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formType, setFormType] = useState('');

  const columns = [
    { key: 'name', header: 'Nombre' },
    { key: 'type', header: 'Tipo' },
    { key: 'trigger', header: 'Disparador' },
    { key: 'channels', header: 'Canales', render: (value: string[]) => value.join(', ') },
    { key: 'status', header: 'Estado', render: (value: string) => <StatusBadge status={value} /> },
    {
      key: 'actions', header: 'Acciones', className: 'text-center',
      render: () => (
        <KebabMenu actions={[
          { label: 'Editar', icon: <Edit className="w-3.5 h-3.5" />, onClick: () => { } },
          { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => { }, variant: 'danger' },
        ]} />
      )
    },
  ];

  const filtered = mockNotifications.filter(n =>
    n.name.toLowerCase().includes(searchTerm.toLowerCase()) &&
    (filterStatus === 'all' || n.status === filterStatus)
  );

  return (
    <PageContainer>
      <PageHeader
        title="Notificaciones"
        description="Configuración de alertas del sistema"
        icon={Bell}
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={mockNotifications.length} />
            <HeaderButton onClick={() => setShowCreateModal(true)} icon={<Plus className="w-4 h-4" />}>
              Nueva Notificación
            </HeaderButton>
          </div>
        }
      />
      <PageBody>
        <div className="bg-white dark:bg-slate-900/95 rounded-xl border border-slate-100 dark:border-slate-600/60 shadow-sm overflow-hidden p-6">
          <div className="flex flex-col lg:flex-row gap-4 mb-4">
            <div className="flex-1 relative group">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-accent-500 transition-colors" />
              <input
                type="text"
                placeholder="Buscar notificaciones..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                className="w-full pl-10 pr-4 py-2.5 dark:bg-dark-card border border-gray-200 dark:border-white/5 rounded-xl focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all text-gray-900 dark:text-white text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Dropdown
                value={filterStatus}
                onChange={(v) => { setFilterStatus(v); setCurrentPage(1); }}
                options={[
                  { value: 'all', label: 'Todos los estados', icon: ListFilter },
                  { value: 'active', label: 'Activo', icon: CheckCircle2 },
                  { value: 'inactive', label: 'Inactivo', icon: XCircle },
                ]}
              />
              <div className="flex items-center dark:bg-dark-card rounded-xl p-1 border border-gray-200 dark:border-white/5">
                <button onClick={() => setViewMode('list')} className={`p-1.5 rounded-lg transition-all ${viewMode === 'list' ? 'bg-white dark:bg-white/10 shadow-sm text-accent-600 dark:text-accent-400' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'}`} title="Vista de Tabla"><List className="w-4 h-4" /></button>
                <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-white dark:bg-white/10 shadow-sm text-accent-600 dark:text-accent-400' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'}`} title="Vista de Cuadrícula"><LayoutGrid className="w-4 h-4" /></button>
              </div>
            </div>
          </div>

          {viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((n) => (
                <div key={n.id} className="group bg-white dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/60 hover:border-accent-500/40 hover:shadow-lg hover:shadow-accent-500/5 transition-all">
                  <div className="flex items-start justify-between mb-3">
                    <div className="p-2.5 bg-amber-500/10 rounded-xl text-amber-500"><Bell className="w-5 h-5" /></div>
                    <StatusBadge status={n.status} />
                  </div>
                  <h3 className="font-black text-slate-900 dark:text-white text-sm mb-1">{n.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">{n.type} · <span className="font-mono">{n.trigger}</span></p>
                  <p className={`${LIST_SECONDARY} mb-3`}>{n.channels.join(', ')}</p>
                  <div className="flex items-center justify-end gap-1">
                    <KebabMenu actions={[
                      { label: 'Editar', icon: <Edit className="w-3.5 h-3.5" />, onClick: () => { } },
                      { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => { }, variant: 'danger' },
                    ]} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <DataTable
              data={filtered}
              columns={columns}
              pagination={{ currentPage, totalPages: Math.ceil(filtered.length / 10) || 1, onPageChange: setCurrentPage }}
            />
          )}
        </div>
      </PageBody>

      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Nueva Notificación"
        icon={<Bell className="w-5 h-5 text-accent-500" />}
      >
        <form onSubmit={(e) => { e.preventDefault(); addNotification({ type: 'success', title: 'Notificación creada', message: `Se ha creado la notificación ${formTitle}` }); setShowCreateModal(false); }} className="space-y-4">
          <input type="text" value={formTitle} onChange={e => setFormTitle(e.target.value)} placeholder="Título" required className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-2xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all font-bold text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          <input type="text" value={formMessage} onChange={e => setFormMessage(e.target.value)} placeholder="Mensaje" required className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-2xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all font-bold text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          <Dropdown
            value={formType}
            onChange={v => setFormType(v)}
            placeholder="Seleccionar tipo"
            options={[
              { value: 'info', label: 'Información' },
              { value: 'success', label: 'Éxito' },
              { value: 'warning', label: 'Advertencia' },
              { value: 'error', label: 'Error' },
            ]}
          />
          <button type="submit" className="w-full py-3.5 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:from-accent-600 hover:to-accent-700 transition-all shadow-md">Crear Notificación</button>
        </form>
      </Modal>
    </PageContainer>
  );
};
