import { usePopupMenu } from './usePopupMenu';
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
  triggerClassName?: string;
  align?: 'left' | 'right';
}


export const KebabMenu = ({ actions, className, triggerClassName, align = 'right' }: KebabMenuProps) => {
  const { id: menuId, open, setOpen, triggerRef, panelRef, close } = usePopupMenu(align);

  return (
    <div className={cn('relative inline-flex', className)}>
      <button
        ref={triggerRef}
        aria-controls={open ? menuId : undefined}
        onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); } }}
        aria-expanded={open} aria-label="Acciones" aria-haspopup="menu" type="button"
        onClick={(e) => { e.stopPropagation(); setOpen((p) => !p); }}
        className={cn('p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-all', triggerClassName)}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && createPortal(
        <div
          data-kebab-panel
          id={menuId} ref={panelRef} role="menu"
          style={{ position: 'fixed', overflowY: 'auto', zIndex: 'var(--z-dropdown)' }}
          className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl shadow-black/20 py-1 animate-in fade-in slide-in-from-top-1 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {actions.map((action, i) => (
            <button
              key={i} type="button" role="menuitem" tabIndex={-1}
              onClick={(e) => {
                close();
                action.onClick(e);
              }}
              disabled={action.disabled}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium transition-colors',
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
