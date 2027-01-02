import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Lock, RotateCcw, Eye, Save } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { isConnectedWhatsAppCloudApi, useConnections } from '../../../contexts/ConnectionsContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { useNotifications } from '../../../contexts/NotificationContext';
import {
  getNavigationPreferences,
  updateNavigationPreferences,
  resetNavigationPreferences,
} from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { buildNavigationCatalog } from '../../../components/layout/navigationCatalog';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { Loader } from '../../../components/ui/Loader';

const cacheKey = (orgId: string | null | undefined, userId: string | null | undefined) =>
  `sparkbot:nav-prefs:${orgId ?? 'anonymous'}:${userId ?? 'anonymous'}`;

const NavToggle = ({ checked, onChange, disabled, label }: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
}) => (
  <label className={`flex items-center gap-3 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
    <span className="relative shrink-0">
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
      <span className="block w-10 h-6 rounded-full bg-slate-200 dark:bg-slate-700 peer-checked:bg-accent-500 transition-colors peer-disabled:opacity-60" />
      <span className="absolute left-1 top-1 w-4 h-4 rounded-full bg-white transition-transform peer-checked:translate-x-4" />
    </span>
  </label>
);

/**
 * H4.5 — "Personalización del espacio de trabajo".
 * El usuario elige qué módulos autorizados ve en su sidebar. Las
 * preferencias solo OCULTAN: los módulos sin acceso se muestran deshabilitados
 * y el backend/RBAC sigue siendo la autoridad. Los cambios se guardan
 * automáticamente (PUT con la lista completa de ocultos).
 */
export const NavigationPreferences = () => {
  const { user, organizationId } = useAuth();
  const { can } = usePermissions();
  const { connections } = useConnections();
  const hasConnectedCloudApi = connections.some(isConnectedWhatsAppCloudApi);
  const { addNotification } = useNotifications();
  const queryClient = useQueryClient();
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const prefsQuery = useQuery({
    queryKey: queryKeys.navigationPreferences.get(organizationId, user?.id),
    queryFn: () => getNavigationPreferences(),
    enabled: !!organizationId,
    staleTime: 60 * 1000,
  });

  const hidden = useMemo(
    () => new Set<string>(prefsQuery.data?.preferences?.hiddenModules ?? []),
    [prefsQuery.data]
  );

  const catalog = useMemo(
    () => buildNavigationCatalog(undefined, user?.role || 'empresa', can)
      .map(category => ({
        ...category,
        modules: category.modules.filter(module => module.id !== '/whatsapp-templates' || hasConnectedCloudApi),
      }))
      .filter(category => category.modules.length > 0),
    [user?.role, can, hasConnectedCloudApi]
  );

  const persist = (nextHidden: Set<string>) => {
    const list = [...nextHidden];
    // Actualización optimista de la caché (sidebar reacciona al instante).
    queryClient.setQueryData(queryKeys.navigationPreferences.get(organizationId, user?.id), (old: any) => ({
      ...(old ?? {}),
      preferences: { hiddenModules: list },
    }));
    try {
      localStorage.setItem(cacheKey(organizationId, user?.id), JSON.stringify(list));
    } catch { /* noop */ }
    setSavedAt(Date.now());
  };

  const saveMutation = useMutation({
    mutationFn: (hiddenModules: string[]) => updateNavigationPreferences(hiddenModules),
    onSuccess: (_data, hiddenModules) => {
      persist(new Set(hiddenModules));
      addNotification({ type: 'success', title: 'Navegación actualizada', message: 'Tus preferencias de módulos se guardaron.' });
    },
    onError: () => {
      void prefsQuery.refetch();
      addNotification({ type: 'error', title: 'Error', message: 'No se pudieron guardar las preferencias de navegación.' });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => resetNavigationPreferences(),
    onSuccess: () => {
      persist(new Set());
      addNotification({ type: 'success', title: 'Navegación restaurada', message: 'Se restauraron los módulos predeterminados.' });
    },
    onError: () => {
      void prefsQuery.refetch();
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo restaurar la configuración.' });
    },
  });

  const toggleModule = (id: string, visible: boolean) => {
    const next = new Set(hidden);
    if (visible) next.delete(id); else next.add(id);
    saveMutation.mutate([...next]);
  };

  const showAll = () => saveMutation.mutate([]);
  const reset = () => resetMutation.mutate();

  if (prefsQuery.isLoading) {
    return <div className="py-10 flex justify-center"><Loader size="sm" /></div>;
  }

  const visibleCount = catalog.reduce(
    (acc, cat) => acc + cat.modules.filter((m) => m.authorized && !m.essential && !hidden.has(m.id)).length,
    0
  );
  const authorizedCount = catalog.reduce((acc, cat) => acc + cat.modules.filter((m) => m.authorized && !m.essential).length, 0);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-dark-card/60 rounded-2xl p-5 md:p-6 shadow-sm border border-gray-100 dark:border-white/5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-1">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-bold text-slate-900 dark:text-white">Módulos del menú</h2>
            <p className={`${LIST_SECONDARY} mt-0.5`}>
              Elige qué módulos autorizados aparecen en tu barra lateral. Los cambios se guardan automáticamente
              y aplican solo a tu usuario en esta organización.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {savedAt && !saveMutation.isPending && !resetMutation.isPending && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle className="w-3.5 h-3.5" /> Guardado
              </span>
            )}
            {(saveMutation.isPending || resetMutation.isPending) && <Loader size="sm" />}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-4">
          <button
            type="button"
            onClick={showAll}
            disabled={saveMutation.isPending || resetMutation.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-[11px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-200 hover:border-accent-500/50 hover:text-accent-500 transition-all disabled:opacity-50"
          >
            <Eye className="w-3.5 h-3.5" /> Mostrar todos los permitidos
          </button>
          <button
            type="button"
            onClick={reset}
            disabled={saveMutation.isPending || resetMutation.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-[11px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-200 hover:border-accent-500/50 hover:text-accent-500 transition-all disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Restaurar predeterminada
          </button>
          <span className={`${LIST_SECONDARY} ml-auto`}>
            {visibleCount} de {authorizedCount} módulos visibles
          </span>
        </div>
      </div>

      {catalog.map((category) => (
        <div key={category.id} className="bg-white dark:bg-dark-card/60 rounded-2xl p-5 md:p-6 shadow-sm border border-gray-100 dark:border-white/5">
          <h3 className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-4">{category.id}</h3>
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {category.modules.map((mod) => {
              const Icon = mod.icon;
              const isVisible = mod.authorized && !hidden.has(mod.id);
              return (
                <li key={mod.id} className="flex items-center gap-3 py-3">
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isVisible ? 'bg-accent-500/10 text-accent-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={`text-sm font-bold ${isVisible ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                        {mod.label}
                      </span>
                      {!mod.authorized && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-500 dark:text-slate-400 text-[9px] font-black uppercase tracking-widest">
                          <Lock className="w-2.5 h-2.5" /> Sin acceso
                        </span>
                      )}
                      {mod.essential && mod.authorized && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-500 dark:text-slate-400 text-[9px] font-black uppercase tracking-widest">
                          Esencial
                        </span>
                      )}
                    </span>
                    {mod.description && <span className={`${LIST_SECONDARY} block mt-0.5`}>{mod.description}</span>}
                  </span>
                  <NavToggle
                    label={mod.label}
                    checked={isVisible}
                    disabled={!mod.authorized || mod.essential || saveMutation.isPending || resetMutation.isPending}
                    onChange={(visible) => toggleModule(mod.id, visible)}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="flex items-start gap-3 rounded-xl bg-gray-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 p-4">
        <Save className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
        <p className={LIST_SECONDARY}>
          Ocultar un módulo solo lo quita de tu menú: sigue autorizado y puedes abrirlo por su ruta.
          Los accesos de cuenta (Ajustes, Ayuda, Notificaciones) y el Dashboard no se pueden ocultar.
          Tu configuración es independiente por organización.
        </p>
      </div>
    </div>
  );
};
