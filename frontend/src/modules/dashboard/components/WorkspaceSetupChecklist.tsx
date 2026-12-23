import { ArrowRight, Check, CheckCircle2, Plug, Target, UserRoundPlus } from 'lucide-react';
import { usePermissions } from '../../../hooks/usePermissions';
import { DashboardCard } from './DashboardCard';

interface WorkspaceSetupChecklistProps {
  connectedChannels: number;
  clients: number;
  opportunities: number;
  canInviteTeam: boolean;
  teamReady: boolean;
  onNavigate: (path: string) => void;
}

export const WorkspaceSetupChecklist = ({
  connectedChannels,
  clients,
  opportunities,
  canInviteTeam,
  teamReady,
  onNavigate,
}: WorkspaceSetupChecklistProps) => {
  const { can } = usePermissions();
  const steps = [
    { visible: can('integrations.read') && can('integrations.manage'), label: 'Conecta un canal', detail: 'Recibe conversaciones en un solo lugar.', complete: connectedChannels > 0, path: '/connections', icon: Plug },
    { visible: can('crm.read') && can('crm.manage'), label: 'Añade tu primer cliente', detail: 'Centraliza sus datos y conversaciones.', complete: clients > 0, path: '/crm', icon: UserRoundPlus },
    { visible: can('crm.read') && can('crm.manage'), label: 'Crea una oportunidad', detail: 'Empieza a dar seguimiento a una venta.', complete: opportunities > 0, path: '/pipeline', icon: Target },
    ...(canInviteTeam ? [{ visible: true, label: 'Invita a tu equipo', detail: 'Comparte el espacio con otras personas.', complete: teamReady, path: '/settings?tab=users', icon: UserRoundPlus }] : []),
  ].filter(step => step.visible);
  const completed = steps.filter((step) => step.complete).length;

  if (completed === steps.length) return null;

  return (
    <DashboardCard
      title="Configura tu espacio de trabajo"
      subtitle={`${completed} de ${steps.length} pasos completados`}
      icon={<CheckCircle2 className="h-4 w-4" />}
      className="border-accent-500/20"
    >
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-accent-500 transition-[width] duration-300"
          style={{ width: `${(completed / steps.length) * 100}%` }}
        />
      </div>
      <div className="divide-y divide-slate-100 dark:divide-white/5">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div key={step.label} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${step.complete
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300'}`}>
                {step.complete ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{step.label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{step.detail}</p>
              </div>
              {!step.complete && (
                <button
                  type="button"
                  onClick={() => onNavigate(step.path)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-accent-700 transition-colors hover:bg-accent-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 dark:text-accent-300"
                >
                  Empezar <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </DashboardCard>
  );
};
