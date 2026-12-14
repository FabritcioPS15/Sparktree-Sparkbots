import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Copy, Trash2, Tag, ListFilter, CheckCircle2, XCircle } from 'lucide-react';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import dayjs from 'dayjs';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { DataTable } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Dropdown } from '../../../components/ui/Dropdown';
import { Modal } from '../../../components/ui/Modal';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Loader } from '../../../components/ui/Loader';
import { useNotifications } from '../../../contexts/NotificationContext';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { getPromotions, createPromotion, deletePromotion } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { SearchBar } from '../../../components/ui/SearchBar';
import { ViewToggle, ViewMode } from '../../../components/ui/ViewToggle';
import { LIST_PRIMARY } from '../../../components/ui/listStyles';
import { usePermissions } from '../../../hooks/usePermissions';
import { Can } from '../../../components/auth/Can';

interface Promotion {
  id: string; code: string; discount: number; type: 'percentage' | 'fixed';
  minPurchase: number; usageLimit: number; used: number;
  status: 'active' | 'inactive'; expiresAt: string;
}

const mapPromotion = (row: any): Promotion => ({
  id: row.id,
  code: row.code,
  discount: Number(row.discount || 0),
  type: row.type,
  minPurchase: Number(row.min_purchase || 0),
  usageLimit: Number(row.usage_limit || 0),
  used: Number(row.used || 0),
  status: row.status,
  expiresAt: row.expires_at || '',
});

export const Promotions = () => {
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newExpiresAt, setNewExpiresAt] = useState<dayjs.Dayjs | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Promotion | null>(null);
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();

  const promotionsQuery = useQuery({
    queryKey: queryKeys.promotions.list(organizationId),
    queryFn: async () => {
      const rows = await getPromotions();
      return (Array.isArray(rows) ? rows : []).map(mapPromotion);
    },
  });
  const promotions = promotionsQuery.data || [];
  const loading = promotionsQuery.isLoading;

  const invalidatePromotions = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.promotions.list(organizationId) });

  const createMutation = useMutation({
    mutationFn: (data: any) => createPromotion(data),
    onSuccess: invalidatePromotions,
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePromotion(id),
    onSuccess: invalidatePromotions,
  });

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const promo = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteMutation.mutateAsync(promo.id);
      addNotification({ type: 'success', title: 'Promoción eliminada', message: `Se ha eliminado la promoción ${promo.code}` });
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo eliminar la promoción.' });
    }
  };

  const handleDuplicate = async (promo: Promotion) => {
    try {
      await createMutation.mutateAsync({
        code: `${promo.code}-Copia`,
        discount: promo.discount,
        type: promo.type,
        minPurchase: promo.minPurchase,
        usageLimit: promo.usageLimit,
        used: 0,
        status: 'active',
        expiresAt: promo.expiresAt || null,
      });
      addNotification({ type: 'success', title: 'Promoción duplicada', message: `Se ha duplicado ${promo.code}` });
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo duplicar la promoción.' });
    }
  };

  const handleCreate = async (code: string, discount: string, expiresAt: string) => {
    try {
      await createMutation.mutateAsync({
        code,
        discount: Number(discount) || 0,
        type: 'percentage',
        minPurchase: 0,
        usageLimit: 0,
        used: 0,
        status: 'active',
        expiresAt: expiresAt || null,
      });
      addNotification({ type: 'success', title: 'Promoción creada', message: `Se ha creado la promoción ${code}` });
      setShowCreateModal(false);
      setNewExpiresAt(null);
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo crear la promoción.' });
    }
  };

  const columns = [
    { key: 'code', header: 'Código' },
    { key: 'discount', header: 'Descuento', render: (v: number, row: Promotion) => `${v} ${row.type === 'percentage' ? '%' : 'S/.'}` },
    { key: 'minPurchase', header: 'Compra Mín.', render: (v: number) => `S/. ${v}` },
    { key: 'usage', header: 'Uso', render: (_v: unknown, row: Promotion) => `${row.used}/${row.usageLimit}` },
    { key: 'status', header: 'Estado', render: (v: string) => <StatusBadge status={v} /> },
    { key: 'expiresAt', header: 'Expira' },
    { key: 'actions', header: '', className: 'w-12', render: (_v: unknown, row: Promotion) => can('promotions.manage') ? (
      <KebabMenu actions={[
        { label: 'Duplicar', icon: <Copy className="w-3.5 h-3.5" />, onClick: () => handleDuplicate(row) },
        { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => { setDeleteTarget(row); }, variant: 'danger' },
      ]} />
    ) : null},
  ];

  const filtered = promotions.filter(p =>
    p.code.toLowerCase().includes(searchTerm.toLowerCase()) &&
    (filterStatus === 'all' || p.status === filterStatus)
  );

  return (
    <PageContainer>
      <PageHeader
        title="Promociones"
        description="Gestiona cupones y descuentos vinculados al catálogo"
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={promotions.length} />
            <Can permission="promotions.manage">
              <HeaderButton onClick={() => setShowCreateModal(true)} icon={<Plus className="w-4 h-4" />}>
                Nueva Promoción
              </HeaderButton>
            </Can>
          </div>
        }
      />
      <PageBody>
        {loading && (
          <div className="mb-4 text-xs text-slate-400 flex items-center gap-2"><Loader size="xs" /> Cargando promociones...</div>
        )}
        <div className="bg-white dark:bg-dark-card rounded-xl border border-slate-100 dark:border-slate-800/50 shadow-sm overflow-hidden p-6">
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <SearchBar value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} placeholder="Buscar por código..." />
            <div className="flex items-center gap-2 shrink-0">
              <Dropdown
                value={filterStatus}
                onChange={(v) => { setFilterStatus(v); setCurrentPage(1); }}
                options={[
                  { value: 'all', label: 'Todos los Estados', icon: ListFilter },
                  { value: 'active', label: 'Activo', icon: CheckCircle2 },
                  { value: 'inactive', label: 'Inactivo', icon: XCircle },
                ]}
              />
              <ViewToggle value={viewMode} onChange={setViewMode} />
            </div>
          </div>

          {viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((promo) => (
                <div key={promo.id} className="group bg-slate-50 dark:bg-black/30 rounded-2xl p-5 border border-slate-100 dark:border-slate-800/50 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
                  <div className="flex items-start justify-between mb-3">
                    <div className="p-2.5 bg-accent-500/10 rounded-xl text-accent-500"><Tag className="w-5 h-5" /></div>
                    <StatusBadge status={promo.status} />
                  </div>
                  <h3 className={`${LIST_PRIMARY} mb-1 tracking-widest font-mono`}>{promo.code}</h3>
                  <p className="text-2xl font-black text-accent-500 mb-3">
                    {promo.discount} {promo.type === 'percentage' ? '%' : 'S/.'} <span className="text-xs font-normal text-slate-400">descuento</span>
                  </p>
                  <div className="space-y-1 mb-3">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Compra mín.</span>
                      <span className="font-bold text-slate-900 dark:text-white">S/. {promo.minPurchase}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Usos</span>
                      <span className="font-bold text-slate-900 dark:text-white">{promo.used}/{promo.usageLimit}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Expira</span>
                      <span className="font-bold text-slate-900 dark:text-white">{promo.expiresAt}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => handleDuplicate(promo)} className="p-1.5 rounded-lg text-slate-400 hover:text-accent-500 hover:bg-accent-500/10 transition-all"><Copy className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setDeleteTarget(promo)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-all"><Trash2 className="w-3.5 h-3.5" /></button>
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
        title="Nueva Promoción"
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><Tag className="w-5 h-5 text-accent-600" /></div>}
      >
        <form onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const name = (form.elements.namedItem('name') as HTMLInputElement).value; const discount = (form.elements.namedItem('discount') as HTMLInputElement).value; const expiresAt = newExpiresAt?.format('YYYY-MM-DD') || ''; handleCreate(name, discount, expiresAt); }} className="space-y-4">
          <input type="text" name="name" placeholder="Nombre de la promoción" required className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-2xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all font-bold text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          <input type="number" name="discount" placeholder="Porcentaje de descuento" required className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-2xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all font-bold text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          <DatePicker
            value={newExpiresAt}
            onChange={(v) => setNewExpiresAt(v)}
            slotProps={{ textField: { size: 'small', required: true } }}
            sx={{
              width: '100%',
              '& .MuiInputBase-root': { borderRadius: '16px', backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid #e2e8f0' }
            }}
          />
          <button type="submit" className="w-full py-3.5 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:from-accent-600 hover:to-accent-700 transition-all shadow-md">Crear Promoción</button>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Eliminar promoción"
        message={`¿Eliminar "${deleteTarget?.code || ''}"? Esta acción no se puede deshacer.`}
        confirmText="Eliminar"
        variant="danger"
      />
    </PageContainer>
  );
};
