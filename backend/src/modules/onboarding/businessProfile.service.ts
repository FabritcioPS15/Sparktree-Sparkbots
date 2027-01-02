import { supabase } from '../../core/config/supabase';
import { NAVIGATION_MODULES } from '../users/navigationCatalog';
import { generateOrgText } from '../chat/aiAssistant.service';

export type BusinessType = 'individual' | 'company';
export interface BusinessProfileInput {
  businessType: BusinessType;
  industry: string;
  description: string;
  templateId: string;
  enabledModules: string[];
}

const BUSINESS_MODULE_IDS = [
  '/my-day', '/conversations', '/email', '/calendar', '/analytics', '/reports', '/crm', '/pipeline', '/tasks', '/leads', '/clients',
  '/reminders', '/sla', '/surveys', '/catalogs', '/orders', '/cotizaciones', '/promotions', '/campaigns', '/flow-manager',
  '/message-templates', '/whatsapp-templates', '/connections', '/agents', '/knowledge-bases', '/business-hours', '/assignment-rules',
];

const navigationMap = new Map(NAVIGATION_MODULES.map((module) => [module.id, module]));
export const BUSINESS_MODULE_CATALOG = BUSINESS_MODULE_IDS
  .map((id) => navigationMap.get(id))
  .filter((module): module is NonNullable<typeof module> => Boolean(module))
  .map((module) => ({ id: module.id, label: module.label }));
const validModuleIds = new Set(BUSINESS_MODULE_CATALOG.map((module) => module.id));

const CORE_MODULES = ['/conversations', '/clients', '/crm', '/reports'];
const TEMPLATE_MODULES: Record<string, string[]> = {
  automotive: [...CORE_MODULES, '/calendar', '/reminders', '/tasks', '/catalogs'],
  dental: [...CORE_MODULES, '/calendar', '/reminders', '/tasks'],
  beauty: [...CORE_MODULES, '/calendar', '/reminders', '/campaigns'],
  education: [...CORE_MODULES, '/calendar', '/reminders', '/campaigns', '/tasks'],
  import_export: [...CORE_MODULES, '/leads', '/pipeline', '/tasks', '/orders', '/cotizaciones'],
  services: [...CORE_MODULES, '/leads', '/calendar', '/reminders', '/tasks', '/flow-manager'],
  other: [...CORE_MODULES, '/leads', '/calendar', '/reminders', '/tasks', '/flow-manager'],
};

const industryNames: Record<string, string> = {
  automotive: 'Revisiones técnicas, taller o servicios automotrices',
  dental: 'Odontología o atención de salud ambulatoria',
  beauty: 'Belleza, cosmetología o cuidado personal',
  education: 'Educación o institución escolar',
  import_export: 'Importación, exportación o comercio B2B',
  services: 'Servicios profesionales o atención por citas',
  other: 'Otro tipo de negocio',
};

const normalizeModules = (modules: unknown, fallback: string[]) => {
  if (!Array.isArray(modules)) return fallback;
  const selected = [...new Set(modules.filter((id): id is string => typeof id === 'string' && validModuleIds.has(id)))];
  return [...new Set([...CORE_MODULES, ...selected])];
};

const parseRecommendation = (text: string, fallback: string[]) => {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    if (!Array.isArray(parsed.enabledModules)) return null;
    const enabledModules = normalizeModules(parsed.enabledModules, fallback);
    const reasons = parsed.reasons && typeof parsed.reasons === 'object' ? parsed.reasons : {};
    return {
      templateId: typeof parsed.templateId === 'string' ? parsed.templateId : 'custom',
      enabledModules,
      reasons: Object.fromEntries(enabledModules.map((id) => [id, String(reasons[id] || 'Recomendado para el tipo de atención descrito.').slice(0, 180)])),
    };
  } catch {
    return null;
  }
};

export const businessProfileService = {
  catalog: BUSINESS_MODULE_CATALOG,

  async get(organizationId: string) {
    const { data, error } = await supabase.from('organization_business_profiles').select('*')
      .eq('organization_id', organizationId).maybeSingle();
    if (error) throw error;
    return data || null;
  },

  async recommend(organizationId: string, input: Pick<BusinessProfileInput, 'businessType' | 'industry' | 'description'>) {
    const fallback = TEMPLATE_MODULES[input.industry] || TEMPLATE_MODULES.other;
    const text = await generateOrgText(
      organizationId,
      `Eres un asesor de configuración de un CRM. Recomienda módulos con prudencia usando solo el catálogo permitido. Incluye siempre conversaciones, clientes y reportes. No inventes IDs ni actives funciones por permisos. Devuelve solo JSON válido: {"templateId":"...","enabledModules":["/ruta"],"reasons":{"/ruta":"motivo corto"}}. El usuario revisará y aprobará cada módulo.`,
      JSON.stringify({ businessType: input.businessType, industry: industryNames[input.industry] || input.industry, description: input.description, moduleCatalog: BUSINESS_MODULE_CATALOG }),
      500,
      0.2,
    );
    const aiSuggestion = text ? parseRecommendation(text.text, fallback) : null;
    return aiSuggestion
      ? { ...aiSuggestion, source: 'ia' as const }
      : { templateId: input.industry || 'other', enabledModules: fallback, reasons: Object.fromEntries(fallback.map((id) => [id, 'Incluido en la plantilla sugerida para este rubro.'])), source: 'plantilla' as const };
  },

  async save(organizationId: string, input: BusinessProfileInput) {
    const enabledModules = normalizeModules(input.enabledModules, TEMPLATE_MODULES[input.industry] || TEMPLATE_MODULES.other);
    const { data, error } = await supabase.from('organization_business_profiles').upsert({
      organization_id: organizationId,
      business_type: input.businessType,
      industry: input.industry,
      description: input.description.trim(),
      template_id: input.templateId || input.industry || 'other',
      enabled_modules: enabledModules,
      setup_completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'organization_id' }).select('*').single();
    if (error) throw error;
    return data;
  },
};
