import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CreditCard, FileText } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { Card } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { SearchBar } from '../../../components/ui/SearchBar';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { PageLoader } from '../../../components/layout/PageLoader';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { getInvoices, getPaymentMethods } from '../../../services/api';

const formatMoney = (value: number) =>
  `S/ ${Number(value || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDate = (value?: string) => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString('es-PE');
};

export const Payments = () => {
  const { organizationId } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const { data, isLoading: loading, isError, error, refetch } = useQuery({
    queryKey: ['billing-payments', organizationId],
    queryFn: async () => {
      const [inv, methods] = await Promise.all([
        getInvoices(organizationId!).catch(() => []),
        getPaymentMethods(organizationId!).catch(() => []),
      ]);
      return {
        invoices: Array.isArray(inv) ? inv : [],
        paymentMethods: Array.isArray(methods) ? methods : [],
      };
    },
    enabled: !!organizationId,
  });

  const invoices = data?.invoices ?? [];
  const paymentMethods = data?.paymentMethods ?? [];
  const loadError = isError
    ? (error as any)?.response?.data?.error || 'No se pudo cargar la información de pagos'
    : null;

  const columns = [
    { key: 'number', header: 'Factura', render: (value: string, row: any) => (
      <div>
        <p className="font-bold text-slate-900 dark:text-white">{value || row.id}</p>
        <p className={LIST_SECONDARY}>{formatDate(row.created_at || row.createdAt)}</p>
      </div>
    )},
    { key: 'amount', header: 'Monto', render: (value: number) => formatMoney(value) },
    { key: 'status', header: 'Estado', render: (value: string) => <StatusBadge status={value || 'pending'} /> },
    { key: 'due_date', header: 'Vencimiento', render: (value: string) => formatDate(value) },
    { key: 'items', header: 'Ítems', render: (value: any) => Array.isArray(value) ? value.length : 0 },
  ];

  const filteredInvoices = invoices.filter(inv =>
    String(inv.number || inv.id || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    String(inv.status || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const defaultMethod = paymentMethods.find((m: any) => m.is_default || m.isDefault);

  if (loading) return <PageLoader sectionName="Pagos" />;

  return (
    <PageContainer>
      <PageHeader title="Pagos" description="Facturación y métodos de pago de la suscripción" />
      <PageBody>
        {defaultMethod && (
          <Card className="mb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-accent-500/10 rounded-xl text-accent-500">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {defaultMethod.brand || defaultMethod.type || 'Método de pago'}
                  {defaultMethod.last4 ? ` ···· ${defaultMethod.last4}` : ''}
                </p>
                <p className={LIST_SECONDARY}>Método predeterminado</p>
              </div>
            </div>
          </Card>
        )}

        <Card>
          {loadError ? (
            <ErrorState message={loadError} onRetry={() => refetch()} />
          ) : (
            <>
              <div className="flex items-center justify-between mb-4">
                <SearchBar
                  placeholder="Buscar facturas..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="max-w-xs"
                />
              </div>
              {filteredInvoices.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="Sin facturas"
                  description="Aún no hay facturas emitidas para esta organización."
                />
              ) : (
                <DataTable
                  data={filteredInvoices}
                  columns={columns}
                  pagination={{ currentPage, totalPages: Math.ceil(filteredInvoices.length / 10) || 1, onPageChange: setCurrentPage }}
                />
              )}
            </>
          )}
        </Card>
      </PageBody>
    </PageContainer>
  );
};
