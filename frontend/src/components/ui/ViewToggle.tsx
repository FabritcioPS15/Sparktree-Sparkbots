import { List, LayoutGrid } from 'lucide-react';
import { cn } from '../../utils/cn';

export type ViewMode = 'table' | 'grid';

export interface ViewToggleProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
  className?: string;
}

export const ViewToggle = ({ value, onChange, className }: ViewToggleProps) => {
  return (
    <div role="group" aria-label="Vista de resultados" className={cn("flex items-center dark:bg-dark-card rounded-xl p-1 border border-gray-200 dark:border-white/5", className)}>
      <button
        type="button"
        onClick={() => onChange('table')}
        className={cn(
          "p-1.5 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
          value === 'table'
            ? 'bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white'
            : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
        )}
        aria-label="Tabla" aria-pressed={value === 'table'} title="Tabla"
      >
        <List className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => onChange('grid')}
        className={cn(
          "p-1.5 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
          value === 'grid'
            ? 'bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white'
            : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
        )}
        aria-label="Cuadrícula" aria-pressed={value === 'grid'} title="Cuadrícula"
      >
        <LayoutGrid className="w-4 h-4" />
      </button>
    </div>
  );
};
