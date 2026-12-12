import { ShieldX } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { HeaderButton } from '../ui/HeaderButton';

/**
 * Estado de acceso denegado por permisos (UX solamente).
 * El backend rechaza igualmente cualquier operación no autorizada.
 */
export const AccessDenied = () => {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-500 dark:bg-rose-500/10">
          <ShieldX className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Acceso no autorizado</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          No tienes permisos para ver esta sección. Si crees que es un error,
          contacta al administrador de tu organización.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <HeaderButton onClick={() => navigate(-1)}>Volver</HeaderButton>
          <HeaderButton onClick={() => navigate('/')} variant="primary">Ir al inicio</HeaderButton>
        </div>
      </div>
    </div>
  );
};
