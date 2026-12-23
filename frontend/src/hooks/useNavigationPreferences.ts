import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { getNavigationPreferences } from '../services/api';
import { queryKeys } from '../services/queryKeys';

const cacheKey = (orgId: string | null | undefined, userId: string | null | undefined) =>
  `sparkbot:nav-prefs:${orgId ?? 'anonymous'}:${userId ?? 'anonymous'}`;

const readCachedHidden = (orgId: string | null | undefined, userId: string | null | undefined): string[] => {
  try {
    const raw = localStorage.getItem(cacheKey(orgId, userId));
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed.filter((m): m is string => typeof m === 'string') : [];
  } catch {
    return [];
  }
};

/**
 * H4.5/V5 — Preferencias personales de navegación del usuario autenticado.
 *
 * Devuelve `hiddenModules` (Set de ids/paths ocultos). Mientras la query
 * carga se usa la última copia conocida en localStorage (misma org + mismo
 * usuario) para evitar parpadeo del sidebar; el servidor sigue siendo la
 * fuente de verdad y la caché se separa por organización y por usuario.
 *
 * Las preferencias SOLO ocultan ítems ya autorizados por RBAC; nunca
 * habilitan acceso.
 */
export const useNavigationPreferences = () => {
  const { organizationId, user } = useAuth();
  const userId = user?.id ?? null;

  const query = useQuery({
    queryKey: queryKeys.navigationPreferences.get(organizationId, userId),
    queryFn: () => getNavigationPreferences(),
    enabled: !!organizationId,
    staleTime: 60 * 1000,
    placeholderData: { preferences: { hiddenModules: readCachedHidden(organizationId, userId) }, modules: [] },
  });

  // Refleja la respuesta del servidor en la caché local para el próximo paint.
  useEffect(() => {
    const hidden = query.data?.preferences?.hiddenModules;
    if (!organizationId || !Array.isArray(hidden) || query.isPlaceholderData) return;
    try {
      localStorage.setItem(cacheKey(organizationId, userId), JSON.stringify(hidden));
    } catch { /* almacenamiento no disponible */ }
  }, [query.data, query.isPlaceholderData, organizationId, userId]);

  const hiddenModules = useMemo(() => {
    const fromServer = query.data?.preferences?.hiddenModules;
    return new Set<string>(Array.isArray(fromServer) ? fromServer : readCachedHidden(organizationId, userId));
  }, [query.data, organizationId, userId]);

  return {
    hiddenModules,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
};
