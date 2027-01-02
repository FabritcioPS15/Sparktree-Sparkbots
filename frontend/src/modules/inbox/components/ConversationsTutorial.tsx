import { useEffect, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Tooltip } from '../../../components/ui/Tooltip';

const steps = [
  { target: '[data-tour="conversations-header"]', title: 'Tu bandeja de conversaciones', text: 'Aquí revisas los mensajes entrantes y ves cuántos chats esperan respuesta.' },
  { target: '[data-tour="conversation-actions"]', title: 'Atajos de trabajo', text: 'Inicia un chat, selecciona una conexión o consulta y administra las automatizaciones activas.' },
  { target: '[data-tour="conversation-search"]', title: 'Encuentra un chat', text: 'Busca conversaciones por nombre o contenido para llegar rápido al contacto que necesitas.' },
  { target: '[data-tour="conversation-list"]', title: 'Elige una conversación', text: 'La lista muestra tus chats. Selecciona uno para abrir el historial y responder.' },
  { target: '[data-tour="conversation-composer"]', title: 'Escribe y responde', text: 'Desde el panel de chat redactas mensajes, adjuntas contenido y envías tu respuesta.' },
];

export const ConversationsTutorial = ({ userId = 'guest' }: { userId?: string }) => {
  const key = `sparkbot:conversations-tutorial:${userId}`;
  const [open, setOpen] = useState(() => localStorage.getItem(key) !== 'completed');
  const [step, setStep] = useState(0);
  const [spotlight, setSpotlight] = useState<DOMRect | null>(null);
  const finish = () => { localStorage.setItem(key, 'completed'); setOpen(false); };
  useEffect(() => {
    if (!open) return;
    const target = document.querySelector<HTMLElement>(steps[step].target);
    target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const measure = () => setSpotlight(target?.getBoundingClientRect() ?? null);
    const frame = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [open, step]);

  return <>
    {!open && <Tooltip content="Tutorial"><button type="button" aria-label="Abrir tutorial" onClick={() => { setStep(0); setOpen(true); }} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"><BookOpen className="h-4 w-4" /></button></Tooltip>}
    {open && <div className="fixed inset-0 z-[90] bg-slate-950/55" role="presentation">
      {spotlight && <div aria-hidden="true" className="pointer-events-none fixed z-[91] rounded-xl border-2 border-accent-400 shadow-[0_0_0_9999px_rgba(2,6,23,.65)] transition-all" style={{ top: spotlight.top - 5, left: spotlight.left - 5, width: spotlight.width + 10, height: spotlight.height + 10 }} />}
      <section role="dialog" aria-modal="true" aria-labelledby="conversations-tour-title" className="fixed z-[92] left-1/2 top-1/2 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-xs font-semibold text-accent-600 dark:text-accent-400">Conversaciones · {step + 1} de {steps.length}</p><h2 id="conversations-tour-title" className="mt-1 text-lg font-semibold text-slate-900 dark:text-white">{steps[step].title}</h2></div>
          <button type="button" onClick={finish} aria-label="Cerrar tutorial" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">{steps[step].text}</p>
        <div className="mt-5 flex items-center justify-between"><button type="button" onClick={finish} className="text-sm text-slate-500 hover:text-slate-800 dark:hover:text-white">Omitir</button><div className="flex gap-2">
          {step > 0 && <button type="button" onClick={() => setStep(step - 1)} aria-label="Paso anterior" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"><ChevronLeft className="h-4 w-4" /></button>}
          <button type="button" onClick={() => step === steps.length - 1 ? finish() : setStep(step + 1)} className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent-600 px-3 text-sm font-semibold text-white hover:bg-accent-700">{step === steps.length - 1 ? 'Terminar' : 'Siguiente'}{step < steps.length - 1 && <ChevronRight className="h-4 w-4" />}</button>
        </div></div>
      </section>
    </div>}
  </>;
};
