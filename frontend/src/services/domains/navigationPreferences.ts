import api from '../http';

// ---------- H4.5: Preferencias de navegación ----------
// hiddenModules: ids (paths) de módulos del sidebar ocultos por el usuario.
// Solo ocultan ítems ya autorizados por RBAC; nunca conceden acceso.

export interface NavigationPreferences {
  hiddenModules: string[];
}

export interface NavigationModuleInfo {
  id: string;
  path: string;
  label: string;
  essential?: boolean;
}

export const getNavigationPreferences = async (): Promise<{ preferences: NavigationPreferences; modules: NavigationModuleInfo[] }> => {
  const response = await api.get('/users/navigation-preferences');
  return response.data;
};

export const updateNavigationPreferences = async (hiddenModules: string[]) => {
  const response = await api.put('/users/navigation-preferences', { hiddenModules });
  return response.data as { preferences: NavigationPreferences };
};

export const resetNavigationPreferences = async () => {
  const response = await api.delete('/users/navigation-preferences');
  return response.data as { preferences: NavigationPreferences };
};
