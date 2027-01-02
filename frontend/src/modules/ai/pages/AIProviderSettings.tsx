import { useState, useEffect } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Brain, BrainCircuit, Check, X, Eye, EyeOff, Trash2, RefreshCw, AlertTriangle, Settings2, Server, Bot, Pencil } from 'lucide-react';
import { Loader } from '../../../components/ui/Loader';
import { SiAnthropic, SiOpenai, SiMeta } from 'react-icons/si';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageContainer } from '../../../components/layout/PageContainer';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { cn } from '../../../utils/cn';
import { Dropdown } from '../../../components/ui/Dropdown';
import { getAIProviders, saveAIProvider, deleteAIProvider, testAIProvider, getAssistantPrompt, setAssistantPrompt } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { Can } from '../../../components/auth/Can';
import { LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { TableCard } from '../../../components/ui/TableCard';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { getPlatformOrganizationAiAccess, updatePlatformOrganizationAiAccess, type OrganizationAiAccessRow } from '../../../services/domains/aiAccess';

type LLMProvider = 'openai' | 'anthropic' | 'llama' | 'local';

interface ProviderState {
  provider: LLMProvider;
  apiKey: string;
  defaultModel: string;
  baseUrl: string;
  organizationId: string;
  configured: boolean;
  testing: boolean;
  testResult: 'idle' | 'success' | 'error';
  testMessage: string;
}

const LLAMA_PLATFORMS: Record<string, { baseUrl: string; models: string[] }> = {
  groq: { baseUrl: 'https://api.groq.com/openai/v1', models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'] },
  together: { baseUrl: 'https://api.together.xyz/v1', models: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'meta-llama/Llama-3.1-8B-Instruct-Turbo'] },
  ollama: { baseUrl: 'http://localhost:11434/v1', models: ['llama3.3', 'llama3.1', 'codellama'] },
  perplexity: { baseUrl: 'https://api.perplexity.ai', models: ['llama-3.1-sonar-huge-128k', 'llama-3.1-sonar-large-128k'] },
  replicate: { baseUrl: 'https://api.replicate.com/v1', models: ['meta/meta-llama-3.3-70b-instruct'] },
  custom: { baseUrl: '', models: ['llama-3.3-70b', 'llama-3.1-8b', 'llama-3.1-70b', 'llama-3.1-405b', 'codellama-34b'] },
};

const LOCAL_SERVERS: Record<string, { baseUrl: string; models: string[] }> = {
  ollama: { baseUrl: 'http://localhost:11434/v1', models: ['llama3.3', 'llama3.1', 'qwen2.5', 'mistral', 'codellama', 'phi3'] },
  lmstudio: { baseUrl: 'http://localhost:1234/v1', models: ['local-model'] },
  llamacpp: { baseUrl: 'http://localhost:8080/v1', models: ['local-model'] },
  vllm: { baseUrl: 'http://localhost:8000/v1', models: ['local-model'] },
  custom: { baseUrl: '', models: ['local-model'] },
};

const ALL_LLAMA_MODELS = [
  ...LLAMA_PLATFORMS.groq.models,
  ...LLAMA_PLATFORMS.together.models,
  ...LLAMA_PLATFORMS.ollama.models,
  ...LLAMA_PLATFORMS.perplexity.models,
  ...LLAMA_PLATFORMS.replicate.models,
  ...LLAMA_PLATFORMS.custom.models,
];

const providerMeta: Record<LLMProvider, {
  name: string; icon: any; gradient: string; shadow: string; models: string[];
}> = {
  openai: {
    name: 'OpenAI',
    icon: SiOpenai,
    gradient: 'from-emerald-500 to-teal-600',
    shadow: 'shadow-emerald-500/20',
    models: ['gpt-4o', 'gpt-4-turbo', 'gpt-4', 'gpt-3.5-turbo'],
  },
  anthropic: {
    name: 'Anthropic',
    icon: SiAnthropic,
    gradient: 'from-orange-500 to-amber-600',
    shadow: 'shadow-orange-500/20',
    models: ['claude-3-opus', 'claude-3-sonnet', 'claude-3-haiku'],
  },
  llama: {
    name: 'Llama (Meta)',
    icon: SiMeta,
    gradient: 'from-purple-500 to-violet-600',
    shadow: 'shadow-purple-500/20',
    models: ALL_LLAMA_MODELS,
  },
  local: {
    name: 'IA Local',
    icon: Server,
    gradient: 'from-sky-500 to-indigo-600',
    shadow: 'shadow-sky-500/20',
    models: LOCAL_SERVERS.ollama.models,
  },
};

// Limpieza única: versiones anteriores guardaban las API keys en localStorage.
// Las credenciales viven en el backend global; purgamos cualquier copia local histórica.
try { localStorage.removeItem('sparkbot_ai_providers'); } catch {}

const defaultModelFor = (p: LLMProvider) =>
  p === 'openai' ? 'gpt-4o' : p === 'anthropic' ? 'claude-3-sonnet' : p === 'local' ? 'llama3.3' : 'llama-3.3-70b';

const defaultBaseUrlFor = (p: LLMProvider) =>
  p === 'openai' ? 'https://api.openai.com/v1' : p === 'anthropic' ? 'https://api.anthropic.com/v1' : p === 'local' ? 'http://localhost:11434/v1' : 'https://api.groq.com/openai/v1';
const formatTokens = (tokens: number) => new Intl.NumberFormat('es-PE').format(tokens);

const initialProvider = (provider: LLMProvider): ProviderState => ({
  provider,
  apiKey: '',
  defaultModel: defaultModelFor(provider),
  baseUrl: defaultBaseUrlFor(provider),
  organizationId: '',
  configured: false,
  testing: false,
  testResult: 'idle',
  testMessage: '',
});

export const AIProviderSettings = () => {
  const [providers, setProviders] = useState<Record<string, ProviderState>>(() => ({
    openai: initialProvider('openai'),
    anthropic: initialProvider('anthropic'),
    llama: initialProvider('llama'),
    local: initialProvider('local'),
  }));
  const [editing, setEditing] = useState<LLMProvider | null>(null);
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState<LLMProvider | null>(null);
  const [globalError, setGlobalError] = useState('');
  const [assistantPrompt, setAssistantPromptText] = useState('');
  const [assistantPromptSaved, setAssistantPromptSaved] = useState('');
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [promptMessage, setPromptMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editingOrganization, setEditingOrganization] = useState<OrganizationAiAccessRow | null>(null);
  const [organizationSearch, setOrganizationSearch] = useState('');
  const [organizationAiEnabled, setOrganizationAiEnabled] = useState(false);
  const [organizationTokenLimit, setOrganizationTokenLimit] = useState('');
  const { can } = usePermissions();
  const canConfigure = can('ai.configure');
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();
  const orgAccessQueryKey = ['platform', 'ai', 'organization-access'] as const;
  const organizationAccessQuery = useQuery({ queryKey: orgAccessQueryKey, queryFn: getPlatformOrganizationAiAccess, staleTime: 30_000 });
  const [organizationAccessPage, setOrganizationAccessPage] = useState(1);
  const organizationAccessRows = (organizationAccessQuery.data || []).filter(org => org.name.toLowerCase().includes(organizationSearch.trim().toLowerCase()));
  const saveOrganizationAiAccess = useMutation({
    mutationFn: () => updatePlatformOrganizationAiAccess(editingOrganization!.id, { platformEnabled: organizationAiEnabled, monthlyTokenLimit: organizationTokenLimit.trim() === '' ? null : Number(organizationTokenLimit) }),
    onSuccess: async () => { setEditingOrganization(null); await queryClient.invalidateQueries({ queryKey: orgAccessQueryKey }); },
    onError: (error: any) => setGlobalError(error?.response?.data?.error || 'No se pudo guardar el acceso a IA de esta organización.'),
  });

  const providersQuery = useQuery({
    queryKey: queryKeys.ai.providers(),
    queryFn: () => getAIProviders(),
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    const list = Array.isArray(providersQuery.data) ? providersQuery.data : null;
    if (!list) return;
    setProviders(prev => {
      const next = { ...prev };
      for (const p of list) {
        const key = p.provider as LLMProvider;
        if (!(key in next) || editing === key) continue;
        next[key] = {
          ...next[key],
          apiKey: p.apiKey || '',
          defaultModel: p.model || next[key].defaultModel,
          baseUrl: p.baseUrl || next[key].baseUrl,
          configured: !!p.configured,
        };
      }
      return next;
    });
    if (providersQuery.isError) setGlobalError('No se pudieron cargar los proveedores de IA configurados.');
  }, [providersQuery.data, providersQuery.isError, editing]);

  const refreshProviders = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.ai.providers() });

  const promptQuery = useQuery({
    queryKey: queryKeys.aiAssistant.prompt(organizationId),
    queryFn: getAssistantPrompt,
    enabled: !!organizationId && can('ai.use'),
    staleTime: 60 * 1000,
    retry: 1,
  });

  useEffect(() => {
    if (promptQuery.data && promptQuery.data.prompt !== assistantPromptSaved) {
      setAssistantPromptText(promptQuery.data.prompt || '');
      setAssistantPromptSaved(promptQuery.data.prompt || '');
    }
  }, [promptQuery.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSavePrompt = async () => {
    setSavingPrompt(true);
    setPromptMessage(null);
    try {
      const res = await setAssistantPrompt(assistantPrompt.trim());
      setAssistantPromptSaved(res.prompt || '');
      setPromptMessage({ type: 'success', text: 'Instrucciones guardadas. La IA las aplicará en las próximas respuestas.' });
      queryClient.invalidateQueries({ queryKey: queryKeys.aiAssistant.prompt(organizationId) });
    } catch (err: any) {
      setPromptMessage({ type: 'error', text: err?.response?.data?.error || 'No se pudo guardar. Requiere la migración 020 aplicada.' });
    }
    setSavingPrompt(false);
  };

  const updateProvider = (provider: LLMProvider, patch: Partial<ProviderState>) => {
    setProviders(prev => ({
      ...prev,
      [provider]: { ...prev[provider], ...patch },
    }));
  };

  const handleSave = async (provider: LLMProvider) => {
    setSaving(provider);
    setGlobalError('');
    const p = providers[provider];
    if (!p.baseUrl.trim()) {
      setGlobalError(`La Base URL de ${providerMeta[provider].name} es requerida.`);
      setSaving(null);
      return;
    }
    // El backend exige apiKey en cada upsert; para 'local' se envía un marcador
    // ya que los servidores locales (Ollama, LM Studio) no usan credenciales.
    const apiKey = provider === 'local' ? (p.apiKey.trim() || 'local') : p.apiKey.trim();
    if (!apiKey) {
      setGlobalError(`La API Key de ${providerMeta[provider].name} es requerida.`);
      setSaving(null);
      return;
    }
    // El backend devuelve la key enmascarada; si el valor cargado es la máscara
    // y el usuario no escribió una nueva, no podemos re-enviarla como real.
    const looksMasked = p.apiKey.includes('...') && p.apiKey.length < 20;
    if (provider !== 'local' && looksMasked) {
      setGlobalError(`Ingresa la API Key completa de ${providerMeta[provider].name} para actualizar la configuración.`);
      setSaving(null);
      return;
    }
    try {
      const res = await saveAIProvider({
        provider,
        apiKey,
        model: p.defaultModel,
        baseUrl: p.baseUrl.trim() || undefined,
      });
      updateProvider(provider, { configured: true, apiKey: res?.apiKey || '', testResult: 'idle', testMessage: '' });
      refreshProviders();
      setEditing(null);
    } catch (err) {
      setGlobalError(`Error al guardar configuración de ${providerMeta[provider].name}.`);
    }
    setSaving(null);
  };

  const handleRemove = async (provider: LLMProvider) => {
    setSaving(provider);
    setGlobalError('');
    try {
      await deleteAIProvider(provider);
      updateProvider(provider, initialProvider(provider));
      refreshProviders();
      setEditing(null);
    } catch (err) {
      setGlobalError(`Error al eliminar configuración de ${providerMeta[provider].name}.`);
    }
    setSaving(null);
  };

  const handleTest = async (provider: LLMProvider) => {
    updateProvider(provider, { testing: true, testResult: 'idle', testMessage: '' });
    try {
      const res = await testAIProvider(provider);
      updateProvider(provider, {
        testing: false,
        testResult: res?.success === false ? 'error' : 'success',
        testMessage: res?.message || (res?.success === false ? 'La prueba de conexión falló.' : 'Conexión exitosa. Modelo responde correctamente.'),
      });
    } catch (err: any) {
      updateProvider(provider, {
        testing: false,
        testResult: 'error',
        testMessage: err?.response?.data?.error || 'Error de conexión. Verifica la API Key e intenta de nuevo.',
      });
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Proveedores de" highlight="Inteligencia Artificial"
        description="Configuración global de proveedores de IA. Estas credenciales las administra superadministración y se usan en todas las organizaciones."
        icon={Brain}
        action={
          <div className="flex items-center gap-3">
            <CountBadge count={Object.keys(providers).length} label="Proveedores" />
            <HeaderButton
              variant="ghost"
              onClick={() => document.getElementById('provider-cards')?.scrollIntoView({ behavior: 'smooth' })}
              icon={<Settings2 className="w-4 h-4" />}
            >
              Configurar
            </HeaderButton>
          </div>
        }
      />

      <PageBody scrollable={true}>
        <div className="space-y-5">

          {globalError && (
            <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <p className="text-sm text-red-400 flex-1">{globalError}</p>
              <button onClick={() => setGlobalError('')} className="text-red-400/60 hover:text-red-400">✕</button>
            </div>
          )}

          {/* Info banner */}
          <div className="p-4 bg-white dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-xl flex items-start gap-3">
            <Settings2 className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white mb-1">Configuración global de proveedores de IA</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Configura los proveedores habilitados para el sistema. Las empresas usan este servicio sin acceder a las claves ni tener que configurar sus propios proveedores.
              </p>
            </div>
          </div>

          {/* Provider cards */}
          <div id="provider-cards" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {(Object.entries(providerMeta) as [LLMProvider, typeof providerMeta['openai']][]).map(([key, meta]) => {
              const prov = providers[key];
              const isEditing = editing === key;
              const Icon = meta.icon;
              const isLocal = key === 'local';
              const platforms = isLocal ? LOCAL_SERVERS : key === 'llama' ? LLAMA_PLATFORMS : null;
              const currentPlatform = platforms
                ? Object.keys(platforms).find(pk => platforms[pk].baseUrl === prov.baseUrl) || Object.keys(platforms)[0]
                : '';

              return (
                <div key={key} className="group flex h-full flex-col bg-white dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 shadow-sm overflow-hidden transition-all duration-300 hover:border-accent-500/40 hover:shadow-lg hover:shadow-accent-500/5">
                  <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/70 p-4 dark:border-slate-700/60 dark:bg-slate-900/30">
                    <div className={`w-11 h-11 shrink-0 rounded-xl bg-gradient-to-br ${meta.gradient} flex items-center justify-center shadow-sm`}>
                      <Icon className="w-6 h-6 text-white" />
                    </div>
                    <div className="flex-1">
                      <h3 className={LIST_PRIMARY}>{meta.name}</h3>
                      <div className="flex items-center gap-2 mt-1">
                        {prov.configured ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold rounded-md">
                            <Check className="w-3 h-3" /> Configurado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-200/70 text-slate-600 dark:bg-slate-700 dark:text-slate-300 text-[10px] font-semibold rounded-md">
                            No configurado
                          </span>
                        )}
                      </div>
                    </div>
                    {prov.configured && !isEditing && canConfigure && (
                      <button onClick={() => setEditing(key)}
                        aria-label={`Configurar ${meta.name}`}
                        className="p-2 text-slate-500 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700 rounded-lg transition-colors">
                        <Settings2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex-1 p-4 space-y-4">
                    {/* Configured view */}
                    {prov.configured && !isEditing && (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3 bg-slate-50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-700/30">
                            <p className={`${LIST_HEADER} mb-1`}>Modelo</p>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{prov.defaultModel}</p>
                          </div>
                          <div className="p-3 bg-slate-50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-700/30">
                            <p className={`${LIST_HEADER} mb-1`}>{isLocal ? 'Servidor' : 'API Key'}</p>
                            <p className="text-sm font-bold text-slate-900 dark:text-white font-mono truncate">
                              {isLocal ? (prov.baseUrl || 'localhost') : (prov.apiKey || '••••••••••••••••••••')}
                            </p>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <button onClick={() => handleTest(key)} disabled={prov.testing}
                            className="flex-1 h-9 flex items-center justify-center gap-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-xl font-black text-[9px] uppercase tracking-widest hover:bg-slate-200 dark:hover:bg-slate-700 transition-all disabled:opacity-50">
                            {prov.testing ? <Loader size="xs" /> : <RefreshCw className="w-3 h-3" />}
                            Probar Conexión
                          </button>
                          <Can permission="ai.configure">
                            <button onClick={() => handleRemove(key)} disabled={saving === key}
                              className="h-9 px-4 flex items-center justify-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-400 rounded-xl font-black text-[9px] uppercase tracking-widest transition-all disabled:opacity-50">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </Can>
                        </div>

                        {prov.testResult !== 'idle' && (
                          <div className={cn(
                            'p-3 rounded-xl flex items-start gap-2 text-xs font-medium',
                            prov.testResult === 'success' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/10 text-red-500',
                          )}>
                            {prov.testResult === 'success' ? <Check className="w-4 h-4 shrink-0 mt-0.5" /> : <X className="w-4 h-4 shrink-0 mt-0.5" />}
                            {prov.testMessage}
                          </div>
                        )}
                      </>
                    )}

                    {/* Edit / Not configured form (requiere ai.configure) */}
                    {canConfigure && (!prov.configured || isEditing) && (
                      <>
                        <div>
                          <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                            API Key {isLocal ? <span className="text-slate-400 normal-case tracking-normal">(opcional)</span> : <span className="text-red-400">*</span>}
                          </label>
                          <div className="relative">
                            <input
                              type={showKey[key] ? 'text' : 'password'}
                              value={prov.apiKey}
                              onChange={e => updateProvider(key, { apiKey: e.target.value })}
                              placeholder={key === 'openai' ? 'sk-...' : key === 'anthropic' ? 'sk-ant-...' : isLocal ? 'No requerida en servidores locales' : 'Clave del proveedor'}
                              className="w-full h-10 pl-3.5 pr-10 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400 font-mono"
                            />
                            <button onClick={() => setShowKey(prev => ({ ...prev, [key]: !prev[key] }))}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors">
                              {showKey[key] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        {platforms && (
                          <div>
                            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                              {isLocal ? 'Servidor Local' : 'Plataforma'}
                            </label>
                            <Dropdown
                              value={currentPlatform}
                              onChange={v => {
                                const plat = platforms[v];
                                if (plat) updateProvider(key, { baseUrl: plat.baseUrl, defaultModel: plat.models[0] });
                              }}
                              options={isLocal ? [
                                { value: 'ollama', label: 'Ollama (localhost:11434)' },
                                { value: 'lmstudio', label: 'LM Studio (localhost:1234)' },
                                { value: 'llamacpp', label: 'llama.cpp (localhost:8080)' },
                                { value: 'vllm', label: 'vLLM (localhost:8000)' },
                                { value: 'custom', label: 'Otro servidor (URL propia)' },
                              ] : [
                                { value: 'groq', label: 'Groq (rápido, free tier)' },
                                { value: 'together', label: 'Together AI' },
                                { value: 'ollama', label: 'Ollama (local)' },
                                { value: 'perplexity', label: 'Perplexity' },
                                { value: 'replicate', label: 'Replicate' },
                                { value: 'custom', label: 'Custom (URL propia)' },
                              ]}
                            />
                            {isLocal && (
                              <p className="text-[10px] text-slate-400 mt-1.5">
                                Expón tu servidor con un endpoint compatible con OpenAI. No requiere API Key.
                              </p>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                              Modelo por Defecto
                            </label>
                            <Dropdown
                              value={prov.defaultModel}
                              onChange={v => updateProvider(key, { defaultModel: v })}
                              options={(isLocal && platforms && platforms[currentPlatform] ? platforms[currentPlatform].models : meta.models).map(m => ({ value: m, label: m }))}
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                              Base URL
                            </label>
                            <input type="text" value={prov.baseUrl} onChange={e => updateProvider(key, { baseUrl: e.target.value })}
                              className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400" />
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <button onClick={() => handleSave(key)} disabled={saving === key}
                            className="flex-1 h-10 flex items-center justify-center gap-2 bg-gradient-to-r from-accent-500 to-accent-600 hover:from-accent-600 hover:to-accent-700 text-black rounded-xl font-black text-[10px] uppercase tracking-widest transition-all disabled:opacity-50 shadow-md">
                            {saving === key ? <><Loader size="xs" /> Guardando...</> : 'Guardar Configuración'}
                          </button>
                          {isEditing && (
                            <button onClick={() => setEditing(null)}
                              className="px-5 h-10 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-200 dark:hover:bg-slate-700 transition-all">
                              Cancelar
                            </button>
                          )}
                        </div>
                      </>
                    )}

                    {!canConfigure && !prov.configured && (
                      <p className="text-[11px] text-slate-400">
                        Este proveedor no está configurado. Solicita a un administrador que lo configure.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <TableCard>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className={LIST_PRIMARY}>Acceso y cuota por organización</h3>
                <p className={`${LIST_SECONDARY} mt-1`}>Habilita la IA de SparkTree y establece el máximo mensual de tokens. Vacío usa la cuota del plan; −1 no establece límite.</p>
              </div>
              <div className="relative w-full sm:w-64">
                <SearchBar value={organizationSearch} onChange={(event) => { setOrganizationSearch(event.target.value); setOrganizationAccessPage(1); }} placeholder="Buscar organización..." />
              </div>
            </div>
            {organizationAccessQuery.isLoading ? <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" /> : organizationAccessQuery.isError ? <p className="text-sm text-amber-700 dark:text-amber-300">No se pudo cargar la lista de organizaciones.</p> : organizationAccessRows.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 p-5 text-sm text-slate-500 dark:border-slate-700">No hay organizaciones que coincidan.</p> : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full min-w-[700px] text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60"><tr><th className={`px-4 py-3 ${LIST_HEADER}`}>Organización</th><th className={`px-4 py-3 ${LIST_HEADER}`}>Plan</th><th className={`px-4 py-3 ${LIST_HEADER}`}>Uso este mes</th><th className={`px-4 py-3 ${LIST_HEADER}`}>IA SparkTree</th><th className="px-4 py-3" /></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  {organizationAccessRows.slice((organizationAccessPage - 1) * 10, organizationAccessPage * 10).map(org => <tr key={org.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className={`px-4 py-3 ${LIST_PRIMARY}`}>{org.name}</td><td className="px-4 py-3 text-sm capitalize text-slate-600 dark:text-slate-300">{org.plan}</td><td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{formatTokens(org.tokensUsed)} / {org.monthlyTokenLimit === -1 ? '∞' : formatTokens(org.monthlyTokenLimit)}</td><td className="px-4 py-3"><StatusBadge status={org.platformEnabled ? 'active' : 'inactive'} /></td><td className="px-4 py-3 text-right"><button type="button" className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700" onClick={() => { setEditingOrganization(org); setOrganizationAiEnabled(org.platformEnabled); setOrganizationTokenLimit(org.monthlyTokenLimitOverride === null ? '' : String(org.monthlyTokenLimitOverride)); setGlobalError(''); }}><Pencil className="h-3.5 w-3.5" /> Editar</button></td>
                  </tr>)}
                </tbody>
              </table>
              {organizationAccessRows.length > 10 && <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-700"><span>{organizationAccessRows.length} organizaciones</span><div className="flex gap-2"><button type="button" disabled={organizationAccessPage <= 1} onClick={() => setOrganizationAccessPage(page => page - 1)} className="rounded-md border px-2 py-1 disabled:opacity-40">Anterior</button><span className="py-1">{organizationAccessPage} / {Math.ceil(organizationAccessRows.length / 10)}</span><button type="button" disabled={organizationAccessPage >= Math.ceil(organizationAccessRows.length / 10)} onClick={() => setOrganizationAccessPage(page => page + 1)} className="rounded-md border px-2 py-1 disabled:opacity-40">Siguiente</button></div></div>}
            </div>}
          </TableCard>

          <Modal open={Boolean(editingOrganization)} onClose={() => !saveOrganizationAiAccess.isLoading && setEditingOrganization(null)} title={`IA de ${editingOrganization?.name || 'organización'}`} subtitle="Controla el acceso a la cuota compartida de SparkTree." size="md" loading={saveOrganizationAiAccess.isLoading} footer={<><button type="button" onClick={() => setEditingOrganization(null)} disabled={saveOrganizationAiAccess.isLoading} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300">Cancelar</button><HeaderButton disabled={saveOrganizationAiAccess.isLoading || (organizationTokenLimit.trim() !== '' && (!Number.isInteger(Number(organizationTokenLimit)) || Number(organizationTokenLimit) < -1))} onClick={() => saveOrganizationAiAccess.mutate()}>{saveOrganizationAiAccess.isLoading ? 'Guardando…' : 'Guardar acceso'}</HeaderButton></>}>
            <div className="space-y-4"><label className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700"><input className="mt-1 accent-violet-600" type="checkbox" checked={organizationAiEnabled} onChange={event => setOrganizationAiEnabled(event.target.checked)} /><span><span className="block text-sm font-semibold text-slate-900 dark:text-white">Habilitar IA de SparkTree</span><span className="mt-1 block text-xs text-slate-500">La empresa podrá seleccionar la IA compartida. El consumo se registra contra su cuota.</span></span></label><div><label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Límite mensual de tokens</label><input type="number" min={-1} step={1} value={organizationTokenLimit} onChange={event => setOrganizationTokenLimit(event.target.value)} placeholder="Usar límite del plan" className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" /><p className="mt-1.5 text-xs text-slate-500">Deja vacío para usar el límite incluido en su plan. Usa −1 para ilimitado.</p></div></div>
          </Modal>

          {/* Asistente IA en conversaciones (H7) */}
          <div className="rounded-2xl border border-violet-200/70 dark:border-violet-500/20 bg-violet-50/40 dark:bg-violet-500/5 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <BrainCircuit className="w-4 h-4 text-violet-500" />
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Asistente IA en conversaciones</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Instrucciones que la IA aplicará al sugerir respuestas, resumir y auto-responder en el Inbox.
              Se combinan con el nombre de tu organización y el tono de tu chatbot de flujos.
            </p>
            {promptQuery.data && !promptQuery.data.available && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                Las instrucciones personalizadas requieren la migración 020 aplicada en la base de datos.
              </p>
            )}
            <textarea
              value={assistantPrompt}
              onChange={(e) => setAssistantPromptText(e.target.value.slice(0, 2000))}
              rows={4}
              maxLength={2000}
              disabled={!canConfigure}
              placeholder="Ej: Responde siempre en español neutro, ofrece descuentos solo hasta 10%, menciona que entregamos en 24h…"
              className="w-full px-3.5 py-3 bg-white dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500/40 resize-y disabled:opacity-60"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] text-slate-400">{assistantPrompt.length}/2000</span>
              {canConfigure && (
                <button
                  onClick={handleSavePrompt}
                  disabled={savingPrompt || assistantPrompt.trim() === assistantPromptSaved}
                  className="h-9 px-4 flex items-center gap-2 bg-gradient-to-r from-violet-500 to-violet-600 hover:opacity-90 text-white rounded-xl font-black text-[10px] uppercase tracking-widest transition-all disabled:opacity-50 shadow-md"
                >
                  {savingPrompt ? <><Loader size="xs" /> Guardando...</> : 'Guardar instrucciones'}
                </button>
              )}
            </div>
            {promptMessage && (
              <p className={`text-xs font-semibold ${promptMessage.type === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                {promptMessage.text}
              </p>
            )}
          </div>

          <p className="text-[10px] text-slate-400 text-center">
            Las credenciales se guardan en la plataforma y se comparten con las organizaciones mediante el backend; nunca se muestran a sus usuarios.
          </p>
        </div>
      </PageBody>
    </PageContainer>
  );
};
