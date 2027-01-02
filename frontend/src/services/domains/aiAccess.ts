import api from '../http';

export type AiProviderId = 'openai' | 'anthropic' | 'llama' | 'local';
export interface OrganizationAiOverview {
  source: 'platform' | 'custom'; platformEnabled: boolean; customProviderEnabled: boolean; platformAvailable: boolean;
  platformProviders: Array<{ provider: AiProviderId; model: string }>;
  customProviders: Array<{ provider: AiProviderId; model: string; baseUrl?: string | null; configured: boolean }>;
  usage: { tokensUsed: number; monthlyTokenLimit: number; unlimited: boolean; periodStart: string };
}
export interface OrganizationAiAccessRow {
  id: string; name: string; plan: string; platformEnabled: boolean; source: 'platform' | 'custom'; monthlyTokenLimit: number; monthlyTokenLimitOverride: number | null; tokensUsed: number;
}

export const getOrganizationAiOverview = async () => (await api.get('/ai/my/config')).data as OrganizationAiOverview;
export const setOrganizationAiSource = async (source: 'platform' | 'custom') => (await api.put('/ai/my/source', { source })).data;
export const saveOrganizationAiProvider = async (data: { provider: AiProviderId; apiKey: string; model: string; baseUrl?: string }) => (await api.put('/ai/my/providers', data)).data;
export const deleteOrganizationAiProvider = async (provider: AiProviderId) => (await api.delete(`/ai/my/providers/${provider}`)).data;
export const getPlatformOrganizationAiAccess = async () => (await api.get('/ai/organizations')).data as OrganizationAiAccessRow[];
export const updatePlatformOrganizationAiAccess = async (id: string, data: { platformEnabled: boolean; monthlyTokenLimit: number | null }) => (await api.put(`/ai/organizations/${id}/access`, data)).data;
