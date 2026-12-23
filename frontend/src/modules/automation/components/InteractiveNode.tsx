import { Handle, Position, useNodesData } from '@xyflow/react';
import { ArrowRight, ListPlus } from 'lucide-react';

export const InteractiveNode = ({ id, data: initialData }: any) => {
  const nodeData = useNodesData(id);
  const data = nodeData?.data || initialData;
  const buttons = data.buttons || [];

  return (
    <div className="bg-white dark:bg-gray-950 rounded-2xl shadow-lg border border-accent-200 dark:border-accent-900/50 w-[320px] overflow-hidden transition-all hover:shadow-accent-500/10 group node-container">
      <Handle type="target" position={Position.Top} className="!bg-white dark:!bg-slate-700 !border-accent-400 group-hover:!bg-accent-500" />
      <div className="bg-black dark:bg-gray-900 px-4 py-3 flex items-center gap-2">
        <ListPlus className="w-4 h-4 text-accent-400" />
        <h3 className="font-black text-[10px] text-white uppercase tracking-widest">Botones Interactivos</h3>
      </div>
      <div className="p-4 space-y-3 bg-white dark:bg-gray-950 group-hover:bg-accent-50/30 dark:group-hover:bg-accent-950/20 transition-colors">
        {data.bodyText ? (
          <p className="text-sm text-slate-700 dark:text-slate-200 font-bold leading-relaxed whitespace-pre-wrap break-words">{data.bodyText}</p>
        ) : (
          <p className="text-xs text-slate-400 italic font-medium">Configura el mensaje principal...</p>
        )}
        <div className="space-y-2 pt-1">
          {buttons.map((btn: any, i: number) => (
            <div key={btn.id || `btn-${i}`} className="relative">
              <div className="group/option flex items-center gap-2.5 px-3 py-2.5 bg-gradient-to-r from-accent-50 to-white dark:from-accent-500/15 dark:to-slate-900 border border-accent-200 dark:border-accent-700/60 rounded-xl text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-accent-400 hover:shadow-md">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-500 text-[10px] font-black text-white shadow-sm shadow-accent-500/25">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-accent-700 dark:text-accent-200">
                  {btn.text || btn.title || `Opción ${i + 1}`}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-accent-400 transition-transform group-hover/option:translate-x-0.5" />
              </div>
              <Handle type="source" position={Position.Right} id={btn.id || `btn-${i}`} className="!w-3.5 !h-3.5 !bg-white dark:!bg-slate-700 !border-accent-400 !right-[-7px] !top-1/2 !translate-y-[-50%] group-hover:!bg-accent-500" />
            </div>
          ))}
          {buttons.length === 0 && (
            <div className="py-4 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-center">
              <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest italic">Sin botones</span>
            </div>
          )}
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-white dark:!bg-slate-700 !border-accent-400 group-hover:!bg-accent-500" />
    </div>
  );
};
