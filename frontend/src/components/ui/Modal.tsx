import { ReactNode, useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { acquireScrollLock, releaseScrollLock } from '../../utils/scrollLock';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  headerAction?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
  decorated?: boolean;
  /** true durante operaciones críticas: bloquea Escape, backdrop y botón cerrar. */
  loading?: boolean;
}

const sizeClasses = {
  // En arbitrary values de Tailwind los espacios de calc() se escriben "_";
  // sin ellos el navegador descarta la declaración entera (bug silencioso).
  sm: 'max-w-[min(24rem,calc(100vw_-_1rem))] sm:max-w-[min(24rem,calc(100vw_-_2rem))]',
  md: 'max-w-[min(28rem,calc(100vw_-_1rem))] sm:max-w-[min(28rem,calc(100vw_-_2rem))]',
  lg: 'max-w-[min(32rem,calc(100vw_-_1rem))] sm:max-w-[min(32rem,calc(100vw_-_2rem))]',
  xl: 'max-w-[min(36rem,calc(100vw_-_1rem))] sm:max-w-[min(36rem,calc(100vw_-_2rem))]',
  full: 'max-w-[min(56rem,calc(100vw_-_1rem))] lg:max-w-[min(64rem,calc(100vw_-_2rem))]',
};

export const Modal = ({ open, onClose, title, subtitle, icon, headerAction, children, footer, size = 'md', className, decorated = false, loading = false }: ModalProps) => {
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const loadingRef = useRef(loading);
  onCloseRef.current = onClose;
  loadingRef.current = loading;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    acquireScrollLock(dialogRef.current);

    const getFocusableElements = () => [...(dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) || [])].filter((element) => element.getClientRects().length > 0);

    const focusFrame = requestAnimationFrame(() => {
      const autofocus = dialogRef.current?.querySelector<HTMLElement>('[data-autofocus]');
      (autofocus || getFocusableElements()[0] || dialogRef.current)?.focus();
    });

    const handler = (event: KeyboardEvent) => {
      const stack = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (event.defaultPrevented || event.isComposing || stack[stack.length - 1] !== dialogRef.current) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!loadingRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = getFocusableElements();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const activeElement = document.activeElement;
      const focusIsOutside = !dialogRef.current?.contains(activeElement);
      if (focusIsOutside) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (activeElement === first || activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handler);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handler);
      releaseScrollLock();
      previousFocus?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center px-2 sm:px-4 pt-[calc(var(--app-header-height)_+_1rem)] pb-2 sm:pb-4 animate-in fade-in duration-200">
      <div className="absolute inset-0 bg-slate-950/45" onClick={loading ? undefined : onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        className={cn(
        'relative bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full flex flex-col overflow-hidden focus:outline-none',
        // H4.6 — la altura nunca supera el espacio disponible bajo el TopHeader:
        // 100dvh - header - margen superior/inferior (safe-area incluida).
        // OJO: en arbitrary values de Tailwind los espacios se escriben como "_";
        // sin ellos calc() es inválido y el max-height se descarta entero.
        'max-h-[calc(100dvh_-_var(--app-header-height)_-_var(--dialog-vertical-spacing))]',
        sizeClasses[size],
        className,
      )}>
        {decorated && <div className="h-1 shrink-0 bg-accent-500" />}
        {title && (
          <div className="shrink-0 border-b border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {icon && <div className="shrink-0">{icon}</div>}
                <div className="min-w-0">
                  <h3 id={titleId} className="crm-section break-words">{title}</h3>
                  {subtitle && <p id={subtitleId} className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>}
                </div>
              </div>
              {headerAction}
              <button type="button" onClick={onClose} disabled={loading} aria-label="Cerrar diálogo" className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:pointer-events-none">
                <X className="w-4 h-4" />
              </button>
            </div>

          </div>
        )}
        <div data-dialog-body className="relative z-10 p-4 sm:p-5 overflow-y-auto overflow-x-hidden custom-scrollbar flex-1 min-w-0 pt-4 sm:pt-5">
          {children}
        </div>

        {/* === FOOTER === */}
        {footer && (
          <div className="relative z-10 shrink-0">
            <div className="border-t border-slate-200 px-4 py-3 dark:border-white/10 sm:px-5">
              {footer}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
