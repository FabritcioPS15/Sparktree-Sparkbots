import { usePopupMenu } from './usePopupMenu';
import { useState } from 'react';
import type { ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search } from 'lucide-react';
import { cn } from '../../utils/cn';
import { getPortalContainer } from '../../utils/themePortal';

export interface DropdownOption {
  value: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
}

interface DropdownProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  className?: string;
  searchable?: boolean;
  disabled?: boolean;
}

export const Dropdown = ({ id, ariaLabel, value, onChange, options, placeholder, className, searchable = false, disabled = false }: DropdownProps) => {
  const { id: menuId, open, setOpen, triggerRef, panelRef, close } = usePopupMenu();
  const [search, setSearch] = useState('');

  const filteredOptions = searchable && search.trim()
    ? options.filter((opt) => opt.label.toLowerCase().includes(search.trim().toLowerCase()))
    : options;

  const selected = options.find(o => o.value === value);
  const SelectedIcon = selected?.icon;

  return (
    <div className="relative">
      <button
        id={id}
        aria-label={ariaLabel}
        aria-expanded={open}
        ref={triggerRef}
        aria-controls={open ? menuId : undefined}
        onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setSearch(''); setOpen(true); } }}
        aria-haspopup="listbox"
        type="button"
        disabled={disabled}
        onClick={() => { if (disabled) return; setSearch(''); setOpen(!open); }}
        className={cn(
          "w-full h-11 px-3.5 pr-10 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-[15px] font-medium text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all flex items-center",
          !selected && 'text-slate-400',
          disabled && 'opacity-50 cursor-not-allowed',
          className,
        )}
      >
        {SelectedIcon && <SelectedIcon className="w-4 h-4 text-slate-400 shrink-0 mr-2" />}
        <span className="truncate flex-1">{selected ? selected.label : placeholder || 'Seleccionar'}</span>
        <ChevronDown className={cn("w-4 h-4 text-slate-400 shrink-0 transition-transform", open && 'rotate-180')} />
      </button>

      {open && createPortal(
        <div
          data-dropdown-panel
          id={menuId} ref={panelRef} role="listbox"
          style={{ position: 'fixed', overflowY: 'auto', zIndex: 'var(--z-dropdown)' }}
          className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl shadow-black/20 py-1 animate-in fade-in duration-100 max-h-60 overflow-y-auto custom-scrollbar"
        >
          {searchable && (
            <div className="px-2 pb-1 pt-1 sticky top-0 bg-white dark:bg-slate-800 z-10">
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  aria-label="Buscar opciones"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Buscar..."
                  className="w-full bg-transparent outline-none text-xs font-medium text-slate-700 dark:text-slate-200 placeholder-slate-400"
                />
              </div>
            </div>
          )}
          {filteredOptions.length === 0 && (
            <p className="px-3.5 py-2.5 text-xs text-slate-400 font-medium">Sin resultados</p>
          )}
          {filteredOptions.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.value} role="option" aria-selected={value === opt.value} tabIndex={-1}
                type="button"
                onClick={() => { close(); onChange(opt.value); }}
                className={cn(
                  "w-full px-3.5 py-2.5 text-sm text-left transition-colors flex items-center gap-2",
                  opt.value === value
                    ? 'text-slate-900 dark:text-white bg-accent-500/10 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/50 font-medium',
                )}
              >
                {Icon && <Icon className="w-4 h-4 shrink-0" />}
                {opt.label}
              </button>
            );
          })}
        </div>,
        getPortalContainer(triggerRef.current),
      )}
    </div>
  );
};
