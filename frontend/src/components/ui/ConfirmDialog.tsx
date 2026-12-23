import { AlertTriangle, Trash2, Info, CheckCircle } from 'lucide-react';
import { Modal } from './Modal';
import { Loader } from './Loader';
import { cn } from '../../utils/cn';

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info' | 'success';
  isLoading?: boolean;
}

/**
 * H4.6 — Confirmaciones unificadas.
 *
 * Construido sobre <Modal/>: hereda focus trap, restauración de foco,
 * Escape, aria-labelledby/describedby, scroll lock y la altura máxima
 * calculada (nunca invade el área del TopHeader). `isLoading` bloquea el
 * cierre accidental durante la operación.
 *
 * Variantes semánticas:
 *  - danger:   acciones destructivas (eliminar, revocar). Botón rojo.
 *  - warning:  consecuencias importantes. Botón ámbar.
 *  - info:     validación de decisión sin riesgo. Botón de acento.
 *  - success:  confirmación exitosa destacada. Botón verde.
 */
const variantConfig = {
  danger: {
    Icon: Trash2,
    iconBox: 'bg-red-500/10 text-red-500',
    confirm: 'bg-red-600 hover:bg-red-700 text-white shadow-red-500/20',
    defaultConfirmText: 'Eliminar definitivamente',
  },
  warning: {
    Icon: AlertTriangle,
    iconBox: 'bg-amber-500/10 text-amber-500',
    confirm: 'bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/20',
    defaultConfirmText: 'Confirmar',
  },
  info: {
    Icon: Info,
    iconBox: 'bg-accent-500/10 text-accent-500',
    confirm: 'bg-accent-500 hover:bg-accent-600 text-black shadow-accent-500/20',
    defaultConfirmText: 'Confirmar',
  },
  success: {
    Icon: CheckCircle,
    iconBox: 'bg-emerald-500/10 text-emerald-500',
    confirm: 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-500/20',
    defaultConfirmText: 'Aceptar',
  },
} as const;

export const ConfirmDialog = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmText,
  cancelText = 'Cancelar',
  variant = 'danger',
  isLoading = false,
}: ConfirmDialogProps) => {
  const config = variantConfig[variant];
  const { Icon } = config;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      loading={isLoading}
      icon={
        <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl', config.iconBox)}>
          <Icon className="w-5 h-5" />
        </span>
      }
      title={title}
      footer={
        <div className="flex gap-3">
          <button
            type="button"
            data-autofocus onClick={onClose}
            disabled={isLoading}
            className="flex-1 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={cn(
              'flex-1 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2',
              config.confirm
            )}
          >
            {isLoading ? <><Loader size="xs" /> Procesando...</> : (confirmText ?? config.defaultConfirmText)}
          </button>
        </div>
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{message}</p>
    </Modal>
  );
};
