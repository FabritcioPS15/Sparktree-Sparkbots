import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';
import { cn } from '../../utils/cn';
import { getPortalContainer } from '../../utils/themePortal';

export interface KebabAction {
  label: string;
  icon: React.ReactNode;
  onClick: (e: React.MouseEvent) => void;
  variant?: 'default' | 'danger';
  disabled?: boolean;
}

interface KebabMenuProps {
  actions: KebabAction[];
  className?: string;
  align?: 'left' | 'right';
}

const MENU_WIDTH = 176;

export const KebabMenu = ({ actions, className, align = 'right' }: KebabMenuProps) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    let left = align === 'right' ? rect.right - MENU_WIDTH : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - MENU_WIDTH - 8));
    setPos({ top: rect.bottom + 6, left });
  }, [align]);

  useEffect(() => {
    if (!open) return;
    updatePos();
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open, updatePos]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        triggerRef.current && !triggerRef.current.contains(e.target as Node) &&
        !(e.target instanceof Element && e.target.closest('[data-kebab-panel]'))
      ) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div className={cn('relative inline-flex', className)}>
      <button
        ref={triggerRef}
        onClick={(e) => { e.stopPropagation(); updatePos(); setOpen((p) => !p); }}
        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-all"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && createPortal(
        <div
          data-kebab-panel
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: MENU_WIDTH, zIndex: 9999 }}
          className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl shadow-black/20 py-1 animate-in fade-in slide-in-from-top-1 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {actions.map((action, i) => (
            <button
              key={i}
              onClick={(e) => {
                action.onClick(e);
                setOpen(false);
              }}
              disabled={action.disabled}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold transition-all',
                action.disabled && 'opacity-40 cursor-not-allowed',
                action.variant === 'danger'
                  ? 'text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
              )}
            >
              {action.icon}
              {action.label}
            </button>
          ))}
        </div>,
        getPortalContainer(triggerRef.current),
      )}
    </div>
  );
};
