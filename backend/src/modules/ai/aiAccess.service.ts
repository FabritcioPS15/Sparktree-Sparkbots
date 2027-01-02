import { supabase } from '../../core/config/supabase';
import { billingService } from '../billing/billing.service';
import { DEFAULT_PLAN_LIMITS, normalizePlanType } from '../../billing/plan.catalog';
import { LLMConfig } from '../../ai/types/ai.types';

export type AiProviderSource = 'platform' | 'custom';
export type AiProviderId = 'openai' | 'anthropic' | 'llama' | 'local';
export const AI_PROVIDER_IDS: AiProviderId[] = ['openai', 'anthropic', 'llama', 'local'];
const monthStart = (date = new Date()) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
const DEFAULT_SETTINGS = { provider_source: 'platform' as AiProviderSource, platform_ai_enabled: true, custom_provider_enabled: true, monthly_token_limit_override: null as number | null };

export class AiUsageLimitError extends Error {
  status = 402;
  constructor(public readonly limit: number) { super('Se alcanzó el límite mensual de IA de SparkTree.'); }
}
export class AiProviderAccessError extends Error {
  status = 403;
  constructor() { super('La IA de SparkTree no está habilitada para esta organización.'); }
}

export const aiAccessService = {
  async getSettings(organizationId: string) {
    const { data, error } = await supabase.from('organization_ai_settings').select('*').eq('organization_id', organizationId).maybeSingle();
    if (error) throw error;
    return { ...DEFAULT_SETTINGS, ...(data || {}) };
  },

  async getMonthlyUsage(organizationId: string) {
    const { data, error } = await supabase.from('organization_ai_usage_periods').select('tokens_used, period_start')
      .eq('organization_id', organizationId).eq('period_start', monthStart()).maybeSingle();
    if (error) throw error;
    return Number(data?.tokens_used || 0);
  },

  async getEffectiveLimit(organizationId: string, settings?: any) {
    const activeSettings = settings || await this.getSettings(organizationId);
    if (activeSettings.monthly_token_limit_override !== null && activeSettings.monthly_token_limit_override !== undefined) {
      return Number(activeSettings.monthly_token_limit_override);
    }
    const entitlement = await billingService.getOrganizationEntitlement(organizationId);
    return entitlement.limits.aiTokens;
  },

  async listPlatformProviders() {
    const { data, error } = await supabase.from('platform_ai_provider_configs').select('provider, default_model, base_url')
      .eq('is_active', true).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async listCustomProviders(organizationId: string) {
    const { data, error } = await supabase.from('organization_ai_provider_configs').select('provider, default_model, base_url, is_active')
      .eq('organization_id', organizationId).eq('is_active', true).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async getOverview(organizationId: string) {
    const [settings, platformProviders, customProviders, tokensUsed] = await Promise.all([
      this.getSettings(organizationId), this.listPlatformProviders(), this.listCustomProviders(organizationId), this.getMonthlyUsage(organizationId),
    ]);
    const monthlyTokenLimit = await this.getEffectiveLimit(organizationId, settings);
    return {
      source: settings.provider_source as AiProviderSource,
      platformEnabled: Boolean(settings.platform_ai_enabled),
      customProviderEnabled: Boolean(settings.custom_provider_enabled),
      platformAvailable: Boolean(settings.platform_ai_enabled && platformProviders.length && monthlyTokenLimit !== 0),
      platformProviders: platformProviders.map((row: any) => ({ provider: row.provider, model: row.default_model })),
      customProviders: customProviders.map((row: any) => ({ provider: row.provider, model: row.default_model, baseUrl: row.base_url, configured: Boolean(row.is_active) })),
      usage: { tokensUsed, monthlyTokenLimit, unlimited: monthlyTokenLimit === -1, periodStart: monthStart() },
    };
  },

  async setSource(organizationId: string, source: AiProviderSource) {
    if (source !== 'platform' && source !== 'custom') throw Object.assign(new Error('Origen de IA no válido.'), { status: 400 });
    const settings = await this.getSettings(organizationId);
    if (source === 'platform') {
      const limit = await this.getEffectiveLimit(organizationId, settings);
      if (!settings.platform_ai_enabled || limit === 0 || !(await this.listPlatformProviders()).length) {
        throw Object.assign(new Error('La IA de SparkTree no está habilitada o configurada para esta organización.'), { status: 403 });
      }
    } else if (!settings.custom_provider_enabled || !(await this.listCustomProviders(organizationId)).length) {
      throw Object.assign(new Error('Primero configura un proveedor propio.'), { status: 400 });
    }
    const { error } = await supabase.from('organization_ai_settings').upsert({ organization_id: organizationId, provider_source: source, updated_at: new Date().toISOString() }, { onConflict: 'organization_id' });
    if (error) throw error;
    return source;
  },

  async saveCustomProvider(organizationId: string, input: { provider: AiProviderId; apiKey: string; model: string; baseUrl?: string }) {
    if (!AI_PROVIDER_IDS.includes(input.provider)) throw Object.assign(new Error('Proveedor no válido.'), { status: 400 });
    const key = input.provider === 'local' ? (input.apiKey.trim() || 'local') : input.apiKey.trim();
    if (!key || key.length > 600 || !input.model.trim() || input.model.length > 255) throw Object.assign(new Error('Completa una clave y un modelo válidos.'), { status: 400 });
    if (input.baseUrl && (input.baseUrl.length > 500 || !/^https?:\/\//i.test(input.baseUrl))) throw Object.assign(new Error('La URL base debe comenzar con http:// o https://.'), { status: 400 });
    const baseUrl = input.baseUrl?.trim() || (input.provider === 'local' ? 'http://localhost:11434/v1' : input.provider === 'llama' ? 'https://api.groq.com/openai/v1' : undefined);
    const { data, error } = await supabase.from('organization_ai_provider_configs').upsert({
      organization_id: organizationId, provider: input.provider, api_key: key, default_model: input.model.trim(), base_url: baseUrl || null, is_active: true, updated_at: new Date().toISOString(),
    }, { onConflict: 'organization_id,provider' }).select('provider, default_model, base_url, is_active').single();
    if (error) throw error;
    return { provider: data.provider, model: data.default_model, baseUrl: data.base_url, configured: Boolean(data.is_active) };
  },

  async deleteCustomProvider(organizationId: string, provider: string) {
    const { error } = await supabase.from('organization_ai_provider_configs').delete().eq('organization_id', organizationId).eq('provider', provider);
    if (error) throw error;
    return { success: true };
  },

  async resolveProvider(organizationId: string, requestedProvider?: string): Promise<{ config: LLMConfig; providerName: AiProviderId; source: AiProviderSource } | null> {
    const settings = await this.getSettings(organizationId);
    let row: any = null;
    const source = settings.provider_source as AiProviderSource;
    if (source === 'platform') {
      const limit = await this.getEffectiveLimit(organizationId, settings);
      if (!settings.platform_ai_enabled || limit === 0) return null;
      const { data, error } = await supabase.from('platform_ai_provider_configs').select('*').eq('is_active', true).order('created_at', { ascending: true });
      if (error) throw error;
      const ordered = [...(data || [])].filter((provider: any) => !requestedProvider || provider.provider === requestedProvider).sort((a: any, b: any) => {
        const rank = (provider: string) => provider === 'openai' ? 0 : provider === 'anthropic' ? 1 : 2;
        return rank(a.provider) - rank(b.provider);
      });
      row = ordered[0];
    } else {
      if (!settings.custom_provider_enabled) return null;
      let query = supabase.from('organization_ai_provider_configs').select('*').eq('organization_id', organizationId).eq('is_active', true).order('created_at', { ascending: true });
      if (requestedProvider) query = query.eq('provider', requestedProvider);
      const { data, error } = await query.limit(1).maybeSingle();
      if (error) throw error;
      row = data;
    }
    if (!row || !AI_PROVIDER_IDS.includes(row.provider)) return null;
    return {
      source,
      providerName: row.provider,
      config: { provider: row.provider === 'anthropic' ? 'anthropic' : 'openai', apiKey: row.api_key, defaultModel: row.default_model, baseUrl: row.base_url || undefined },
    };
  },

  async reservePlatformTokens(organizationId: string, tokens: number) {
    const settings = await this.getSettings(organizationId);
    if (settings.provider_source !== 'platform' || !settings.platform_ai_enabled) throw new AiProviderAccessError();
    const limit = await this.getEffectiveLimit(organizationId, settings);
    if (limit === 0) throw new AiUsageLimitError(limit);
    const { error } = await supabase.rpc('reserve_platform_ai_tokens', { p_organization_id: organizationId, p_period_start: monthStart(), p_tokens: Math.max(1, Math.ceil(tokens)), p_limit: limit });
    if (error) {
      if (error.message?.includes('AI_LIMIT_EXCEEDED')) throw new AiUsageLimitError(limit);
      throw error;
    }
    return Math.max(1, Math.ceil(tokens));
  },

  async settlePlatformTokens(organizationId: string, reserved: number, actual: number) {
    const { error } = await supabase.rpc('settle_platform_ai_tokens', { p_organization_id: organizationId, p_period_start: monthStart(), p_reserved: reserved, p_actual: Math.max(0, Math.ceil(actual)) });
    if (error) throw error;
  },

  async listOrganizationsForPlatform() {
    const { data: organizations, error } = await supabase.from('organizations').select('id, name, plan, status').order('created_at', { ascending: false });
    if (error) throw error;
    const { data: settingsRows, error: settingsError } = await supabase.from('organization_ai_settings').select('*');
    if (settingsError) throw settingsError;
    const { data: usageRows, error: usageError } = await supabase.from('organization_ai_usage_periods').select('organization_id, tokens_used').eq('period_start', monthStart());
    if (usageError) throw usageError;
    const settingsMap = new Map((settingsRows || []).map((row: any) => [row.organization_id, row]));
    const usageMap = new Map((usageRows || []).map((row: any) => [row.organization_id, Number(row.tokens_used || 0)]));
    return (organizations || []).map((org: any) => {
      const settings: any = settingsMap.get(org.id) || DEFAULT_SETTINGS;
      const plan = normalizePlanType(org.plan);
      const monthlyTokenLimit = settings.monthly_token_limit_override ?? DEFAULT_PLAN_LIMITS[plan].aiTokens;
      return { id: org.id, name: org.name, plan, platformEnabled: Boolean(settings.platform_ai_enabled), source: settings.provider_source || 'platform', monthlyTokenLimit: Number(monthlyTokenLimit), monthlyTokenLimitOverride: settings.monthly_token_limit_override === null || settings.monthly_token_limit_override === undefined ? null : Number(settings.monthly_token_limit_override), tokensUsed: usageMap.get(org.id) || 0 };
    });
  },

  async updateOrganizationAccess(organizationId: string, input: { platformEnabled: boolean; monthlyTokenLimit: number | null }) {
    if (typeof input.platformEnabled !== 'boolean' || (input.monthlyTokenLimit !== null && (!Number.isInteger(input.monthlyTokenLimit) || input.monthlyTokenLimit < -1 || input.monthlyTokenLimit > 100_000_000_000))) {
      throw Object.assign(new Error('El estado o límite mensual no es válido.'), { status: 400 });
    }
    const { data, error } = await supabase.from('organization_ai_settings').upsert({
      organization_id: organizationId, platform_ai_enabled: input.platformEnabled, monthly_token_limit_override: input.monthlyTokenLimit, updated_at: new Date().toISOString(),
    }, { onConflict: 'organization_id' }).select('organization_id, platform_ai_enabled, monthly_token_limit_override').single();
    if (error) throw error;
    return data;
  },
};
