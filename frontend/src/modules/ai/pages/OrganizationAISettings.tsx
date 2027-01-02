import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BrainCircuit, Check, KeyRound, Plus, ShieldCheck, Trash2, Zap } from 'lucide-react';
import { SiAnthropic, SiMeta, SiOllama, SiOpenai } from 'react-icons/si';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { TableCard } from '../../../components/ui/TableCard';
import { Modal } from '../../../components/ui/Modal';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Dropdown } from '../../../components/ui/Dropdown';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { useNotifications } from '../../../contexts/NotificationContext';
import { tenantKey } from '../../../services/queryKeys';
import { deleteOrganizationAiProvider, getOrganizationAiOverview, saveOrganizationAiProvider, setOrganizationAiSource, type AiProviderId, type OrganizationAiOverview } from '../../../services/domains/aiAccess';

const PROVIDERS: Array<{ id: AiProviderId; label: string; Icon: any; defaultModel: string; placeholder: string }> = [
  { id: 'openai', label: 'OpenAI', Icon: SiOpenai, defaultModel: 'gpt-4o-mini', placeholder: 'sk-...' },
  { id: 'anthropic', label: 'Anthropic', Icon: SiAnthropic, defaultModel: 'claude-3-5-haiku-latest', placeholder: 'sk-ant-...' },
  { id: 'llama', label: 'Llama / compatible', Icon: SiMeta, defaultModel: 'llama-3.3-70b-versatile', placeholder: 'Clave del proveedor' },
  { id: 'local', label: 'Servidor propio', Icon: SiOllama, defaultModel: 'llama3.3', placeholder: 'Opcional' },
];
const inputClass = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const formatTokens = (tokens: number) => new Intl.NumberFormat('es-PE').format(tokens);

export const OrganizationAISettings = () => {
  const { organizationId } = useAuth(); const { can } = usePermissions(); const { addNotification } = useNotifications(); const queryClient = useQueryClient();
  const key = tenantKey(organizationId, 'ai', 'organization-config');
  const overviewQuery = useQuery({ queryKey: key, queryFn: getOrganizationAiOverview, enabled: !!organizationId });
  const [showProvider, setShowProvider] = useState(false); const [providerToDelete, setProviderToDelete] = useState<AiProviderId | null>(null);
  const [provider, setProvider] = useState<AiProviderId>('openai'); const [apiKey, setApiKey] = useState(''); const [model, setModel] = useState('gpt-4o-mini'); const [baseUrl, setBaseUrl] = useState('');
  const canManage = can('settings.manage'); const overview = overviewQuery.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const sourceMutation = useMutation({ mutationFn: setOrganizationAiSource, onSuccess: async () => { await refresh(); addNotification({ type: 'success', title: 'Proveedor actualizado', message: 'La organización usará la opción seleccionada.' }); }, onError: (error: any) => addNotification({ type: 'error', title: 'No se pudo cambiar', message: error?.response?.data?.error || 'Revisa el acceso disponible.' }) });
  const providerMutation = useMutation({ mutationFn: () => saveOrganizationAiProvider({ provider, apiKey, model, baseUrl: baseUrl.trim() || undefined }), onSuccess: async () => { setShowProvider(false); setApiKey(''); await refresh(); addNotification({ type: 'success', title: 'Proveedor propio guardado', message: 'La clave se almacenó en el servidor y no se devuelve a la interfaz.' }); }, onError: (error: any) => addNotification({ type: 'error', title: 'No se pudo guardar', message: error?.response?.data?.error || 'Revisa la clave, el modelo y la URL.' }) });
  const deleteMutation = useMutation({ mutationFn: () => deleteOrganizationAiProvider(providerToDelete!), onSuccess: async () => { setProviderToDelete(null); await refresh(); addNotification({ type: 'success', title: 'Proveedor eliminado', message: 'Se eliminó la configuración propia de esta organización.' }); }, onError: () => addNotification({ type: 'error', title: 'No se pudo eliminar', message: 'Intenta de nuevo.' }) });
  const usage = overview?.usage;
  const usagePercent = usage?.unlimited ? 0 : usage && usage.monthlyTokenLimit > 0 ? Math.min(100, Math.round(usage.tokensUsed / usage.monthlyTokenLimit * 100)) : 0;

  return <PageContainer><PageHeader title="IA de SparkTree" description="Usa la IA incluida para conversaciones y automatizaciones, o configura un proveedor que pagas directamente." icon={BrainCircuit} /><PageBody>
    {overviewQuery.isLoading ? <div className="space-y-3"><div className="h-32 animate-pulse rounded-xl bg-white dark:bg-slate-800" /><div className="h-48 animate-pulse rounded-xl bg-white dark:bg-slate-800" /></div> : overviewQuery.isError ? <TableCard><p role="alert" className="text-sm text-amber-700 dark:text-amber-300">No se pudo cargar la configuración. Esta función requiere la migración 026.</p></TableCard> : overview && <div className="space-y-4">
      <TableCard>
        <div className="mb-4 flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-500/10 text-accent-600 dark:text-accent-400"><Zap className="h-5 w-5" /></span><div><h2 className={LIST_PRIMARY}>IA incluida en tu plan</h2><p className={`${LIST_SECONDARY} mt-1`}>SparkTree administra el proveedor y mantiene su API key oculta. Tu límite mensual se controla automáticamente.</p></div></div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Consumo de IA de SparkTree</p><p className={LIST_SECONDARY}>{usage?.unlimited ? `${formatTokens(usage.tokensUsed)} tokens usados · sin límite` : `${formatTokens(usage?.tokensUsed || 0)} de ${formatTokens(usage?.monthlyTokenLimit || 0)} tokens este mes`}</p></div><StatusBadge status={overview.platformAvailable ? 'active' : 'inactive'} /></div>
          {!usage?.unlimited && <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className={`h-full rounded-full transition-[width] ${usagePercent >= 95 ? 'bg-amber-500' : 'bg-accent-500'}`} style={{ width: `${usagePercent}%` }} /></div>}
          {usage?.monthlyTokenLimit === 0 && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Tu organización no tiene cuota de IA de SparkTree activa. Puedes usar un proveedor propio si está permitido.</p>}
        </div>
      </TableCard>

      <TableCard>
        <div className="mb-4"><h2 className={LIST_PRIMARY}>Proveedor que usará el sistema</h2><p className={`${LIST_SECONDARY} mt-1`}>Selecciona una sola fuente activa para las respuestas de IA de esta organización.</p></div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <button type="button" disabled={!canManage || !overview.platformAvailable || sourceMutation.isLoading} onClick={() => sourceMutation.mutate('platform')} className={`rounded-xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${overview.source === 'platform' ? 'border-accent-500/50 bg-accent-500/5' : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60'}`}>
            <span className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><Zap className="h-4 w-4 text-accent-600" /> IA de SparkTree</span>{overview.source === 'platform' && <Check className="h-4 w-4 text-emerald-500" />}</span><span className={`${LIST_SECONDARY} mt-2 block`}>{overview.platformAvailable ? 'La plataforma cubre las credenciales; el consumo descuenta de tu cuota mensual.' : 'No disponible: falta habilitación del plan o configuración de plataforma.'}</span>
          </button>
          <button type="button" disabled={!canManage || !overview.customProviderEnabled || overview.customProviders.length === 0 || sourceMutation.isLoading} onClick={() => sourceMutation.mutate('custom')} className={`rounded-xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${overview.source === 'custom' ? 'border-accent-500/50 bg-accent-500/5' : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60'}`}>
            <span className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><KeyRound className="h-4 w-4 text-slate-500" /> Mi proveedor</span>{overview.source === 'custom' && <Check className="h-4 w-4 text-emerald-500" />}</span><span className={`${LIST_SECONDARY} mt-2 block`}>La empresa introduce su clave. El proveedor cobra directamente y ese consumo no descuenta tokens de SparkTree.</span>
          </button>
        </div>
      </TableCard>

      <TableCard>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className={LIST_PRIMARY}>Proveedores propios</h2><p className={`${LIST_SECONDARY} mt-1`}>Solo administradores de esta organización pueden administrar estas claves.</p></div>{canManage && <HeaderButton onClick={() => { setProvider('openai'); setModel('gpt-4o-mini'); setApiKey(''); setBaseUrl(''); setShowProvider(true); }}><Plus className="h-4 w-4" /> Agregar proveedor</HeaderButton>}</div>
        {overview.customProviders.length === 0 ? <p className="rounded-lg border border-dashed border-slate-200 p-5 text-sm text-slate-500 dark:border-slate-700">Aún no hay proveedor propio. Puedes continuar con IA de SparkTree si tu plan tiene acceso.</p> : <div className="divide-y divide-slate-100 dark:divide-slate-700">{overview.customProviders.map(item => { const meta = PROVIDERS.find(option => option.id === item.provider)!; const Icon = meta.Icon; return <div key={item.provider} className="flex items-center gap-3 py-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"><Icon className="h-5 w-5" /></span><div className="min-w-0 flex-1"><p className={LIST_PRIMARY}>{meta.label}</p><p className={LIST_SECONDARY}>{item.model}{item.baseUrl ? ` · ${item.baseUrl}` : ''} · clave guardada y oculta</p></div><StatusBadge status="active" />{canManage && <button type="button" onClick={() => setProviderToDelete(item.provider)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10" aria-label={`Eliminar proveedor ${meta.label}`}><Trash2 className="h-4 w-4" /></button>}</div>; })}</div>}
        <div className="mt-4 flex items-start gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-700"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" /><p>Las claves se guardan únicamente en el servidor. La pantalla muestra si están configuradas, pero nunca permite volver a leerlas ni copiarlas.</p></div>
      </TableCard>
    </div>}
  </PageBody>
  <Modal open={showProvider} onClose={() => !providerMutation.isLoading && setShowProvider(false)} size="md" title="Agregar proveedor propio" subtitle="La clave se guarda en el servidor y queda oculta después de guardar." loading={providerMutation.isLoading} footer={<><button type="button" onClick={() => setShowProvider(false)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600">Cancelar</button><HeaderButton disabled={providerMutation.isLoading || (provider !== 'local' && !apiKey.trim()) || !model.trim()} onClick={() => providerMutation.mutate()}>{providerMutation.isLoading ? 'Guardando…' : 'Guardar proveedor'}</HeaderButton></>}>
    <div className="space-y-4"><div><label className="mb-1.5 block text-xs font-semibold">Proveedor</label><Dropdown value={provider} onChange={value => { const next = value as AiProviderId; setProvider(next); setModel(PROVIDERS.find(item => item.id === next)?.defaultModel || ''); }} options={PROVIDERS.map(item => ({ value: item.id, label: item.label, icon: item.Icon }))} /></div><div><label className="mb-1.5 block text-xs font-semibold">API key {provider === 'local' && <span className="font-normal text-slate-400">(opcional)</span>}</label><input className={inputClass} type="password" autoComplete="new-password" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder={PROVIDERS.find(item => item.id === provider)?.placeholder} /></div><div><label className="mb-1.5 block text-xs font-semibold">Modelo</label><input className={inputClass} value={model} onChange={event => setModel(event.target.value)} placeholder="Nombre del modelo" /></div><div><label className="mb-1.5 block text-xs font-semibold">URL base <span className="font-normal text-slate-400">(solo endpoints compatibles/custom)</span></label><input className={inputClass} type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder={provider === 'local' ? 'http://localhost:11434/v1' : 'https://api.example.com/v1'} /></div></div>
  </Modal><ConfirmDialog open={Boolean(providerToDelete)} onClose={() => setProviderToDelete(null)} onConfirm={() => deleteMutation.mutate()} title="Eliminar proveedor propio" message="La clave guardada y su configuración se eliminarán de esta organización." confirmText="Eliminar proveedor" variant="danger" isLoading={deleteMutation.isLoading} />
  </PageContainer>;
};
