import { Router, Request, Response } from 'express';
import { requirePermission } from '../../access/access.middleware';
import { BUSINESS_MODULE_CATALOG, businessProfileService, type BusinessType } from './businessProfile.service';

const router = Router();
const BUSINESS_TYPES = new Set<BusinessType>(['individual', 'company']);
const INDUSTRIES = new Set(['automotive', 'dental', 'beauty', 'education', 'import_export', 'services', 'other']);
const validInput = (body: any): body is { businessType: BusinessType; industry: string; description: string } =>
  BUSINESS_TYPES.has(body?.businessType) && INDUSTRIES.has(body?.industry)
  && typeof body?.description === 'string' && body.description.trim().length >= 10 && body.description.length <= 1200;

router.get('/business-profile', requirePermission('dashboard.read'), async (req: Request, res: Response) => {
  try {
    res.json({ profile: await businessProfileService.get(req.organizationId!), catalog: BUSINESS_MODULE_CATALOG });
  } catch (error) {
    console.error('[BusinessProfile] get failed:', error);
    res.status(500).json({ error: 'No se pudo cargar el perfil del negocio.' });
  }
});

router.post('/business-profile/recommend', requirePermission('settings.manage'), async (req: Request, res: Response) => {
  if (!validInput(req.body)) return res.status(400).json({ error: 'Completa el tipo de titular, rubro y una descripción de al menos 10 caracteres.' });
  try {
    res.json(await businessProfileService.recommend(req.organizationId!, req.body));
  } catch (error) {
    console.error('[BusinessProfile] recommend failed:', error);
    res.status(500).json({ error: 'No se pudo generar la recomendación. Puedes volver a intentarlo.' });
  }
});

router.put('/business-profile', requirePermission('settings.manage'), async (req: Request, res: Response) => {
  const { enabledModules, templateId, ...profile } = req.body || {};
  if (!validInput(profile) || !Array.isArray(enabledModules) || enabledModules.some((id: unknown) => typeof id !== 'string')
    || typeof templateId !== 'string' || templateId.length > 80) {
    return res.status(400).json({ error: 'Los datos del perfil del negocio no son válidos.' });
  }
  try {
    const saved = await businessProfileService.save(req.organizationId!, { ...profile, templateId, enabledModules });
    res.json({ profile: saved, catalog: BUSINESS_MODULE_CATALOG });
  } catch (error) {
    console.error('[BusinessProfile] save failed:', error);
    res.status(500).json({ error: 'No se pudo guardar la configuración del negocio.' });
  }
});

export default router;
