import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, FileText, Eye, Trash2, Send, Copy, Edit3, X, Percent, Calendar, ClipboardList, ShoppingCart, History, ListFilter, CheckCircle2, XCircle } from 'lucide-react';
import { CompactPageHeader, PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ResponsiveList, ResponsiveColumn } from '../../../components/ui/ResponsiveList';
import { ErrorState } from '../../../components/ui/ErrorState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { TableCard } from '../../../components/ui/TableCard';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { CollectionToolbar, useCollectionView } from '../../../components/ui/CollectionToolbar';
import { LIST_SECONDARY, LIST_PRIMARY } from '../../../components/ui/listStyles';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Modal } from '../../../components/ui/Modal';
import { CountBadge } from '../../../components/ui/CountBadge';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useNotifications } from '../../../contexts/NotificationContext';
import { getQuotes, createQuote, updateQuote, deleteQuote, createOrder } from '../../../services/api';
import { formatCurrency } from '../../../utils/currency';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { Can } from '../../../components/auth/Can';

interface QuoteItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

interface HistoryEntry {
  date: string;
  action: string;
  user: string;
}

interface Quote {
  id: string;
  number: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  date: string;
  expiryDate: string;
  status: 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired';
  items: QuoteItem[];
  taxRate: number;
  discount: number;
  notes: string;
  createdBy: string;
  history: HistoryEntry[];
}

const fmt = (n: number) => formatCurrency(n);
const calcSubtotal = (items: QuoteItem[]) => items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
const calcTax = (sub: number, rate: number) => sub * (rate / 100);
const calcTotal = (sub: number, tax: number, disc: number) => sub + tax - disc;

let nextItemId = 100;
const emptyItem = (): QuoteItem => ({ id: String(nextItemId++), description: '', quantity: 1, unitPrice: 0 });
const emptyItems = (): QuoteItem[] => [emptyItem()];

const today = () => new Date().toISOString().split('T')[0];
const future = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().split('T')[0]; };
const nextNumber = (quotes: Quote[]) => `COT-${new Date().getFullYear()}-${String(quotes.length + 1).padStart(3, '0')}`;

const STATUS_OPTIONS = [
  { value: 'all', label: 'Todos los estados', icon: ListFilter },
  { value: 'draft', label: 'Borrador', icon: FileText },
  { value: 'sent', label: 'Enviado', icon: Send },
  { value: 'accepted', label: 'Aceptado', icon: CheckCircle2 },
  { value: 'rejected', label: 'Rechazado', icon: XCircle },
  { value: 'expired', label: 'Vencido', icon: Calendar },
];

const mapQuote = (row: any): Quote => ({
  id: row.id,
  number: row.number,
  clientName: row.client_name,
  clientEmail: row.client_email || '',
  clientPhone: row.client_phone || '',
  date: row.quote_date,
  expiryDate: row.expiry_date,
  status: row.status,
  items: (row.quote_items || []).map((i: any) => ({
    id: i.id,
    description: i.description,
    quantity: Number(i.quantity || 0),
    unitPrice: Number(i.unit_price || 0),
  })),
  taxRate: Number(row.tax_rate || 0),
  discount: Number(row.discount || 0),
  notes: row.notes || '',
  createdBy: row.created_by || 'Admin',
  history: row.history || [],
});

export const Cotizaciones = () => {
  const { addNotification } = useNotifications();
  const { can } = usePermissions();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const view = useCollectionView('quotes');
  const [order, setOrder] = useState('recent');
  const [currentPage, setCurrentPage] = useState(1);
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();
  const quotesQuery = useQuery({
    queryKey: queryKeys.quotes.list(organizationId),
    queryFn: async () => {
      const rows = await getQuotes();
      return (Array.isArray(rows) ? rows : []).map(mapQuote);
    },
  });
  const quotes = quotesQuery.data || [];
  const loading = quotesQuery.isLoading;
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState<Quote | null>(null);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Quote | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const [formClientName, setFormClientName] = useState('');
  const [formClientEmail, setFormClientEmail] = useState('');
  const [formClientPhone, setFormClientPhone] = useState('');
  const [formExpiryDate, setFormExpiryDate] = useState(future(30));
  const [formItems, setFormItems] = useState<QuoteItem[]>(emptyItems());
  const [formTaxRate, setFormTaxRate] = useState(21);
  const [formDiscount, setFormDiscount] = useState(0);
  const [formNotes, setFormNotes] = useState('');

  const formSubtotal = useMemo(() => calcSubtotal(formItems), [formItems]);
  const formTax = useMemo(() => calcTax(formSubtotal, formTaxRate), [formSubtotal, formTaxRate]);
  const formTotal = useMemo(() => calcTotal(formSubtotal, formTax, formDiscount), [formSubtotal, formTax, formDiscount]);

  const itemsSignature = (items: QuoteItem[]) =>
    JSON.stringify(items.map(i => ({ d: i.description.trim(), q: i.quantity, p: i.unitPrice })));

  // Detecta cambios sin guardar para confirmar antes de cerrar el modal.
  const formDirty = useMemo(() => {
    if (!showCreateModal) return false;
    if (editingQuote) {
      return formClientName !== editingQuote.clientName
        || formClientEmail !== editingQuote.clientEmail
        || formClientPhone !== editingQuote.clientPhone
        || formExpiryDate !== editingQuote.expiryDate
        || formTaxRate !== editingQuote.taxRate
        || formDiscount !== editingQuote.discount
        || formNotes !== editingQuote.notes
        || itemsSignature(formItems) !== itemsSignature(editingQuote.items);
    }
    return formClientName.trim() !== '' || formClientEmail.trim() !== '' || formClientPhone.trim() !== ''
      || formNotes.trim() !== '' || formDiscount !== 0 || formTaxRate !== 21
      || formItems.length !== 1
      || formItems.some(i => i.description.trim() !== '' || i.quantity !== 1 || i.unitPrice !== 0);
  }, [showCreateModal, editingQuote, formClientName, formClientEmail, formClientPhone, formExpiryDate, formTaxRate, formDiscount, formNotes, formItems]);

  const closeForm = () => { setShowCreateModal(false); setEditingQuote(null); };
  const requestCloseForm = () => {
    if (saving) return;
    if (formDirty) setConfirmDiscard(true);
    else closeForm();
  };

  const itemsPerPage = 8;

  const totals = useMemo(() => {
    const totalAmount = quotes.reduce((s, q) => s + calcTotal(calcSubtotal(q.items), calcTax(calcSubtotal(q.items), q.taxRate), q.discount), 0);
    return {
      totalAmount,
      draftCount: quotes.filter(q => q.status === 'draft').length,
      sentCount: quotes.filter(q => q.status === 'sent').length,
      acceptedCount: quotes.filter(q => q.status === 'accepted').length,
      expiredCount: quotes.filter(q => q.status === 'expired').length,
    };
  }, [quotes]);

  const filtered = useMemo(() => {
    let result = quotes.filter(q =>
      q.number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      q.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      q.clientEmail.toLowerCase().includes(searchTerm.toLowerCase())
    );
    if (filterStatus !== 'all') result = result.filter(q => q.status === filterStatus);
    return result.sort((a, b) => order === 'client'
      ? a.clientName.localeCompare(b.clientName, 'es')
      : order === 'expiry' ? String(a.expiryDate).localeCompare(String(b.expiryDate)) : String(b.date).localeCompare(String(a.date)));
  }, [quotes, searchTerm, filterStatus, order]);

  const totalPages = Math.ceil(filtered.length / itemsPerPage);
  const visiblePage = Math.min(totalPages || 1, currentPage);
  const paginated = filtered.slice((visiblePage - 1) * itemsPerPage, visiblePage * itemsPerPage);

  const addHistory = (_quote: Quote, action: string): HistoryEntry => ({ date: today(), action, user: 'Admin' });

  const refreshQuotes = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.quotes.list(organizationId) });

  const handleDelete = async () => {
    if (!confirmDelete || deleting) return;
    const target = confirmDelete;
    setDeleting(true);
    try {
      await deleteQuote(target.id);
      setConfirmDelete(null);
      refreshQuotes();
      addNotification({ scope: 'user', category: 'general', type: 'warning', title: 'Cotización eliminada', message: `Cotización ${target.number} eliminada` });
    } catch (err) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo eliminar la cotización.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleSend = async (quote: Quote) => {
    try {
      await updateQuote(quote.id, {
        status: 'sent',
        history: [...quote.history, addHistory(quote, 'Enviada al cliente')],
      });
      refreshQuotes();
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cotización enviada', message: `Cotización ${quote.number} enviada al cliente` });
    } catch (err) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo enviar la cotización.' });
    }
  };

  const handleMarkAccepted = async (quote: Quote) => {
    try {
      await updateQuote(quote.id, {
        status: 'accepted',
        history: [...quote.history, addHistory(quote, 'Aceptada por el cliente')],
      });
      refreshQuotes();
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cotización aceptada', message: `Cotización ${quote.number} marcada como aceptada` });
      setShowDetailModal(null);
    } catch (err) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo actualizar la cotización.' });
    }
  };

  const handleMarkRejected = async (quote: Quote) => {
    try {
      await updateQuote(quote.id, {
        status: 'rejected',
        history: [...quote.history, addHistory(quote, 'Rechazada por el cliente')],
      });
      refreshQuotes();
      addNotification({ scope: 'user', category: 'general', type: 'warning', title: 'Cotización rechazada', message: `Cotización ${quote.number} marcada como rechazada` });
      setShowDetailModal(null);
    } catch (err) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo actualizar la cotización.' });
    }
  };

  const handleDuplicate = async (quote: Quote) => {
    try {
      const newNumber = nextNumber(quotes);
      await createQuote({
        number: newNumber,
        clientName: quote.clientName,
        clientEmail: quote.clientEmail,
        clientPhone: quote.clientPhone,
        date: today(),
        expiryDate: quote.expiryDate,
        status: 'draft',
        items: quote.items.map(i => ({ description: i.description, quantity: i.quantity, unitPrice: i.unitPrice })),
        taxRate: quote.taxRate,
        discount: quote.discount,
        notes: quote.notes,
        createdBy: 'Admin',
        history: [{ date: today(), action: 'Duplicada desde ' + quote.number, user: 'Admin' }],
      });
      refreshQuotes();
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cotización duplicada', message: `Cotización duplicada como ${newNumber}` });
    } catch (err) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo duplicar la cotización.' });
    }
  };

  const handleConvertToOrder = async (quote: Quote) => {
    try {
      const sub = calcSubtotal(quote.items);
      const total = calcTotal(sub, calcTax(sub, quote.taxRate), quote.discount);
      const created = await createOrder({
        customer: quote.clientName,
        items: quote.items.length,
        total,
        status: 'pending',
        date: today(),
        channel: 'WhatsApp',
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(organizationId) });
      addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Pedido creado', message: `Pedido ${created.id} creado desde ${quote.number}` });
      setShowDetailModal(null);
    } catch (err) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo crear el pedido.' });
    }
  };

  const openCreate = () => {
    setEditingQuote(null);
    setFormClientName(''); setFormClientEmail(''); setFormClientPhone('');
    setFormExpiryDate(future(30)); setFormItems(emptyItems());
    setFormTaxRate(21); setFormDiscount(0); setFormNotes('');
    setShowCreateModal(true);
  };

  const openEdit = (quote: Quote) => {
    setEditingQuote(quote);
    setFormClientName(quote.clientName); setFormClientEmail(quote.clientEmail); setFormClientPhone(quote.clientPhone);
    setFormExpiryDate(quote.expiryDate); setFormItems(quote.items.map(i => ({ ...i })));
    setFormTaxRate(quote.taxRate); setFormDiscount(quote.discount); setFormNotes(quote.notes);
    setShowCreateModal(true);
  };

  const handleSave = async () => {
    if (!formClientName.trim()) { addNotification({ scope: 'user', category: 'general', type: 'warning', title: 'Campo requerido', message: 'El nombre del cliente es obligatorio' }); return; }
    if (formItems.length === 0 || formItems.every(i => !i.description.trim())) { addNotification({ scope: 'user', category: 'general', type: 'warning', title: 'Items vacíos', message: 'Agrega al menos un item válido' }); return; }
    if (saving) return;
    setSaving(true);
    try {
      if (editingQuote) {
        await updateQuote(editingQuote.id, {
          clientName: formClientName,
          clientEmail: formClientEmail,
          clientPhone: formClientPhone,
          expiryDate: formExpiryDate,
          items: formItems.map(i => ({ description: i.description, quantity: i.quantity, unitPrice: i.unitPrice })),
          taxRate: formTaxRate,
          discount: formDiscount,
          notes: formNotes,
          history: [...editingQuote.history, addHistory(editingQuote, 'Editada')],
        });
        refreshQuotes();
        addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cotización actualizada', message: `Cotización ${editingQuote.number} actualizada correctamente` });
      } else {
        const newNumber = nextNumber(quotes);
        await createQuote({
          number: newNumber,
          clientName: formClientName,
          clientEmail: formClientEmail,
          clientPhone: formClientPhone,
          date: today(),
          expiryDate: formExpiryDate,
          status: 'draft',
          items: formItems.map(i => ({ description: i.description, quantity: i.quantity, unitPrice: i.unitPrice })),
          taxRate: formTaxRate,
          discount: formDiscount,
          notes: formNotes,
          createdBy: 'Admin',
          history: [{ date: today(), action: 'Creada', user: 'Admin' }],
        });
        refreshQuotes();
        addNotification({ scope: 'user', category: 'general', type: 'success', title: 'Cotización creada', message: `Cotización ${newNumber} creada correctamente` });
      }
    } catch (err) {
      addNotification({ scope: 'user', category: 'general', type: 'error', title: 'Error', message: 'No se pudo guardar la cotización.' });
      return;
    } finally {
      setSaving(false);
    }
    setShowCreateModal(false); setEditingQuote(null);
  };

  const updateItem = (id: string, field: keyof QuoteItem, value: string | number) => {
    setFormItems(prev => prev.map(i => i.id === id ? { ...i, [field]: field === 'description' ? String(value) : Math.max(0, Number(value) || 0) } : i));
  };

  const removeItem = (id: string) => {
    setFormItems(prev => prev.length > 1 ? prev.filter(i => i.id !== id) : prev);
  };

  const addItem = () => {
    setFormItems(prev => [...prev, emptyItem()]);
  };

  const columns: ResponsiveColumn<Quote>[] = [
    { key: 'clientName', header: 'Cliente', render: (_, row) => (
      <div><p className={LIST_PRIMARY}>{row.clientName}</p><p className={LIST_SECONDARY}>{row.number}</p></div>
    ) },
    { key: 'status', header: 'Estado', render: (_, row) => <StatusBadge status={row.status} size="sm" /> },
    { key: 'date', mobilePriority: 'low', header: 'Fecha', render: (_, row) => new Date(row.date).toLocaleDateString('es-PE') },
    { key: 'expiryDate', header: 'Vence', render: (_, row) => {
      const remaining = Math.ceil((new Date(row.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      return <span className={remaining < 0 ? 'text-red-500 font-semibold' : remaining < 7 ? 'text-amber-500' : ''}>{new Date(row.expiryDate).toLocaleDateString('es-PE')}</span>;
    }},
    { key: 'total', header: 'Total', render: (_, row) => {
      const sub = calcSubtotal(row.items); const t = calcTotal(sub, calcTax(sub, row.taxRate), row.discount);
      return <span className="font-semibold text-slate-900 dark:text-white">{fmt(t)}</span>;
    }},
    { key: 'items', header: 'Items', render: (_, row) => <span className="text-slate-500">{row.items.length}</span> },
  ];

  if (loading) return <PageLoader sectionName="Cotizaciones" />;

  if (quotesQuery.isError) {
    return (
      <PageContainer>
        <PageHeader
          title="Cotizaciones"
          description="Gestiona tus presupuestos y cotizaciones."
          icon={FileText}
        />
        <PageBody>
          <ErrorState
            title="No se pudieron cargar las cotizaciones"
            message="Vuelve a intentarlo. Si el problema continúa, revisa tu conexión o permisos."
            onRetry={() => { void quotesQuery.refetch(); }}
          />
        </PageBody>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageBody className="pt-4">
        <CompactPageHeader title="Cotizaciones" action={
        <div className="flex items-center gap-3">

          <Can permission="quotes.manage">
            <HeaderButton variant="primary" onClick={openCreate} icon={<Plus className="w-4 h-4" />}>
              Nueva Cotización
            </HeaderButton>
          </Can>
        </div>
        }>
          <div className="flex items-center gap-3"><span className="crm-title">Cotizaciones</span><CountBadge count={filtered.length} /></div>
        </CompactPageHeader>
        {!!quotes.length && (
          <dl className="card-panel mb-4 grid grid-cols-2 gap-3 p-4 md:grid-cols-5">
            {[
              ['Total cotizado', fmt(totals.totalAmount)], ['Borradores', totals.draftCount],
              ['Enviadas', totals.sentCount], ['Aceptadas', totals.acceptedCount], ['Vencidas', totals.expiredCount],
            ].map(([label, value]) => (
              <div key={label}><dt className={LIST_SECONDARY}>{label}</dt><dd className={LIST_PRIMARY}>{value}</dd></div>
            ))}
          </dl>
        )}
        <TableCard>
          <CollectionToolbar view={view} search={searchTerm} placeholder="Buscar por número, cliente o correo" count={filtered.length}
            onSearch={value => { setSearchTerm(value); setCurrentPage(1); }}
            filters={[{ label: 'Estado', value: filterStatus, options: STATUS_OPTIONS,
              onChange: value => { setFilterStatus(value); setCurrentPage(1); } }]}
            order={{ label: 'Ordenar por', value: order, onChange: value => { setOrder(value); setCurrentPage(1); },
              options: [{ value: 'recent', label: 'Más recientes' }, { value: 'expiry', label: 'Vencimiento' }, { value: 'client', label: 'Cliente A–Z' }] }} />
          <ResponsiveList data={paginated} columns={columns} view={view.value} getId={row => row.id}
            onRowClick={row => setShowDetailModal(row)}
            actions={row => [{ element: (
              <KebabMenu actions={[
          { label: 'Ver detalle', icon: <Eye className="w-3.5 h-3.5" />, onClick: () => setShowDetailModal(row) },
          ...(can('quotes.manage') ? [
            { label: 'Editar', icon: <Edit3 className="w-3.5 h-3.5" />, onClick: () => openEdit(row) },
            ...(row.status === 'draft' ? [{ label: 'Enviar', icon: <Send className="w-3.5 h-3.5" />, onClick: () => handleSend(row) }] : []),
            { label: 'Duplicar', icon: <Copy className="w-3.5 h-3.5" />, onClick: () => handleDuplicate(row) },
            { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => setConfirmDelete(row), variant: 'danger' as const },
          ] : []),
        ]} />
            ) }]}
            emptyState={<EmptyState
                className="col-span-full"
                icon={FileText}
                title={quotes.length > 0 ? 'No encontramos coincidencias' : 'Aún no hay cotizaciones'}
                description={quotes.length > 0
                  ? 'Prueba otra búsqueda o cambia el filtro de estado.'
                  : 'Crea una cotización para preparar y dar seguimiento a una propuesta.'}
                actionLabel={quotes.length > 0 ? 'Limpiar búsqueda y filtro' : can('quotes.manage') ? 'Nueva cotización' : undefined}
                onAction={quotes.length > 0
                  ? () => { setSearchTerm(''); setFilterStatus('all'); setCurrentPage(1); }
                  : can('quotes.manage') ? openCreate : undefined}
              />}
            pagination={{ currentPage: visiblePage, totalPages, onPageChange: setCurrentPage }} />
        </TableCard>
      </PageBody>

      {/* Create / Edit Modal */}
      <Modal open={showCreateModal} loading={saving} onClose={requestCloseForm}
        title={editingQuote ? `Editar ${editingQuote.number}` : 'Nueva Cotización'}
        subtitle={editingQuote ? 'Modifica los datos del presupuesto' : 'Completa los datos del presupuesto'}
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><FileText className="w-5 h-5 text-accent-600" /></div>} size="lg"
        footer={
          <div className="flex gap-3">
            <Button variant="outline" onClick={requestCloseForm} disabled={saving} className="flex-1">
              Cancelar
            </Button>
            <Button isLoading={saving} onClick={handleSave} className="flex-1">
              {editingQuote ? 'Guardar Cambios' : 'Crear Cotización'}
            </Button>
          </div>
        }>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">Cliente *</p>
              <input value={formClientName} onChange={e => setFormClientName(e.target.value)} placeholder="Nombre del cliente" className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">Email</p>
              <input value={formClientEmail} onChange={e => setFormClientEmail(e.target.value)} placeholder="cliente@email.com" className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">Teléfono</p>
              <input value={formClientPhone} onChange={e => setFormClientPhone(e.target.value)} placeholder="+51 999 888 777" className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">Válido hasta</p>
              <input type="date" value={formExpiryDate} onChange={e => setFormExpiryDate(e.target.value)} className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">Items</p>
              <button onClick={addItem} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-accent-600 dark:text-accent-400 bg-accent-500/10 hover:bg-accent-500/20 rounded-lg transition-all"><Plus className="w-3.5 h-3.5" /> Agregar</button>
            </div>
            <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_5rem_7.5rem_6rem_2rem] gap-2 px-1 mb-1">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Descripción</span>
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-center">Cantidad</span>
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Precio unit.</span>
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Total</span>
              <span />
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {formItems.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center gap-2">
                  <input aria-label="Descripción del item" value={item.description} onChange={e => updateItem(item.id, 'description', e.target.value)} placeholder="Descripción" className="w-full sm:flex-1 sm:min-w-0 px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
                  <input aria-label="Cantidad" type="number" min={0} value={item.quantity || ''} onChange={e => updateItem(item.id, 'quantity', e.target.value)} placeholder="Cant." className="w-20 px-2 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white text-center" />
                  <input aria-label="Precio unitario" type="number" min={0} step="0.01" value={item.unitPrice || ''} onChange={e => updateItem(item.id, 'unitPrice', e.target.value)} placeholder="S/. 0.00" className="w-28 px-2 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white text-right" />
                  <span className="text-sm font-semibold text-slate-600 dark:text-slate-300 w-24 text-right">{fmt(item.quantity * item.unitPrice)}</span>
                  <button aria-label="Quitar item" onClick={() => removeItem(item.id)} className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-all shrink-0"><X className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">IVA (%)</p>
              <div className="relative">
                <Percent className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input type="number" value={formTaxRate || ''} onChange={e => setFormTaxRate(Number(e.target.value) || 0)} className="w-full pl-9 pr-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white" />
              </div>
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">Descuento (S/.)</p>
              <input type="number" value={formDiscount || ''} onChange={e => setFormDiscount(Number(e.target.value) || 0)} className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white" />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-slate-700/50 space-y-0.5">
            <div className="flex justify-between text-xs"><span className="text-slate-500">Subtotal</span><span className="font-semibold text-slate-700 dark:text-slate-300">{fmt(formSubtotal)}</span></div>
            {formDiscount > 0 && <div className="flex justify-between text-xs"><span className="text-slate-500">Descuento</span><span className="font-semibold text-red-500">-{fmt(formDiscount)}</span></div>}
            <div className="flex justify-between text-xs"><span className="text-slate-500">IVA ({formTaxRate}%)</span><span className="font-semibold text-slate-700 dark:text-slate-300">{fmt(formTax)}</span></div>
            <div className="flex justify-between text-sm pt-1.5 border-t border-slate-200 dark:border-slate-700"><span className="font-bold text-slate-900 dark:text-white">Total</span><span className="font-black text-accent-500">{fmt(formTotal)}</span></div>
          </div>

          <div>
            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">Notas</p>
            <textarea value={formNotes} onChange={e => setFormNotes(e.target.value)} rows={2} placeholder="Condiciones, observaciones..." className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-accent-500/50 focus:ring-4 focus:ring-accent-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60 resize-none" />
          </div>

        </div>
      </Modal>

      {/* Detail Modal */}
      <Modal open={!!showDetailModal} onClose={() => setShowDetailModal(null)}
        title={showDetailModal?.number || ''} subtitle={showDetailModal?.clientName || ''}
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><FileText className="w-5 h-5 text-accent-600" /></div>} size="lg">
        {showDetailModal && (() => {
          const sub = calcSubtotal(showDetailModal.items);
          const tax = calcTax(sub, showDetailModal.taxRate);
          const total = calcTotal(sub, tax, showDetailModal.discount);
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Cliente</p>
                  <p className="font-semibold text-slate-900 dark:text-white">{showDetailModal.clientName}</p>
                  <p className="text-slate-500 text-xs">{showDetailModal.clientEmail}</p>
                  <p className="text-slate-500 text-xs">{showDetailModal.clientPhone}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Estado</p>
                  <StatusBadge status={showDetailModal.status} size="md" dot />
                  <p className="text-[10px] text-slate-400 mt-2">Creado por: {showDetailModal.createdBy}</p>
                </div>
                <div>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Fecha</p>
                  <p className="text-slate-700 dark:text-slate-300">{new Date(showDetailModal.date).toLocaleDateString('es-PE')}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Válido hasta</p>
                  <p className="text-slate-700 dark:text-slate-300">{new Date(showDetailModal.expiryDate).toLocaleDateString('es-PE')}</p>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Items</p>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700/50 overflow-x-auto">
                  <table className="w-full min-w-[400px] text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 text-[10px] font-bold uppercase tracking-widest">
                      <tr><th className="px-3 py-2">Descripción</th><th className="px-3 py-2 text-center">Cant</th><th className="px-3 py-2 text-right">P. Unit</th><th className="px-3 py-2 text-right">Total</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {showDetailModal.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2 text-slate-700 dark:text-slate-300 font-medium">{item.description}</td>
                          <td className="px-3 py-2 text-center text-slate-500">{item.quantity}</td>
                          <td className="px-3 py-2 text-right text-slate-500">{fmt(item.unitPrice)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-white">{fmt(item.quantity * item.unitPrice)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {showDetailModal.notes && (
                <div>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Notas</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-white/5 rounded-xl p-3">{showDetailModal.notes}</p>
                </div>
              )}

              <div className="border-t border-slate-200 dark:border-slate-700 pt-3 space-y-1">
                <div className="flex justify-between text-sm"><span className="text-slate-500">Subtotal</span><span className="font-semibold text-slate-700 dark:text-slate-300">{fmt(sub)}</span></div>
                {showDetailModal.discount > 0 && <div className="flex justify-between text-sm"><span className="text-slate-500">Descuento</span><span className="font-semibold text-red-500">-{fmt(showDetailModal.discount)}</span></div>}
                <div className="flex justify-between text-sm"><span className="text-slate-500">IVA ({showDetailModal.taxRate}%)</span><span className="font-semibold text-slate-700 dark:text-slate-300">{fmt(tax)}</span></div>
                <div className="flex justify-between text-base pt-2 border-t border-slate-200 dark:border-slate-700"><span className="font-bold text-slate-900 dark:text-white">Total</span><span className="font-black text-accent-500 text-lg">{fmt(total)}</span></div>
              </div>

              {showDetailModal.history.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1"><History className="w-3 h-3" /> Historial</p>
                  <div className="space-y-1">
                    {showDetailModal.history.map((h, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs">
                        <span className="w-2 h-2 rounded-full bg-accent-500/50 shrink-0" />
                        <span className="text-slate-400 w-20 shrink-0">{new Date(h.date).toLocaleDateString('es-PE')}</span>
                        <span className="text-slate-600 dark:text-slate-400">{h.action}</span>
                        <span className="text-slate-400 ml-auto">{h.user}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex gap-2 flex-wrap">
                <Can permission="quotes.manage">
                {showDetailModal.status === 'draft' && (
                  <button onClick={() => { handleSend(showDetailModal); setShowDetailModal(null); }} className="flex items-center justify-center gap-1.5 px-4 py-3 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-xs font-black uppercase tracking-widest rounded-xl hover:opacity-90 transition-all shadow-md"><Send className="w-3.5 h-3.5" /> Enviar</button>
                )}
                {showDetailModal.status === 'sent' && (
                  <>
                    <button onClick={() => handleMarkAccepted(showDetailModal)} className="flex items-center justify-center gap-1.5 px-4 py-3 bg-emerald-500 text-white text-xs font-black uppercase tracking-widest rounded-xl hover:opacity-90 transition-all shadow-md"><ClipboardList className="w-3.5 h-3.5" /> Aceptar</button>
                    <button onClick={() => handleMarkRejected(showDetailModal)} className="flex items-center justify-center gap-1.5 px-4 py-3 bg-red-500 text-white text-xs font-black uppercase tracking-widest rounded-xl hover:opacity-90 transition-all shadow-md"><X className="w-3.5 h-3.5" /> Rechazar</button>
                  </>
                )}
                {showDetailModal.status === 'accepted' && (
                  <button onClick={() => handleConvertToOrder(showDetailModal)} className="flex items-center justify-center gap-1.5 px-4 py-3 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-xs font-black uppercase tracking-widest rounded-xl hover:opacity-90 transition-all shadow-md"><ShoppingCart className="w-3.5 h-3.5" /> Convertir a Pedido</button>
                )}
                <button onClick={() => handleDuplicate(showDetailModal)} className="flex items-center justify-center gap-1.5 px-4 py-3 bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 text-xs font-black uppercase tracking-widest rounded-xl hover:bg-slate-200 dark:hover:bg-white/20 transition-all"><Copy className="w-3.5 h-3.5" /> Duplicar</button>
                </Can>
                <button onClick={() => setShowDetailModal(null)} className="px-4 py-3 bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 text-xs font-black uppercase tracking-widest rounded-xl hover:bg-slate-200 dark:hover:bg-white/10 transition-all">Cerrar</button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog open={!!confirmDelete} onClose={() => setConfirmDelete(null)} onConfirm={handleDelete} isLoading={deleting}
        title="Eliminar Cotización" message={`¿Estás seguro de eliminar ${confirmDelete?.number}? Esta acción no se puede deshacer.`}
        confirmText="Eliminar" cancelText="Cancelar" variant="danger" />

      <ConfirmDialog open={confirmDiscard} onClose={() => setConfirmDiscard(false)}
        onConfirm={() => { setConfirmDiscard(false); closeForm(); }}
        title="Descartar cambios" message="Esta cotización tiene cambios sin guardar. Si sales ahora se perderán los datos ingresados."
        confirmText="Descartar" cancelText="Seguir editando" variant="warning" />
    </PageContainer>
  );
};
