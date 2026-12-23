import { Router, Request, Response } from 'express';
import { navigationPreferencesService } from './navigationPreferences.service';
import { NAVIGATION_MODULES } from './navigationCatalog';

/**
 * H4.5 — Preferencias de navegación del usuario autenticado.
 *
 * Autogestión: cualquier usuario autenticado con organización activa puede
 * leer/modificar/restaurar SUS propias preferencias. No se acepta user_id ni
 * organization_id del cliente — se toman de req.userId / req.organizationId
 * (tenant middleware). Las preferencias solo ocultan ítems del sidebar; nunca
 * conceden acceso (la autoridad sigue siendo RBAC en backend y frontend).
 */
const router = Router();

const getContext = (req: Request) => ({
  organizationId: req.organizationId!,
  userId: req.userId!,
});

// GET /api/users/navigation-preferences
router.get('/navigation-preferences', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const preferences = await navigationPreferencesService.get(organizationId, userId);
    res.json({ preferences, modules: NAVIGATION_MODULES });
  } catch (error) {
    console.error('Error getting navigation preferences:', error);
    res.status(500).json({ error: 'No se pudieron obtener las preferencias de navegación' });
  }
});

// PUT /api/users/navigation-preferences — body: { hiddenModules: string[] }
router.put('/navigation-preferences', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const body = req.body || {};
    const result = await navigationPreferencesService.update(organizationId, userId, body.hiddenModules);
    if (result === null) {
      return res.status(501).json({ error: 'La personalización de navegación aún no está disponible en esta base de datos' });
    }
    res.json({ preferences: result });
  } catch (error: any) {
    if (error?.statusCode === 400) return res.status(400).json({ error: error.message });
    console.error('Error updating navigation preferences:', error);
    res.status(500).json({ error: 'No se pudieron guardar las preferencias de navegación' });
  }
});

// DELETE /api/users/navigation-preferences — restaura valores predeterminados
router.delete('/navigation-preferences', async (req: Request, res: Response) => {
  try {
    const { organizationId, userId } = getContext(req);
    const result = await navigationPreferencesService.reset(organizationId, userId);
    if (result === null) {
      return res.status(501).json({ error: 'La personalización de navegación aún no está disponible en esta base de datos' });
    }
    res.json({ preferences: result });
  } catch (error) {
    console.error('Error resetting navigation preferences:', error);
    res.status(500).json({ error: 'No se pudieron restaurar las preferencias de navegación' });
  }
});

export default router;
