import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FaWhatsapp } from 'react-icons/fa';
import { QrCode, Cloud, ArrowRight, RefreshCw, Smartphone, Radio } from 'lucide-react';
import api from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { CountBadge } from '../../../components/ui/CountBadge';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';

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

const isOnline = (status: string) => status === 'connected';

interface LineCardProps {
  name: string;
  phone?: string;
  status: string;
  meta: string;
  manageTo: string;
  accent: 'emerald' | 'blue';
  typeLabel: string;
}

const LineCard = ({ name, phone, status, meta, manageTo, accent, typeLabel }: LineCardProps) => {
  const online = isOnline(status);
  const accentStyles = accent === 'emerald'
    ? {
        chip: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
        glow: 'hover:border-emerald-500/30',
      }
    : {
        chip: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
        glow: 'hover:border-blue-500/30',
      };

  return (
    <div className={`group relative bg-white dark:bg-dark-card/60 rounded-2xl border border-gray-100 dark:border-white/5 p-4 transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 ${accentStyles.glow}`}>
      {/* Tipo + estado */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-widest border ${accentStyles.chip}`}>
          {typeLabel}
        </span>
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest ${online
          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
          : 'bg-slate-500/10 text-slate-500 dark:text-slate-400'
          }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
          {online ? 'Activa' : 'Inactiva'}
        </span>
      </div>

      <div className="flex items-center gap-3 mb-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accentStyles.chip}`}>
          <Smartphone className="w-[18px] h-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className={`${LIST_PRIMARY} truncate`}>{name}</p>
          <p className={`${LIST_SECONDARY} mt-0.5 truncate`}>{phone || 'Sin número'}</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100 dark:border-white/5">
        <StatusBadge status={status} size="xs" />
        <span className={`${LIST_SECONDARY} truncate`}>{meta}</span>
      </div>

      <Link
        to={manageTo}
        className="mt-3 flex items-center justify-center gap-1.5 w-full py-2 rounded-xl text-[11px] font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-white/5 hover:bg-accent-500/10 hover:text-accent-600 dark:hover:text-accent-300 transition-all"
      >
        Gestionar <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
};

const EmptyState = ({ icon: Icon, title, description, to, cta }: {
  icon: any;
  title: string;
  description: string;
  to: string;
  cta: string;
}) => (
  <div className="bg-white dark:bg-dark-card/60 rounded-2xl border border-dashed border-gray-200 dark:border-white/10 p-8 text-center">
    <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center mb-3">
      <Icon className="w-5 h-5 text-slate-400" />
    </div>
    <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{title}</p>
    <p className={`${LIST_SECONDARY} mt-1 mb-4 max-w-xs mx-auto`}>{description}</p>
    <Link
      to={to}
      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[11px] font-bold text-white bg-slate-900 dark:bg-white dark:text-slate-900 hover:opacity-90 transition-opacity"
    >
      {cta} <ArrowRight className="w-3.5 h-3.5" />
    </Link>
  </div>
);

export const WhatsAppLines = () => {
  const { organizationId } = useAuth();
  const linesQuery = useQuery({
    queryKey: queryKeys.whatsapp.lines(organizationId),
    queryFn: async () => {
      const [qrRes, platformRes] = await Promise.allSettled([
        api.get('/multi-whatsapp/connections'),
        api.get('/platform/connections'),
      ]);
      const qrLines: QrLine[] = qrRes.status === 'fulfilled' ? (qrRes.value.data || []) : [];
      const cloudLines: CloudLine[] = platformRes.status === 'fulfilled'
        ? (platformRes.value.data || []).filter((c: any) => c.platform_type === 'whatsapp')
        : [];
      return { qrLines, cloudLines };
    },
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
      <PageHeader
        title="Líneas de"
        highlight="WhatsApp"
        description="Todas las líneas conectadas: QR/Baileys y WhatsApp Cloud API."
        icon={FaWhatsapp}
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={total} />
            <HeaderButton variant="secondary" onClick={load} icon={<RefreshCw className="w-4 h-4" />}>
              Actualizar
            </HeaderButton>
          </div>
        }
      />

      <PageBody>
        {/* Resumen */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="bg-white dark:bg-dark-card/60 rounded-2xl border border-gray-100 dark:border-white/5 p-4">
            <div className="flex items-center gap-2 mb-1">
              <Radio className="w-3.5 h-3.5 text-emerald-500" />
              <span className={`${LIST_SECONDARY} uppercase tracking-wider`}>Activas</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white">{connectedCount}</p>
          </div>
          <div className="bg-white dark:bg-dark-card/60 rounded-2xl border border-gray-100 dark:border-white/5 p-4">
            <div className="flex items-center gap-2 mb-1">
              <QrCode className="w-3.5 h-3.5 text-emerald-500" />
              <span className={`${LIST_SECONDARY} uppercase tracking-wider`}>QR / Baileys</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white">{qrLines.length}</p>
          </div>
          <div className="bg-white dark:bg-dark-card/60 rounded-2xl border border-gray-100 dark:border-white/5 p-4">
            <div className="flex items-center gap-2 mb-1">
              <Cloud className="w-3.5 h-3.5 text-blue-500" />
              <span className={`${LIST_SECONDARY} uppercase tracking-wider`}>Cloud API</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white">{cloudLines.length}</p>
          </div>
        </div>

        {/* Líneas por tipo: dos columnas en pantallas grandes */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">

        {/* QR / Baileys */}
        <section>
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <QrCode className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">QR / Baileys</h2>
            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-[10px] font-bold text-slate-400">{qrLines.length}</span>
          </div>

          {qrLines.length === 0 ? (
            <EmptyState
              icon={QrCode}
              title="Sin líneas QR"
              description="Conecta un número escaneando un código QR para atender por WhatsApp."
              to="/whatsapp-qr"
              cta="Conectar por QR"
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {qrLines.map((line) => (
                <LineCard
                  key={line.id}
                  name={line.display_name}
                  phone={line.phone_number}
                  status={line.status}
                  meta={`Desde ${formatDate(line.last_connected_at || line.created_at)}`}
                  manageTo="/whatsapp-qr"
                  accent="emerald"
                  typeLabel="QR"
                />
              ))}
            </div>
          )}
        </section>

        {/* Cloud API */}
        <section>
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Cloud className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">WhatsApp Cloud API</h2>
            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-[10px] font-bold text-slate-400">{cloudLines.length}</span>
          </div>

          {cloudLines.length === 0 ? (
            <EmptyState
              icon={Cloud}
              title="Sin líneas Cloud API"
              description="Conecta la API oficial de Meta para usar templates, webhooks y mensajería empresarial."
              to="/whatsapp-api"
              cta="Configurar API"
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {cloudLines.map((line) => (
                <LineCard
                  key={line.id}
                  name={line.display_name}
                  phone={line.config?.phone_number || line.platform_account_id}
                  status={line.status}
                  meta={`Desde ${formatDate(line.created_at)}`}
                  manageTo="/whatsapp-api"
                  accent="blue"
                  typeLabel="API"
                />
              ))}
            </div>
          )}
        </section>
        </div>
      </PageBody>
    </PageContainer>
  );
};
