import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';
import { NAVIGATION_MODULES, validateHiddenModules } from './navigationCatalog';

/**
 * H4.5 — Preferencias de navegación por usuario.
 *
 * hidden_modules: ids (paths) de módulos del sidebar que el usuario eligió
 * ocultar. Solo OCULTA: la visibilidad real sigue siendo RBAC
 * (filterSidebarGroups en el cliente + requireModuleAccess/requirePermission
 * en el servidor). El backend valida cada id contra NAVIGATION_MODULES y
 * rechaza módulos esenciales.
 *
 * Si la tabla user_navigation_preferences no existe aún (pre-migración 023),
 * get() devuelve defaults y update()/reset() devuelven null para que la ruta
 * responda 501 — mismo patrón de degradación PGRST205 de H1.8/H2/H3/H5.
 */

export interface NavigationPreferences {
  hiddenModules: string[];
}

export const DEFAULT_NAVIGATION_PREFERENCES: NavigationPreferences = {
  hiddenModules: [],
};

function mapRow(row: any): NavigationPreferences {
  const hidden = Array.isArray(row?.hidden_modules)
    ? row.hidden_modules.filter((m: unknown): m is string => typeof m === 'string' && NAVIGATION_MODULES.some((mod) => mod.id === m))
    : [];
  return { hiddenModules: hidden };
}

export const navigationPreferencesService = {
  async get(organizationId: string, userId: string): Promise<NavigationPreferences> {
    const { data, error } = await supabase
      .from('user_navigation_preferences')
      .select('hidden_modules')
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      if (isMissingRelation(error)) return { ...DEFAULT_NAVIGATION_PREFERENCES };
      throw error;
    }
    return data ? mapRow(data) : { ...DEFAULT_NAVIGATION_PREFERENCES };
  },

  /**
   * Reemplaza la lista completa de módulos ocultos (la UI envía el estado
   * final, no un diff). Devuelve null si la tabla no existe (pre-023).
   */
  async update(organizationId: string, userId: string, input: unknown): Promise<NavigationPreferences | null> {
    const result = validateHiddenModules(input);
    if ('error' in result) {
      throw Object.assign(new Error(result.error), { statusCode: 400 });
    }

    const { error } = await supabase
      .from('user_navigation_preferences')
      .upsert({
        organization_id: organizationId,
        user_id: userId,
        hidden_modules: result.hidden,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'organization_id,user_id' });

    if (error) {
      if (isMissingRelation(error)) return null;
      throw error;
    }
    return { hiddenModules: result.hidden };
  },

  /** Restaura los valores predeterminados (todo visible). Null si no hay tabla. */
  async reset(organizationId: string, userId: string): Promise<NavigationPreferences | null> {
    const { error } = await supabase
      .from('user_navigation_preferences')
      .delete()
      .eq('organization_id', organizationId)
      .eq('user_id', userId);

    if (error) {
      if (isMissingRelation(error)) return null;
      throw error;
    }
    return { ...DEFAULT_NAVIGATION_PREFERENCES };
  },
};
