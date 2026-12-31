import { BrainCircuit } from 'lucide-react';
import { cn } from '../../utils/cn';

interface AiBadgeProps {
  label?: string;
  className?: string;
}

/**
 * Badge estándar para identificar funciones de IA en el sistema.
 * Usa el icono Sparkles como "firma" de IA de forma consistente.
 */
export const AiBadge = ({ label = 'IA', className }: AiBadgeProps) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-400 text-[9px] font-black uppercase tracking-wider',
      className,
    )}
  >
    <BrainCircuit className="w-3 h-3 shrink-0" />
    {label}
  </span>
);
