import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { QrCode, Cloud, ArrowRight, RefreshCw, AlertCircle } from 'lucide-react';
import api from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { PageContainer } from '../../../components/layout/PageContainer';
import { CompactPageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { LIST_PRIMARY, LIST_SECONDARY, LIST_CELL } from '../../../components/ui/listStyles';

interface QrLine {
  id: string;
  display_name: string;
  phone_number?: string;
  status: string;
  last_connected_at?: string;
  created_at: string;
}

interface CloudLine {
  id: string;
  display_name: string;
  status: string;
  platform_account_id?: string;
  config?: { phone_number?: string; phoneNumberId?: string };
  created_at: string;
}

const formatDate = (value?: string) =>
  value ? new Date(value).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const isOnline = (status: string) => status === 'connected' || status === 'active';

interface LineGroupProps {
  method: 'qr' | 'cloud';
  lines: QrLine[];
  failed: boolean;
}

const LineGroup = ({ method, lines, failed }: LineGroupProps) => {
  const qr = method === 'qr';
  const Icon = qr ? QrCode : Cloud;
  const label = qr ? 'Código QR' : 'WhatsApp Cloud API';
  const to = qr ? '/whatsapp-qr' : '/whatsapp-api';

  return (
    <section className="card-panel min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 dark:border-white/10 sm:px-5">
        <h2 className="crm-section flex items-center gap-3">
          <Icon aria-hidden size={20} />
          {label}
        </h2>
        {!failed && lines.length > 0 && (
          <Link to={to} aria-label={`Gestionar ${label}`} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5">
            Gestionar <ArrowRight size={16} />
          </Link>
        )}
      </div>
      {failed ? (
        <p role="alert" className="crm-copy flex items-start gap-2 p-5">
          <AlertCircle size={18} className="shrink-0" /> No se pudieron cargar estas líneas. Pulsa Actualizar para reintentar.
        </p>
      ) : lines.length ? (
        <ul className="divide-y divide-slate-100 dark:divide-white/10">
          {lines.map(line => (
            <li key={line.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
              <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                <p className={LIST_PRIMARY}>{line.display_name || 'Línea sin nombre'}</p>
                <p className={LIST_CELL}>{line.phone_number || 'Número no disponible'}</p>
                <p className={LIST_SECONDARY}>{line.last_connected_at ? 'Última conexión' : 'Registro'} · {formatDate(line.last_connected_at || line.created_at)}</p>
              </div>
              <StatusBadge status={line.status} variant={isOnline(line.status) ? 'success' : undefined} size="md" />
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3 p-5">
          <p className="crm-copy">{qr ? 'Vincula un número desde la aplicación de WhatsApp de tu teléfono.' : 'Configura tu número de empresa con la API de Meta.'}</p>
          <Link to={to} className="inline-flex items-center gap-2 text-sm font-semibold hover:underline dark:text-white">
            {qr ? 'Conectar por QR' : 'Configurar API'} <ArrowRight size={16} />
          </Link>
        </div>
      )}
    </section>
  );
};

export const WhatsAppLines = () => {
  const { organizationId } = useAuth();
  const linesQuery = useQuery({
    queryKey: [...queryKeys.whatsapp.lines(organizationId), 'overview'],
    queryFn: async () => {
      const [qrRes, platformRes] = await Promise.allSettled([
        api.get('/multi-whatsapp/connections'),
        api.get('/platform/connections'),
      ]);
      const qrLines: QrLine[] | null = qrRes.status === 'fulfilled' && Array.isArray(qrRes.value.data)
        ? qrRes.value.data.map(line => ({ ...line, display_name: line.display_name || line.displayName, phone_number: line.phone_number || line.phoneNumber }))
        : null;
      const cloudLines: QrLine[] | null = platformRes.status === 'fulfilled' && Array.isArray(platformRes.value.data)
        ? platformRes.value.data.filter(line => line.platform_type === 'whatsapp')
          .map((line: CloudLine) => ({ ...line, phone_number: line.config?.phone_number || (line.platform_account_id ? 'ID · ' + line.platform_account_id : undefined) }))
        : null;
      return { qrLines, cloudLines };
    },
    staleTime: 30_000,
  });

  const load = () => linesQuery.refetch();
  const qrLines = linesQuery.data?.qrLines || [];
  const cloudLines = linesQuery.data?.cloudLines || [];
  const loading = linesQuery.isLoading;

  const total = qrLines.length + cloudLines.length;
  const connectedCount = [...qrLines, ...cloudLines].filter(l => isOnline(l.status)).length;

  if (loading) {
    return <PageLoader sectionName="Líneas de WhatsApp" />;
  }

  return (
    <PageContainer>
      <PageBody className="pt-4">
        <CompactPageHeader title="Líneas de WhatsApp" action={
          <HeaderButton disabled={linesQuery.isFetching} onClick={load}
            icon={<RefreshCw size={16} className={linesQuery.isFetching ? 'motion-safe:animate-spin' : ''} />}>
            Actualizar
          </HeaderButton>
        }>
          <p role="status" className="crm-section">
            {linesQuery.data?.qrLines == null || linesQuery.data.cloudLines == null
              ? 'Resumen incompleto'
              : total === 0 ? 'Elige cómo conectar tu número'
              : total === 1 ? (connectedCount ? '1 línea conectada' : '1 línea sin conectar')
              : `${connectedCount} de ${total} líneas conectadas`}
          </p>
        </CompactPageHeader>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <LineGroup method="qr" lines={qrLines} failed={linesQuery.data?.qrLines == null} />
          <LineGroup method="cloud" lines={cloudLines} failed={linesQuery.data?.cloudLines == null} />
        </div>
      </PageBody>
    </PageContainer>
  );
};
