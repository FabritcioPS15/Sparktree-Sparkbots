import { Router, Request, Response } from 'express';
import { requirePermission } from '../../access/access.middleware';
import { customFieldsService, CUSTOM_FIELD_ENTITIES, CUSTOM_FIELD_TYPES, type CustomFieldEntity, type CustomFieldType } from './customFields.service';

const router = Router();
const isEntity = (value: unknown): value is CustomFieldEntity => CUSTOM_FIELD_ENTITIES.includes(value as CustomFieldEntity);
const isType = (value: unknown): value is CustomFieldType => CUSTOM_FIELD_TYPES.includes(value as CustomFieldType);
const fail = (res: Response, error: any, fallback: string) => res.status(error?.statusCode || 500).json({ error: error?.message || fallback });

router.get('/definitions/:entityType', requirePermission('settings.read'), async (req: Request, res: Response) => {
  if (!isEntity(req.params.entityType)) return res.status(400).json({ error: 'Tipo de registro no válido.' });
  try { res.json({ fields: await customFieldsService.list(req.organizationId!, req.params.entityType) }); }
  catch (error) { fail(res, error, 'No se pudieron cargar los campos.'); }
});

router.post('/definitions', requirePermission('settings.manage'), async (req: Request, res: Response) => {
  const { entityType, label, fieldType, options = [], required = false } = req.body || {};
  if (!isEntity(entityType) || !isType(fieldType) || typeof label !== 'string' || label.trim().length < 2 || label.trim().length > 60
    || !Array.isArray(options) || options.length > 30 || options.some((item: unknown) => typeof item !== 'string' || item.trim().length > 80)
    || typeof required !== 'boolean' || (fieldType === 'select' && options.length < 2)) {
    return res.status(400).json({ error: 'Revisa el nombre, tipo y opciones del campo.' });
  }
  try { res.status(201).json({ field: await customFieldsService.create(req.organizationId!, { entityType, label: label.trim(), fieldType, options: options.map((item: string) => item.trim()).filter(Boolean), required }) }); }
  catch (error) { fail(res, error, 'No se pudo crear el campo.'); }
});

router.delete('/definitions/:id', requirePermission('settings.manage'), async (req: Request, res: Response) => {
  try {
    const deleted = await customFieldsService.delete(req.organizationId!, req.params.id);
    if (!deleted) return res.status(404).json({ error: 'No se encontró el campo.' });
    res.json({ success: true });
  } catch (error) { fail(res, error, 'No se pudo eliminar el campo.'); }
});

for (const entityType of CUSTOM_FIELD_ENTITIES) {
  const permission = entityType === 'contact' ? 'crm.read' : 'calendar.read';
  const writePermission = entityType === 'contact' ? 'crm.manage' : 'calendar.manage';
  router.get(`/${entityType}/:entityId/values`, requirePermission(permission), async (req: Request, res: Response) => {
    try { res.json({ fields: await customFieldsService.getValues(req.organizationId!, entityType, req.params.entityId) }); }
    catch (error) { fail(res, error, 'No se pudieron cargar los valores.'); }
  });
  router.put(`/${entityType}/:entityId/values`, requirePermission(writePermission), async (req: Request, res: Response) => {
    if (!req.body?.values || typeof req.body.values !== 'object' || Array.isArray(req.body.values)) return res.status(400).json({ error: 'Los valores no son válidos.' });
    try { res.json({ fields: await customFieldsService.saveValues(req.organizationId!, entityType, req.params.entityId, req.body.values) }); }
    catch (error) { fail(res, error, 'No se pudieron guardar los valores.'); }
  });
}

export default router;
