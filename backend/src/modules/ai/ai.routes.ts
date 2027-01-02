import { Router, Request, Response } from 'express';
import { supabase } from '../../core/config/supabase';
import { clearGlobalAiProviderCache } from '../chat/aiAssistant.service';
import { requirePermission } from '../../access/access.middleware';
import { aiAccessService, AI_PROVIDER_IDS } from './aiAccess.service';

const router = Router();
const SUPPORTED_PROVIDERS = new Set(['openai', 'anthropic', 'llama', 'local']);

const maskKey = (key?: string | null) => {
  if (!key || key.length < 8) return '';
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
};

const run = (res: Response, fallback: string) => (error: any) => {
  const status = Number(error?.status) || 500;
  if (status >= 500) console.error(fallback, error);
  res.status(status).json({ error: error?.message || fallback });
};

// La empresa puede ver estado/cuota y configurar su proveedor propio. Nunca
// se devuelve una clave de plataforma ni una clave propia en estas respuestas.
router.get('/my/config', requirePermission('ai.use'), async (req: Request, res: Response) => {
  try { res.json(await aiAccessService.getOverview(req.organizationId!)); }
  catch (error) { run(res, 'No se pudo cargar la configuración de IA.')(error); }
});

router.put('/my/source', requirePermission('settings.manage'), async (req: Request, res: Response) => {
  try { res.json({ source: await aiAccessService.setSource(req.organizationId!, req.body?.source) }); }
  catch (error) { run(res, 'No se pudo cambiar el proveedor de IA.')(error); }
});

router.put('/my/providers', requirePermission('settings.manage'), async (req: Request, res: Response) => {
  const { provider, apiKey, model, baseUrl } = req.body || {};
  if (!AI_PROVIDER_IDS.includes(provider) || typeof apiKey !== 'string' || typeof model !== 'string' || (baseUrl !== undefined && typeof baseUrl !== 'string')) {
    return res.status(400).json({ error: 'Proveedor, clave o modelo inválidos.' });
  }
  try { res.json({ provider: await aiAccessService.saveCustomProvider(req.organizationId!, { provider, apiKey, model, baseUrl }) }); }
  catch (error) { run(res, 'No se pudo guardar el proveedor propio.')(error); }
});

router.delete('/my/providers/:provider', requirePermission('settings.manage'), async (req: Request, res: Response) => {
  try { res.json(await aiAccessService.deleteCustomProvider(req.organizationId!, req.params.provider)); }
  catch (error) { run(res, 'No se pudo eliminar el proveedor propio.')(error); }
});

// Controles y cuotas globales, solo superadministración.
router.get('/organizations', requirePermission('platform.manage'), async (_req: Request, res: Response) => {
  try { res.json(await aiAccessService.listOrganizationsForPlatform()); }
  catch (error) { run(res, 'No se pudo cargar el acceso de IA por organización.')(error); }
});

router.put('/organizations/:id/access', requirePermission('platform.manage'), async (req: Request, res: Response) => {
  const { platformEnabled, monthlyTokenLimit } = req.body || {};
  try { res.json(await aiAccessService.updateOrganizationAccess(req.params.id, { platformEnabled, monthlyTokenLimit })); }
  catch (error) { run(res, 'No se pudo guardar el acceso de IA.')(error); }
});

// GET /api/ai/providers
router.get('/providers', requirePermission('platform.manage'), async (_req: Request, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('platform_ai_provider_configs')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) throw error;
    res.json((data || []).map((provider: any) => ({
      id: provider.id,
      provider: provider.provider,
      apiKey: maskKey(provider.api_key),
      model: provider.default_model,
      baseUrl: provider.base_url,
      configured: provider.is_active,
    })));
  } catch (error) {
    console.error('Error fetching platform AI providers:', error);
    res.status(500).json({ error: 'No se pudieron obtener los proveedores globales de IA.' });
  }
});

// POST /api/ai/providers
router.post('/providers', requirePermission('platform.manage'), async (req: Request, res: Response) => {
  try {
    const { provider, apiKey, model, baseUrl } = req.body || {};
    if (!SUPPORTED_PROVIDERS.has(provider) || typeof apiKey !== 'string' || !apiKey.trim()) {
      return res.status(400).json({ error: 'Proveedor o API key inválidos.' });
    }

    const { data, error } = await supabase
      .from('platform_ai_provider_configs')
      .upsert({
        provider,
        api_key: apiKey.trim(),
        default_model: model || 'gpt-4o',
        base_url: baseUrl || null,
        is_active: true,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'provider' })
      .select()
      .single();

    if (error) throw error;
    clearGlobalAiProviderCache();
    res.status(201).json({
      id: data.id,
      provider: data.provider,
      apiKey: maskKey(data.api_key),
      model: data.default_model,
      baseUrl: data.base_url,
      configured: data.is_active,
    });
  } catch (error) {
    console.error('Error saving platform AI provider:', error);
    res.status(500).json({ error: 'No se pudo guardar el proveedor global de IA.' });
  }
});

// DELETE /api/ai/providers/:provider
router.delete('/providers/:provider', requirePermission('platform.manage'), async (req: Request, res: Response) => {
  try {
    if (!SUPPORTED_PROVIDERS.has(req.params.provider)) {
      return res.status(400).json({ error: 'Proveedor inválido.' });
    }
    const { error } = await supabase
      .from('platform_ai_provider_configs')
      .delete()
      .eq('provider', req.params.provider);
    if (error) throw error;
    clearGlobalAiProviderCache();
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting platform AI provider:', error);
    res.status(500).json({ error: 'No se pudo eliminar el proveedor global de IA.' });
  }
});

// POST /api/ai/providers/current/:provider/test
router.post('/providers/current/:provider/test', requirePermission('platform.manage'), async (req: Request, res: Response) => {
  try {
    if (!SUPPORTED_PROVIDERS.has(req.params.provider)) {
      return res.status(400).json({ error: 'Proveedor inválido.' });
    }
    const { data, error } = await supabase
      .from('platform_ai_provider_configs')
      .select('provider, default_model, is_active')
      .eq('provider', req.params.provider)
      .maybeSingle();

    if (error) throw error;
    if (!data?.is_active) return res.status(404).json({ error: 'Proveedor global no configurado.' });
    res.json({ success: true, message: 'Proveedor global configurado.', provider: data.provider, model: data.default_model });
  } catch (error) {
    console.error('Error testing platform AI provider:', error);
    res.status(500).json({ error: 'No se pudo verificar el proveedor global de IA.' });
  }
});

export default router;
