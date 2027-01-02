import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, Check, Lightbulb, LoaderCircle, Sparkles, UserRound } from 'lucide-react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { TableCard } from '../../../components/ui/TableCard';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Dropdown } from '../../../components/ui/Dropdown';
import { getOrganizationBusinessProfile, recommendBusinessModules, saveOrganizationBusinessProfile } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';

const industries = [
  { value: 'automotive', label: 'Revisiones técnicas, taller o automotriz' },
  { value: 'dental', label: 'Odontología o salud ambulatoria' },
  { value: 'beauty', label: 'Belleza o cosmetología' },
  { value: 'education', label: 'Educación o colegio' },
  { value: 'import_export', label: 'Importación, exportación o comercio B2B' },
  { value: 'services', label: 'Servicios profesionales' },
  { value: 'other', label: 'Otro tipo de negocio' },
];

const CORE_MODULES = new Set(['/conversations', '/clients', '/crm', '/reports']);

export const BusinessProfileSetup = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();
  const { addNotification } = useNotifications();
  const profileQuery = useQuery({
    queryKey: queryKeys.organizations.businessProfile(organizationId),
    queryFn: getOrganizationBusinessProfile,
    enabled: !!organizationId,
  });
  const [businessType, setBusinessType] = useState<'individual' | 'company'>('company');
  const [industry, setIndustry] = useState('other');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState('other');
  const [enabledModules, setEnabledModules] = useState<string[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [recommendationSource, setRecommendationSource] = useState<'ia' | 'plantilla' | null>(null);
  const [initialized, setInitialized] = useState(false);
  const catalog = profileQuery.data?.catalog || [];

  useEffect(() => {
    if (initialized || profileQuery.isLoading || profileQuery.isError) return;
    const profile = profileQuery.data?.profile;
    if (profile) {
      setBusinessType(profile.business_type);
      setIndustry(profile.industry);
      setDescription(profile.description);
      setTemplateId(profile.template_id);
      setEnabledModules(profile.enabled_modules || []);
    }
    setInitialized(true);
  }, [initialized, profileQuery.data, profileQuery.isError, profileQuery.isLoading]);

  const recommendationMutation = useMutation({
    mutationFn: () => recommendBusinessModules({ businessType, industry, description: description.trim() }),
    onSuccess: (result) => {
      setTemplateId(result.templateId);
      setEnabledModules(result.enabledModules);
      setReasons(result.reasons);
      setRecommendationSource(result.source);
    },
    onError: () => addNotification({ type: 'error', title: 'No se pudo sugerir la plantilla', message: 'Revisa la conexión e inténtalo otra vez. Puedes elegir los módulos manualmente.' }),
  });

  const saveMutation = useMutation({
    mutationFn: () => saveOrganizationBusinessProfile({ businessType, industry, description: description.trim(), templateId, enabledModules }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.organizations.businessProfile(organizationId) });
      addNotification({ type: 'success', title: 'Perfil del negocio guardado', message: 'La configuración inicial ya está aplicada a tu organización.' });
      navigate('/');
    },
    onError: () => addNotification({ type: 'error', title: 'No se pudo guardar', message: 'Vuelve a intentarlo. Tu selección sigue disponible en esta página.' }),
  });

  const toggleModule = (id: string) => {
    if (CORE_MODULES.has(id)) return;
    setEnabledModules((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };
  const canRecommend = description.trim().length >= 10;
  const selectedLabels = useMemo(() => new Set(enabledModules), [enabledModules]);

  if (profileQuery.isError) return <PageContainer><PageBody><ErrorState message="No se pudo cargar el perfil del negocio." onRetry={() => { void profileQuery.refetch(); }} /></PageBody></PageContainer>;
  if (profileQuery.isLoading || !initialized) {
    return <PageContainer><PageBody><div className="flex min-h-56 items-center justify-center text-sm text-slate-500"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Cargando la configuración…</div></PageBody></PageContainer>;
  }

  return (
    <PageContainer>
      <PageHeader title="Adapta SparkTree a tu negocio" description="Cuéntanos cómo trabajas. Te sugerimos una base de módulos que puedes revisar y ajustar." icon={Building2} />
      <PageBody>
        <div className="mx-auto grid w-full max-w-5xl gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.82fr)]">
          <TableCard>
            <div className="mb-5"><p className="text-sm font-semibold text-slate-900 dark:text-white">1. Perfil del negocio</p><p className={`${LIST_SECONDARY} mt-1`}>Esto ayuda a preparar una configuración útil; puedes cambiarla después.</p></div>
            <div className="space-y-5">
              <fieldset>
                <legend className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">¿Quién usará el CRM?</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: 'individual', label: 'Persona natural', Icon: UserRound },
                    { value: 'company', label: 'Empresa', Icon: Building2 },
                  ] as const).map(({ value, label, Icon }) => (
                    <button key={value} type="button" aria-pressed={businessType === value} onClick={() => setBusinessType(value)} className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors ${businessType === value ? 'border-accent-500 bg-accent-500/5 text-accent-800 dark:text-accent-200' : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                      <Icon className="h-4 w-4" />{label}{businessType === value && <Check className="ml-auto h-4 w-4" />}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300" htmlFor="business-industry">¿A qué se dedica?</label>
                <Dropdown id="business-industry" ariaLabel="Rubro del negocio" value={industry} onChange={(value) => { setIndustry(value); setRecommendationSource(null); }} options={industries} />
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300" htmlFor="business-description">Describe brevemente cómo atiendes o trabajas</label>
                <textarea id="business-description" value={description} onChange={(event) => { setDescription(event.target.value.slice(0, 1200)); setRecommendationSource(null); }} rows={4} maxLength={1200} placeholder="Por ejemplo: hacemos revisiones técnicas, registramos la placa y avisamos al cliente cuando se acerca la fecha de su próxima revisión." className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition focus:border-accent-500 focus:ring-2 focus:ring-accent-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                <p className={`${LIST_SECONDARY} mt-1 text-right`}>{description.length}/1200</p>
              </div>

              <HeaderButton variant="secondary" icon={recommendationMutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} onClick={() => recommendationMutation.mutate()} disabled={!canRecommend || recommendationMutation.isPending} className="w-full justify-center">
                {recommendationMutation.isPending ? 'Revisando tu descripción…' : 'Sugerir módulos'}
              </HeaderButton>
              {!canRecommend && <p className={`${LIST_SECONDARY} -mt-3`}>Escribe al menos 10 caracteres para pedir una sugerencia.</p>}
            </div>
          </TableCard>

          <TableCard>
            <div className="mb-4 flex items-start gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><Lightbulb className="h-4 w-4" /></span><div><p className="text-sm font-semibold text-slate-900 dark:text-white">2. Revisa los módulos</p><p className={`${LIST_SECONDARY} mt-1`}>{recommendationSource === 'ia' ? 'Sugerencia de IA; tú decides qué activar.' : recommendationSource === 'plantilla' ? 'Sugerencia basada en la plantilla del rubro.' : 'Puedes sugerir una base con IA o elegirlos manualmente.'}</p></div></div>
            <div className="max-h-[430px] space-y-2 overflow-y-auto pr-1">
              {catalog.map((module) => {
                const selected = selectedLabels.has(module.id) || CORE_MODULES.has(module.id);
                return <label key={module.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${selected ? 'border-accent-500/50 bg-accent-500/5' : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'}`}>
                  <input type="checkbox" checked={selected} disabled={CORE_MODULES.has(module.id)} onChange={() => toggleModule(module.id)} className="mt-0.5 h-4 w-4 accent-[var(--accent-500)]" />
                  <span className="min-w-0"><span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{module.label}{CORE_MODULES.has(module.id) && <span className="ml-2 text-[11px] text-slate-400">Base</span>}</span>{reasons[module.id] && <span className="mt-0.5 block text-xs leading-5 text-slate-500 dark:text-slate-400">{reasons[module.id]}</span>}</span>
                </label>;
              })}
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <HeaderButton variant="ghost" onClick={() => navigate('/')} disabled={saveMutation.isPending}>Configurar después</HeaderButton>
              <HeaderButton variant="primary" icon={saveMutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Guardando…' : 'Guardar y continuar'}
              </HeaderButton>
            </div>
          </TableCard>
        </div>
      </PageBody>
    </PageContainer>
  );
};

export default BusinessProfileSetup;
