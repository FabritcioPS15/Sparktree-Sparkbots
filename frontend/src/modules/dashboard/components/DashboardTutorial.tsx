import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, X } from 'lucide-react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Tooltip } from '../../../components/ui/Tooltip';

interface DashboardTutorialProps {
  userId?: string;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}

const steps: Array<{ target?: string; title: string; description: string }> = [
  {
    title: 'Este es tu centro de trabajo',
    description: 'En el dashboard tienes una vista rápida de clientes, leads, mensajes y resultados de venta. Puedes repetir este recorrido cuando quieras.',
  },
  {
    target: '[data-tour="dashboard-kpis"]',
    title: 'Tus indicadores principales',
    description: 'Aquí ves clientes, leads activos, mensajes, oportunidades abiertas y ventas ganadas. El valor del pipeline es una estimación de negocios abiertos.',
  },
  {
    target: '[data-tour="dashboard-chart"]',
    title: 'Compara la actividad',
    description: 'El gráfico reúne las interacciones del periodo. Cambia entre semana, mes o un rango personalizado para revisar tendencias.',
  },
  {
    target: '[data-tour="dashboard-insights"]',
    title: 'Revisa lo que requiere atención',
    description: 'Las sugerencias y la línea de actividad te ayudan a detectar cambios recientes y decidir qué atender primero.',
  },
  {
    target: '[data-tour="dashboard-channels"]',
    title: 'Comprueba tus canales',
    description: 'Consulta el estado de WhatsApp y tus otros canales. Selecciona uno para abrir su configuración.',
  },
  {
    target: '[data-tour="dashboard-quick-actions"]',
    title: 'Empieza una tarea en un clic',
    description: 'Desde Acciones rápidas puedes crear clientes, cotizaciones, pedidos o eventos sin buscar el módulo en el menú.',
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const DashboardTutorial = ({ userId = 'guest', triggerRef }: DashboardTutorialProps) => {
  const storageKey = useMemo(() => `sparkbot:dashboard-tutorial:${userId}`, [userId]);
  const [open, setOpen] = useState(() => localStorage.getItem(storageKey) !== 'completed');
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);
  const [dialogHeight, setDialogHeight] = useState(240);
  const nextRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  const currentStep = steps[stepIndex];

  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const measure = () => {
      const element = currentStep.target
        ? document.querySelector<HTMLElement>(currentStep.target)
        : null;
      if (!element) {
        setSpotlight(null);
        return;
      }
      const rect = element.getBoundingClientRect();
      setSpotlight({ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 });
    };

    const element = currentStep.target
      ? document.querySelector<HTMLElement>(currentStep.target)
      : null;
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    frame = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [currentStep, open]);

  useEffect(() => {
    if (!open) return;
    const measure = () => setDialogHeight(dialogRef.current?.getBoundingClientRect().height || 240);
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener('resize', measure); };
  }, [open, stepIndex]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
      if (event.key === 'ArrowRight') advance();
      if (event.key === 'ArrowLeft') setStepIndex((value) => Math.max(0, value - 1));
      if (event.key === 'Tab') {
        const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    nextRef.current?.focus();
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, stepIndex]);

  const finish = () => {
    localStorage.setItem(storageKey, 'completed');
    setOpen(false);
    triggerRef?.current?.focus();
  };

  const advance = () => {
    if (stepIndex === steps.length - 1) finish();
    else setStepIndex((value) => value + 1);
  };

  const start = () => {
    setStepIndex(0);
    setOpen(true);
  };

  if (!open) {
    return (
      <Tooltip content="Tutorial">
        <button
          ref={triggerRef}
          type="button"
          onClick={start}
          aria-label="Abrir tutorial"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <BookOpen className="h-4 w-4" />
        </button>
      </Tooltip>
    );
  }

  const isIntro = !currentStep.target;
  const viewportWidth = typeof window === 'undefined' ? 1024 : window.innerWidth;
  const viewportHeight = typeof window === 'undefined' ? 768 : window.innerHeight;
  const dialogWidth = Math.min(352, Math.max(0, viewportWidth - 32));
  const anchorCenter = spotlight ? spotlight.left + spotlight.width / 2 : viewportWidth / 2;
  const cardLeft = Math.min(Math.max(anchorCenter - dialogWidth / 2, 16), Math.max(16, viewportWidth - dialogWidth - 16));
  const preferredTop = spotlight
    ? (spotlight.top > dialogHeight + 24 ? spotlight.top - dialogHeight - 14 : spotlight.top + spotlight.height + 14)
    : (viewportHeight - dialogHeight) / 2;
  const cardTop = Math.min(Math.max(preferredTop, 16), Math.max(16, viewportHeight - dialogHeight - 16));

  return createPortal((
    <>
      {!spotlight && <div className="fixed inset-0 z-[90] bg-slate-950/70" aria-hidden="true" />}
      {spotlight && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[90] rounded-xl border-2 border-accent-400 shadow-[0_0_0_9999px_rgba(2,6,23,.72)] transition-all duration-200"
          style={spotlight}
        />
      )}
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboard-tutorial-title"
        aria-describedby="dashboard-tutorial-description"
        className="fixed z-[92] max-h-[calc(100dvh-2rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        style={{ top: cardTop, left: cardLeft }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-accent-600 dark:text-accent-400">
              Guía rápida · {stepIndex + 1} de {steps.length}
            </p>
            <h2 id="dashboard-tutorial-title" className="mt-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              {currentStep.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label="Cerrar tutorial"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p id="dashboard-tutorial-description" className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
          {currentStep.description}
        </p>
        <div className="mt-5 flex items-center justify-between gap-3">
          <button type="button" onClick={finish} className="text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white">
            Omitir
          </button>
          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((value) => Math.max(0, value - 1))}
                aria-label="Paso anterior"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              onClick={advance}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent-600 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-accent-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2"
            >
              {stepIndex === steps.length - 1 ? 'Terminar' : isIntro ? 'Comenzar' : 'Siguiente'}
              {stepIndex < steps.length - 1 && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </section>
    </>
  ), document.body);
};
