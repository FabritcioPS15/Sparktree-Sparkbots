import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, Volume2, Moon, BellOff, Save, Settings2 } from 'lucide-react';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LIST_SECONDARY, LIST_PRIMARY } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { cn } from '../../../utils/cn';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const Toggle = ({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={cn(
      'relative h-6 w-11 rounded-full transition-colors disabled:opacity-50',
      checked ? 'bg-accent-500' : 'bg-slate-300 dark:bg-slate-600'
    )}
  >
    <span className={cn(
      'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
      checked ? 'left-[22px]' : 'left-0.5'
    )} />
  </button>
);

/**
 * H5 — Panel de preferencias de notificación del usuario.
 * muted_categories se aplican en el servidor (publish); desktop/sound/quiet
 * hours en el cliente (NotificationContext).
 */
export const NotificationPreferencesPanel = () => {
  const { organizationId } = useAuth();
  const { refreshNotificationPreferences } = useNotifications();
  const queryClient = useQueryClient();

  const prefsQuery = useQuery({
    queryKey: queryKeys.notifications.preferences(organizationId),
    queryFn: getNotificationPreferences,
    enabled: !!organizationId,
    retry: 1,
  });

  const prefs: NotificationPreferences = prefsQuery.data?.preferences || {
    mutedCategories: [], desktopEnabled: true, soundEnabled: true, quietHours: null,
  };
  const categories = prefsQuery.data?.categories || [];

  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('07:00');
  const [quietEnabled, setQuietEnabled] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (prefs.quietHours) {
      setQuietStart(prefs.quietHours.start);
      setQuietEnd(prefs.quietHours.end);
      setQuietEnabled(true);
    } else {
      setQuietEnabled(false);
    }
  }, [prefs.quietHours]);

  const mutation = useMutation({
    mutationFn: updateNotificationPreferences,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications.preferences(organizationId) });
      void refreshNotificationPreferences();
      setLocalError('');
    },
    onError: (e: any) => {
      setLocalError(e?.response?.data?.error || 'No se pudieron guardar las preferencias.');
    },
  });

  const save = (patch: Partial<NotificationPreferences>) => mutation.mutate(patch);

  const toggleCategory = (categoryId: string) => {
    const muted = new Set(prefs.mutedCategories);
    if (muted.has(categoryId)) muted.delete(categoryId);
    else muted.add(categoryId);
    save({ mutedCategories: [...muted] });
  };

  const saveQuietHours = () => {
    if (!TIME_RE.test(quietStart) || !TIME_RE.test(quietEnd)) {
      setLocalError('El horario silencioso debe tener formato HH:MM.');
      return;
    }
    save({ quietHours: quietEnabled ? { start: quietStart, end: quietEnd } : null });
  };

  if (prefsQuery.isLoading) {
    return <div className="p-8 text-center text-sm text-slate-400">Cargando preferencias...</div>;
  }
  if (prefsQuery.isError) {
    return (
      <div className="p-4">
        <EmptyState
          icon={Settings2}
          title="Preferencias no disponibles"
          description="No se pudieron cargar tus preferencias de notificación. Inténtalo de nuevo más tarde."
        />
      </div>
    );
  }

  return (
    <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
      <Card className="p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Monitor className="h-4 w-4 text-accent-500" /> Canales
        </h3>
        <p className={`${LIST_SECONDARY} mt-1 mb-4`}>Cómo quieres recibir los avisos en este dispositivo.</p>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
            <div>
              <p className={LIST_PRIMARY}>Notificaciones de escritorio</p>
              <p className={LIST_SECONDARY}>Avisos del sistema aunque la pestaña esté inactiva.</p>
            </div>
            <Toggle checked={prefs.desktopEnabled} onChange={(v) => save({ desktopEnabled: v })} disabled={mutation.isPending} />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
            <div>
              <p className={LIST_PRIMARY}>Sonidos y toasts</p>
              <p className={LIST_SECONDARY}>Alertas emergentes dentro de la aplicación.</p>
            </div>
            <Toggle checked={prefs.soundEnabled} onChange={(v) => save({ soundEnabled: v })} disabled={mutation.isPending} />
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Moon className="h-4 w-4 text-indigo-500" /> Horario silencioso
        </h3>
        <p className={`${LIST_SECONDARY} mt-1 mb-4`}>Silencia toasts y avisos de escritorio en este rango (las notificaciones de error siempre pasan).</p>
        <div className="flex items-center gap-3">
          <Toggle checked={quietEnabled} onChange={setQuietEnabled} disabled={mutation.isPending} />
          <span className={LIST_PRIMARY}>{quietEnabled ? 'Activado' : 'Desactivado'}</span>
        </div>
        {quietEnabled && (
          <div className="mt-4 flex items-center gap-2">
            <input
              type="time"
              value={quietStart}
              onChange={(e) => setQuietStart(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <span className={LIST_SECONDARY}>a</span>
            <input
              type="time"
              value={quietEnd}
              onChange={(e) => setQuietEnd(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={saveQuietHours}
              disabled={mutation.isPending}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-accent-500 px-3 py-2 text-xs font-bold text-white hover:bg-accent-600 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> Guardar
            </button>
          </div>
        )}
        {localError && <p className="mt-3 text-sm font-semibold text-rose-500">{localError}</p>}
      </Card>

      <Card className="p-5 lg:col-span-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <BellOff className="h-4 w-4 text-amber-500" /> Categorías silenciadas
        </h3>
        <p className={`${LIST_SECONDARY} mt-1 mb-4`}>
          Las categorías silenciadas no se entregan (no aparecen en tu campana ni generan avisos).
        </p>
        {categories.length === 0 ? (
          <EmptyState icon={Volume2} title="Sin categorías" description="No hay categorías de notificación disponibles." />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => {
              const muted = prefs.mutedCategories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleCategory(cat.id)}
                  disabled={mutation.isPending}
                  className={cn(
                    'flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors disabled:opacity-50',
                    muted
                      ? 'border-amber-300 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10'
                      : 'border-slate-200 hover:border-accent-300 dark:border-slate-700 dark:hover:border-accent-500/40'
                  )}
                >
                  <span className={LIST_PRIMARY}>{cat.label}</span>
                  {muted
                    ? <Badge variant="warning" size="xs">Silenciada</Badge>
                    : <Badge variant="success" size="xs">Activa</Badge>}
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
};
