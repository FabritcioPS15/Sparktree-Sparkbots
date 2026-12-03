import { Handle, Position } from '@xyflow/react';
import { Library } from 'lucide-react';

export const KnowledgeRetrievalNode = ({ data }: any) => {
  const kbName = data.knowledgeBaseName || '';
  const useWhatsAppMapping = Boolean(data.useWhatsAppMapping);
  const queryTemplate = data.queryTemplate || '{{message}}';
  const topK = data.topK || 3;
  const minSimilarity = data.minSimilarity ?? 0.7;
  const hasConfig = Boolean(kbName || data.knowledgeBaseId || useWhatsAppMapping);

  return (
    <div className="bg-white dark:bg-gray-950 rounded-2xl shadow-lg border border-teal-200 dark:border-teal-900/50 w-64 overflow-hidden transition-all hover:shadow-teal-500/10 group node-container">
      <Handle type="target" position={Position.Top} className="!bg-white dark:!bg-slate-700 !border-teal-400 group-hover:!bg-teal-500" />
      <div className="bg-gradient-to-r from-slate-950 to-teal-950 p-4 flex items-center gap-3 rounded-t-2xl">
        <div className="w-9 h-9 bg-teal-500/15 rounded-xl flex items-center justify-center border border-teal-400/20">
          <Library className="w-5 h-5 text-teal-400" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-black text-[11px] text-white uppercase tracking-widest truncate">Base de Conocimiento</h3>
          <p className="text-[9px] text-teal-300 font-bold uppercase tracking-wider leading-none mt-0.5">RAG Semántico</p>
        </div>
      </div>
      <div className="p-4 bg-white dark:bg-gray-950 group-hover:bg-teal-50/30 dark:group-hover:bg-teal-950/20 transition-colors space-y-2.5">
        {hasConfig ? (
          <>
            <div className="flex items-center gap-2 px-3 py-2 bg-teal-50 dark:bg-teal-500/10 rounded-xl border border-teal-200 dark:border-teal-800/50">
              <Library className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300 truncate">
                {useWhatsAppMapping && !kbName ? 'Auto (KB de línea WhatsApp)' : (kbName || data.knowledgeBaseId)}
              </span>
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium leading-relaxed px-1 truncate">
              Query: <span className="font-semibold text-slate-700 dark:text-slate-200">{queryTemplate}</span>
            </div>
            <div className="flex items-center justify-between text-[9px] text-slate-400 font-semibold px-1 pt-0.5">
              <span>Top {topK} fragmentos</span>
              <span>Similitud ≥ {Math.round(minSimilarity * 100)}%</span>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-center py-4 border-2 border-dashed border-amber-300/70 dark:border-amber-700/50 rounded-xl bg-amber-50/40 dark:bg-amber-950/10">
            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider">Selecciona una KB</span>
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-white dark:!bg-slate-700 !border-teal-400 group-hover:!bg-teal-500" />
    </div>
  );
};