import { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2, Users, MessageSquare, MessagesSquare, Contact, GitBranch,
  BookOpen, LayoutTemplate, Megaphone, ListChecks, Star, Package, FileText,
  ShoppingCart, Receipt, Tag, Radio, BrainCircuit, Bell, Crown, CreditCard, Calendar,
} from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Badge } from '../../../components/ui/Badge';
import { getOrganizationProfile } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';

interface Props {
  companyId: string | null;
  companyName?: string;
  onClose: () => void;
}

const FEATURE_LABELS: Record<string, string> = {
  crm: 'CRM',
  omnichannel: 'Omnicanal',
  basic_automations: 'Automatizaciones básicas',
  advanced_automations: 'Automatizaciones avanzadas',
  ai_assistant: 'Asistente IA',
  advanced_analytics: 'Analítica avanzada',
  api_access: 'Acceso API',
  custom_integrations: 'Integraciones personalizadas',
  priority_support: 'Soporte prioritario',
  sla: 'SLA',
};

const LIMIT_LABELS: Record<string, string> = {
  users: 'Usuarios',
  channels: 'Canales',
  messages: 'Mensajes',
  contacts: 'Contactos',
  workflows: 'Flujos',
  aiTokens: 'Tokens IA',
  apiCalls: 'Llamadas API',
  storageGb: 'Almacenamiento (GB)',
};

const fmt = (n?: number | null) => (n === undefined || n === null ? '—' : n === -1 ? '∞' : n.toLocaleString('es-PE'));

const Stat = ({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string | number; sub?: string }) => (
  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50">
    <div className="flex items-center gap-1.5 mb-1">
      <span className="text-slate-400">{icon}</span>
      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{label}</p>
    </div>
    <p className="text-lg font-black text-slate-900 dark:text-white leading-none">{value}</p>
    {sub && <p className="text-[10px] text-slate-400 font-medium mt-1">{sub}</p>}
  </div>
);

export const CompanyProfileModal = ({ companyId, companyName, onClose }: Props) => {
  const { organizationId } = useAuth();
  const { data: profile, isLoading, isError } = useQuery({
    queryKey: queryKeys.organizations.adminProfile(organizationId || '', companyId || ''),
    queryFn: () => getOrganizationProfile(companyId!),
    enabled: Boolean(companyId),
  });

  const org = profile?.organization;
  const users = profile?.users;
  const modules = profile?.modules;
  const ent = profile?.entitlements;
  const usage = ent?.usage as Record<string, { current: number; limit: number; percentage: number; exceeded: boolean; unlimited: boolean }> | null | undefined;

  const paymentLabel = (s?: string) =>
    s === 'paid' ? 'Pagado' : s === 'pending' ? 'Pendiente' : s === 'overdue' ? 'Vencido' : 'Sin estado';

  const planVariant = (p?: string) => {
    const v = p?.toLowerCase();
    if (v === 'enterprise') return 'info' as const;
    if (v === 'pro' || v === 'professional') return 'success' as const;
    if (v === 'starter' || v === 'basic') return 'warning' as const;
    return 'default' as const;
  };

  return (
    <Modal open={Boolean(companyId)} onClose={onClose} title={companyName || org?.name || 'Perfil de empresa'} subtitle="Perfil 360°" icon={<Building2 className="w-5 h-5 text-accent-500" />} size="xl">
      {isLoading && <p className="text-sm text-slate-400 py-8 text-center">Cargando perfil…</p>}
      {isError && <p className="text-sm text-red-500 py-8 text-center">No se pudo cargar el perfil de la empresa.</p>}

      {profile && org && (
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
          {/* Resumen */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat icon={<Crown className="w-3.5 h-3.5" />} label="Plan" value={ent?.planType || org.plan || 'free'} sub={org.payment_status ? paymentLabel(org.payment_status) : undefined} />
            <Stat icon={<Users className="w-3.5 h-3.5" />} label="Usuarios" value={users?.total ?? 0} sub={users?.byRole ? Object.entries(users.byRole).map(([r, c]) => `${r}:${c}`).join(' · ') : undefined} />
            <Stat icon={<MessageSquare className="w-3.5 h-3.5" />} label="Conversaciones" value={modules?.conversations.total ?? 0} sub={`${modules?.conversations.open ?? 0} abiertas`} />
            <Stat icon={<Calendar className="w-3.5 h-3.5" />} label="Miembro desde" value={org.created_at ? new Date(org.created_at).toLocaleDateString('es-PE') : '—'} sub={profile.activity?.lastConversationAt ? `Última actividad ${new Date(profile.activity.lastConversationAt).toLocaleDateString('es-PE')}` : 'Sin actividad reciente'} />
          </div>

          {/* Roles de usuario */}
          {users && users.list.length > 0 && (
            <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Equipo ({users.total})</p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {users.list.map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">{u.fullName || u.email}</p>
                      <p className="text-[10px] text-slate-400 truncate">{u.email}</p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {u.membershipRole && <Badge variant="default" size="xs">{u.membershipRole}</Badge>}
                      <Badge variant="info" size="xs">{u.role}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Módulos */}
          <div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Módulos y uso</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat icon={<MessagesSquare className="w-3.5 h-3.5" />} label="Mensajes" value={fmt(modules?.messages.total)} />
              <Stat icon={<Contact className="w-3.5 h-3.5" />} label="Contactos" value={fmt(modules?.contacts.total)} />
              <Stat icon={<GitBranch className="w-3.5 h-3.5" />} label="Flujos" value={`${modules?.flows.active ?? 0}/${modules?.flows.total ?? 0}`} sub="activos/total" />
              <Stat icon={<BookOpen className="w-3.5 h-3.5" />} label="Base conocimiento" value={fmt(modules?.knowledge.documents)} sub={`${modules?.knowledge.bases ?? 0} bases`} />
              <Stat icon={<LayoutTemplate className="w-3.5 h-3.5" />} label="Plantillas" value={fmt(modules?.messageTemplates.total)} />
              <Stat icon={<Megaphone className="w-3.5 h-3.5" />} label="Campañas" value={`${modules?.campaigns.active ?? 0}/${modules?.campaigns.total ?? 0}`} sub="activas/total" />
              <Stat icon={<ListChecks className="w-3.5 h-3.5" />} label="Tareas" value={fmt(modules?.tasks.pending)} sub={`${modules?.tasks.total ?? 0} total`} />
              <Stat icon={<Star className="w-3.5 h-3.5" />} label="CSAT" value={fmt(modules?.csat.responded)} sub={`${modules?.csat.pending ?? 0} pendientes`} />
              <Stat icon={<Package className="w-3.5 h-3.5" />} label="Catálogo" value={fmt(modules?.catalogs.items)} sub={`${modules?.catalogs.total ?? 0} catálogos`} />
              <Stat icon={<FileText className="w-3.5 h-3.5" />} label="Cotizaciones" value={fmt(modules?.quotes.total)} />
              <Stat icon={<ShoppingCart className="w-3.5 h-3.5" />} label="Pedidos" value={fmt(modules?.orders.total)} />
              <Stat icon={<Receipt className="w-3.5 h-3.5" />} label="Facturas" value={fmt(modules?.invoices.total)} />
              <Stat icon={<Tag className="w-3.5 h-3.5" />} label="Promociones" value={fmt(modules?.promotions.total)} />
              <Stat icon={<Radio className="w-3.5 h-3.5" />} label="Canales" value={fmt(modules?.channels.whatsappConnections)} sub={`${modules?.channels.total ?? 0} conexiones`} />
              <Stat icon={<BrainCircuit className="w-3.5 h-3.5" />} label="Proveedores IA" value={fmt(modules?.ai.activeProviders)} />
              <Stat icon={<Bell className="w-3.5 h-3.5" />} label="Recordatorios" value={fmt(modules?.reminders.total)} />
            </div>
          </div>

          {/* Plan: features + límites */}
          {ent && (
            <div className="grid md:grid-cols-2 gap-4">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                  <Crown className="w-3 h-3" /> Funciones del plan <Badge variant={planVariant(ent.planType)} size="xs">{ent.planType}</Badge>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(ent.features || []).map((f: string) => (
                    <Badge key={f} variant="success" size="xs">{FEATURE_LABELS[f] || f}</Badge>
                  ))}
                  {!(ent.features || []).length && <p className="text-xs text-slate-400">Sin funciones registradas</p>}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                  <CreditCard className="w-3 h-3" /> Límites y consumo
                </p>
                <div className="space-y-1.5">
                  {Object.entries(ent.limits || {}).map(([key, limit]) => {
                    const u = usage?.[key];
                    const pct = u?.percentage ?? 0;
                    return (
                      <div key={key} className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 w-28 shrink-0 truncate">{LIMIT_LABELS[key] || key}</span>
                        <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${u?.exceeded ? 'bg-red-500' : pct > 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                            style={{ width: `${Math.min(pct, 100)}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 w-20 text-right shrink-0">
                          {u ? `${fmt(u.current)}/${fmt(u.limit)}` : `${fmt(limit as number)}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
