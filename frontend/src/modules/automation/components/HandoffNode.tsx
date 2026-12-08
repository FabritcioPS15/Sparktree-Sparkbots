import { Handle, Position, useNodesData } from '@xyflow/react';
import { UserCheck, BellRing } from 'lucide-react';

export const HandoffNode = ({ id, data: initialData }: any) => {
  const nodeData = useNodesData(id);
  const data = nodeData?.data || initialData;
  const message = data.message || data.bodyText || '¿Te gustaría hablar con un asesor humano?';
  const acceptLabel = data.acceptLabel || '✅ Sí, asesor';
  const declineLabel = data.declineLabel || '❌ No, gracias';
  const notifyAgents = data.notifyAgents !== false;

  return (
    <div className="bg-white dark:bg-gray-950 rounded-2xl shadow-lg border border-accent-200 dark:border-accent-900/50 w-[300px] overflow-hidden transition-all hover:shadow-accent-500/10 group node-container">
      <Handle type="target" position={Position.Top} className="!bg-white dark:!bg-slate-700 !border-accent-400 group-hover:!bg-accent-500" />
      <div className="bg-black dark:bg-gray-900 px-4 py-3 flex items-center gap-2">
        <UserCheck className="w-4 h-4 text-accent-400" />
        <h3 className="font-black text-[10px] text-white uppercase tracking-widest">Agente Humano</h3>
        {notifyAgents && <BellRing className="w-3.5 h-3.5 text-amber-400 ml-auto" />}
      </div>
      <div className="p-4 space-y-3 bg-white dark:bg-gray-950 group-hover:bg-accent-50/30 dark:group-hover:bg-accent-950/20 transition-colors">
        <p className="text-sm text-slate-700 dark:text-slate-200 font-bold leading-relaxed whitespace-pre-wrap break-words">
          {message}
        </p>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="relative">
            <div className="px-3 py-2.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-800/50 rounded-xl text-[11px] font-black text-emerald-600 dark:text-emerald-400 text-center uppercase tracking-widest">
              {acceptLabel}
            </div>
            <Handle
              type="source"
              position={Position.Bottom}
              id="handoff_accept"
              className="!left-1/4 !right-auto !bg-white dark:!bg-slate-700 !border-emerald-400 group-hover:!bg-emerald-500"
            />
          </div>
          <div className="relative">
            <div className="px-3 py-2.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-800/50 rounded-xl text-[11px] font-black text-rose-600 dark:text-rose-400 text-center uppercase tracking-widest">
              {declineLabel}
            </div>
            <Handle
              type="source"
              position={Position.Bottom}
              id="handoff_decline"
              className="!left-3/4 !right-auto !bg-white dark:!bg-slate-700 !border-rose-400 group-hover:!bg-rose-500"
            />
          </div>
        </div>
        <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide text-center">
          {notifyAgents ? 'Al aceptar, el bot se pausa y se notifica al equipo' : 'Al aceptar, el bot se pausa'}
        </p>
      </div>
    </div>
  );
};
