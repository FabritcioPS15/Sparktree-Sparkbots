import { useState, useRef, useEffect, useCallback } from 'react';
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
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  className?: string;
  searchable?: boolean;
}

export const Dropdown = ({ value, onChange, options, placeholder, className, searchable = false }: DropdownProps) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });

  const filteredOptions = searchable && search.trim()
    ? options.filter((opt) => opt.label.toLowerCase().includes(search.trim().toLowerCase()))
    : options;

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setPos({ top: rect.bottom + 6, left: rect.left, width: rect.width });
  }, []);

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
    const handler = (e: MouseEvent) => {
      if (
        triggerRef.current && !triggerRef.current.contains(e.target as Node) &&
        !(e.target instanceof Element && e.target.closest('[data-dropdown-panel]'))
      ) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  const selected = options.find(o => o.value === value);
  const SelectedIcon = selected?.icon;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => { updatePos(); setSearch(''); setOpen(!open); }}
        className={cn(
          "w-full h-10 px-3.5 pr-10 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all flex items-center",
          !selected && 'text-slate-400',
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
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, zIndex: 9999 }}
          className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl shadow-black/20 py-1 animate-in fade-in duration-100 max-h-60 overflow-y-auto custom-scrollbar"
        >
          {searchable && (
            <div className="px-2 pb-1 pt-1 sticky top-0 bg-white dark:bg-slate-800 z-10">
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  autoFocus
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
                key={opt.value}
                type="button"
                onClick={() => { onChange(opt.value); setOpen(false); }}
                className={cn(
                  "w-full px-3.5 py-2.5 text-sm text-left transition-colors flex items-center gap-2",
                  opt.value === value
                    ? 'text-accent-500 bg-accent-500/10 font-black'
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
