import { useState, useEffect } from 'react';
import { Kanban, Plus, DollarSign, Edit, Trash2, Building2, Goal, Columns3, Rows3, List, Clock } from 'lucide-react';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { DataTable } from '../../../components/ui/DataTable';
import { LIST_CELL, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import dayjs from 'dayjs';
import { getCrmPipeline, createCrmDeal, updateCrmDeal, deleteCrmDeal, getCrmClients } from '../../../services/api';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { Modal } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import { useNotifications } from '../../../contexts/NotificationContext';

type PipelineView = 'horizontal' | 'vertical' | 'all';

export const Pipeline = () => {
  const [pipeline, setPipeline] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [viewMode, setViewMode] = useState<PipelineView>('horizontal');
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingDeal, setEditingDeal] = useState<any>(null);
  const [formData, setFormData] = useState({
    client_id: '',
    name: '',
    value: 0,
    stage: 'prospecting',
    probability: 10,
    expected_close_date: '',
    notes: ''
  });
  const { addNotification } = useNotifications();

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [pipelineData, clientsData] = await Promise.all([
        getCrmPipeline(),
        getCrmClients()
      ]);
      setPipeline(pipelineData);
      setClients(clientsData);
    } catch (error) {
      console.error('Error fetching pipeline data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingDeal) {
        await updateCrmDeal(editingDeal.id, formData);
        addNotification({ type: 'success', title: 'Deal actualizado', message: `"${formData.name}" fue actualizado correctamente.` });
      } else {
        await createCrmDeal(formData);
        addNotification({ type: 'success', title: 'Deal creado', message: `"${formData.name}" fue agregado al pipeline.` });
      }
      setShowModal(false);
      setEditingDeal(null);
      setFormData({ client_id: '', name: '', value: 0, stage: 'prospecting', probability: 10, expected_close_date: '', notes: '' });
      fetchData();
    } catch (error) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo guardar el deal.' });
      console.error('Error saving deal:', error);
    }
  };

  const handleEdit = (deal: any) => {
    setEditingDeal(deal);
    setFormData({
      client_id: deal.client_id,
      name: deal.name,
      value: deal.value,
      stage: deal.stage,
      probability: deal.probability,
      expected_close_date: deal.expected_close_date || '',
      notes: deal.notes || ''
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (confirm('¿Estás seguro de eliminar este deal?')) {
      try {
        await deleteCrmDeal(id);
        fetchData();
      } catch (error) {
        console.error('Error deleting deal:', error);
      }
    }
  };

  const handleMoveDeal = async (dealId: string, newStage: string) => {
    try {
      await updateCrmDeal(dealId, { stage: newStage });
      fetchData();
    } catch (error) {
      console.error('Error moving deal:', error);
    }
  };

  const stageOptions = pipeline.map((stage) => ({ value: stage.id, label: stage.name }));
  const allDeals = pipeline.flatMap((stage) =>
    (stage.deals || []).map((deal: any) => ({
      ...deal,
      stageName: stage.name,
      stageColor: stage.color,
    }))
  ).sort((a, b) =>
    new Date(b.updated_at || b.created_at || 0).getTime() -
    new Date(a.updated_at || a.created_at || 0).getTime()
  );
  const totalValue = allDeals.reduce((sum: number, deal: any) => sum + Number(deal.value || 0), 0);
  const formatCurrency = (value: any) => `S/. ${Number(value || 0).toLocaleString('es-PE')}`;
  const formatDate = (value?: string) => value ? new Date(value).toLocaleDateString('es-ES') : 'Sin fecha';

  const renderDealCard = (deal: any) => (
    <div
      key={deal.id}
      className="bg-white dark:bg-slate-900 rounded-xl p-4 shadow-sm border border-slate-200 dark:border-slate-700 hover:shadow-md transition-shadow"
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <h4 className={LIST_PRIMARY}>{deal.name}</h4>
        <KebabMenu actions={[
          { label: 'Editar', icon: <Edit className="w-3.5 h-3.5" />, onClick: () => handleEdit(deal) },
          { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => handleDelete(deal.id), variant: 'danger' },
        ]} />
      </div>

      {deal.crm_clients && (
        <div className="flex items-center gap-2 mb-2 text-slate-500 dark:text-slate-400">
          <Building2 className="w-3.5 h-3.5 shrink-0" />
          <span className={`${LIST_SECONDARY} truncate`}>
            {deal.crm_clients.company || deal.crm_clients.name}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-1 text-slate-900 dark:text-white">
          <DollarSign className="w-3.5 h-3.5 text-accent-500 shrink-0" />
          <span className={`${LIST_CELL} font-bold`}>{formatCurrency(deal.value)}</span>
        </div>
        <div className="flex items-center gap-2">
          {deal.outcome === 'won' && (
            <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500">Ganado</span>
          )}
          {deal.outcome === 'lost' && (
            <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md bg-red-500/10 text-red-500">Perdido</span>
          )}
          <span className={LIST_SECONDARY}>{deal.probability}%</span>
        </div>
      </div>

      {deal.expected_close_date && (
        <div className={`${LIST_SECONDARY} flex items-center gap-1.5`}>
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Cierre: {formatDate(deal.expected_close_date)}
        </div>
      )}

      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700">
        <Dropdown
          value={deal.stage}
          onChange={(v) => handleMoveDeal(deal.id, v)}
          options={stageOptions}
        />
      </div>
    </div>
  );

  const columns = [
    {
      key: 'deal',
      header: 'Deal',
      render: (_: any, deal: any) => (
        <div>
          <p className={LIST_PRIMARY}>{deal.name}</p>
          <p className={`${LIST_SECONDARY} mt-0.5`}>Creado: {formatDate(deal.created_at)}</p>
        </div>
      ),
    },
    {
      key: 'client',
      header: 'Cliente',
      render: (_: any, deal: any) => deal.crm_clients?.company || deal.crm_clients?.name || 'Sin cliente',
    },
    {
      key: 'stage',
      header: 'Etapa',
      render: (_: any, deal: any) => (
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: deal.stageColor }} />
          {deal.stageName}
        </span>
      ),
    },
    {
      key: 'value',
      header: 'Valor',
      render: (_: any, deal: any) => <span className="font-bold text-slate-900 dark:text-white">{formatCurrency(deal.value)}</span>,
    },
    {
      key: 'probability',
      header: 'Probabilidad',
      render: (_: any, deal: any) => `${deal.probability}%`,
    },
    {
      key: 'expected_close_date',
      header: 'Fecha de cierre',
      render: (_: any, deal: any) => formatDate(deal.expected_close_date),
    },
    {
      key: 'updated_at',
      header: 'Última actualización',
      render: (_: any, deal: any) => formatDate(deal.updated_at),
    },
    {
      key: 'actions',
      header: '',
      className: 'w-12',
      render: (_: any, deal: any) => (
        <KebabMenu actions={[
          { label: 'Editar', icon: <Edit className="w-3.5 h-3.5" />, onClick: () => handleEdit(deal) },
          { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => handleDelete(deal.id), variant: 'danger' },
        ]} />
      ),
    },
  ];

  if (loading) {
    return (
      <PageContainer>
        <PageBody scrollable={true}>
          <div className="flex items-center justify-center h-64">
            <div className="text-gray-500">Cargando pipeline...</div>
          </div>
        </PageBody>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader 
        title="Embudo de"
        highlight="ventas"
        description="Gestiona oportunidades por etapa y da seguimiento a tu embudo comercial."
        icon={Kanban}
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={pipeline.reduce((a: any, s: any) => a + (s.deals?.length || 0), 0)} />
            <HeaderButton onClick={() => setShowModal(true)} icon={<Plus className="w-4 h-4" />}>
              Nuevo Deal
            </HeaderButton>
          </div>
        }
      />

      <PageBody scrollable={true}>
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Vista del pipeline"
            className="flex w-full items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:w-auto"
          >
            {[
              { id: 'horizontal' as const, label: 'Horizontal', icon: Columns3 },
              { id: 'vertical' as const, label: 'Vertical', icon: Rows3 },
              { id: 'all' as const, label: 'Todos', icon: List },
            ].map((option) => {
              const Icon = option.icon;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setViewMode(option.id)}
                  aria-pressed={viewMode === option.id}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold transition-all sm:flex-none sm:gap-2 sm:px-3 ${
                    viewMode === option.id
                      ? 'bg-accent-500/10 text-accent-600 dark:text-accent-400'
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>{allDeals.length} deals</span>
            <span>Valor total: <strong className="text-slate-900 dark:text-white">{formatCurrency(totalValue)}</strong></span>
          </div>
        </div>

        {viewMode === 'all' ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <DataTable
              columns={columns}
              data={allDeals}
              emptyMessage="Todavía no hay deals registrados"
            />
          </div>
        ) : viewMode === 'horizontal' ? (
          <div className="flex gap-4 overflow-x-auto pb-4">
            {pipeline.map((stage) => {
              const deals = stage.deals || [];
              const stageTotal = deals.reduce((sum: number, deal: any) => sum + Number(deal.value || 0), 0);
              return (
                <div key={stage.id} className="w-[19rem] flex-shrink-0 rounded-2xl border border-slate-200 bg-slate-100/70 p-4 dark:border-slate-700 dark:bg-slate-800/60 sm:w-80">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: stage.color }} />
                      <h3 className={LIST_PRIMARY}>{stage.name}</h3>
                    </div>
                    <span className={`${LIST_SECONDARY} rounded-full bg-white px-2 py-1 font-bold dark:bg-slate-700`}>
                      {deals.length}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {deals.map(renderDealCard)}
                    {deals.length === 0 && (
                      <div className={`py-8 text-center ${LIST_SECONDARY}`}>
                        No hay deals en esta etapa
                      </div>
                    )}
                  </div>

                  <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700">
                    <div className="flex items-center justify-between gap-3">
                      <span className={LIST_SECONDARY}>Total etapa:</span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{formatCurrency(stageTotal)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            {pipeline.map((stage, index) => {
              const deals = stage.deals || [];
              const stageTotal = deals.reduce((sum: number, deal: any) => sum + Number(deal.value || 0), 0);
              return (
                <section key={stage.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-700 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-black text-slate-500 shadow-sm dark:bg-slate-700 dark:text-slate-300">
                        {index + 1}
                      </span>
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: stage.color }} />
                      <h3 className={LIST_PRIMARY}>{stage.name}</h3>
                      <span className={`${LIST_SECONDARY} rounded-full bg-white px-2 py-1 font-bold dark:bg-slate-700`}>
                        {deals.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className={LIST_SECONDARY}>Total etapa</span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{formatCurrency(stageTotal)}</span>
                    </div>
                  </div>

                  {deals.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-2 2xl:grid-cols-3">
                      {deals.map(renderDealCard)}
                    </div>
                  ) : (
                    <div className={`px-4 py-8 text-center ${LIST_SECONDARY}`}>
                      No hay deals en esta etapa
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {/* Modal */}
        <Modal
          open={showModal}
          onClose={() => { setShowModal(false); setEditingDeal(null); setFormData({ client_id: '', name: '', value: 0, stage: 'prospecting', probability: 10, expected_close_date: '', notes: '' }); }}
          title={editingDeal ? 'Editar Deal' : 'Nuevo Deal'}
          icon={<div className="w-10 h-10 bg-gradient-to-br from-accent-500 to-accent-600 rounded-xl flex items-center justify-center shadow-lg"><Goal className="w-5 h-5 text-black" /></div>}
          footer={
            <div className="flex gap-3">
              <button type="button" onClick={() => { setShowModal(false); setEditingDeal(null); setFormData({ client_id: '', name: '', value: 0, stage: 'prospecting', probability: 10, expected_close_date: '', notes: '' }); }}
                className="flex-1 h-11 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-200 dark:hover:bg-slate-700 transition-all">
                Cancelar
              </button>
              <button type="submit" form="deal-form"
                className="flex-1 h-11 bg-gradient-to-r from-accent-500 to-accent-600 hover:from-accent-600 hover:to-accent-700 text-black rounded-xl font-black text-[10px] uppercase tracking-widest transition-all shadow-md">
                {editingDeal ? 'Actualizar' : 'Crear'}
              </button>
            </div>
          }
        >
          <form id="deal-form" onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Cliente <span className="text-red-400">*</span></label>
              <Dropdown
                value={formData.client_id}
                onChange={(v) => setFormData({ ...formData, client_id: v })}
                placeholder="Seleccionar cliente"
                options={clients.map(client => ({ value: client.id, label: `${client.name}${client.company ? ` (${client.company})` : ''}` }))}
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Nombre del Deal <span className="text-red-400">*</span></label>
              <input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all" />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Valor ($)</label>
              <input type="number" value={formData.value} onChange={(e) => setFormData({ ...formData, value: parseFloat(e.target.value) || 0 })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all" />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Etapa</label>
              <Dropdown
                value={formData.stage}
                onChange={(v) => setFormData({ ...formData, stage: v })}
                options={stageOptions}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Probabilidad (%)</label>
                <input type="number" min="0" max="100" value={formData.probability} onChange={(e) => setFormData({ ...formData, probability: parseInt(e.target.value) || 0 })}
                  className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all" />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Fecha cierre</label>
                <DatePicker
                  value={formData.expected_close_date ? dayjs(formData.expected_close_date) : null}
                  onChange={(v) => setFormData({ ...formData, expected_close_date: v?.format('YYYY-MM-DD') || '' })}
                  slotProps={{ textField: { size: 'small', sx: { '& .MuiInputBase-root': { height: '40px', borderRadius: '12px', backgroundColor: '#fff', border: '1px solid #e2e8f0', fontSize: '14px' } } } }}
                  sx={{ width: '100%' }}
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Notas</label>
              <textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={3}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all resize-none" />
            </div>
          </form>
        </Modal>
      </PageBody>
    </PageContainer>
  );
};

