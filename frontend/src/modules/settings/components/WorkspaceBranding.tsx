import { useEffect, useState } from 'react';
import { Building2, Check, Copy, Globe, Palette, Save } from 'lucide-react';
import { useNotifications } from '../../../contexts/NotificationContext';
import { LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { getCurrentOrganization, updateOrganizationBranding } from '../../../services/api';

interface Organization {
  id: string;
  name: string;
  slug: string;
  status: string;
  logo_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  custom_domain: string | null;
}

const inputClass = 'w-full px-4 py-3 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder:text-slate-400';
const primaryButtonClass = 'flex items-center gap-2 px-6 py-3 rounded-2xl font-black text-[11px] uppercase tracking-widest transition-all bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 hover:shadow-xl hover:shadow-accent-500/20 active:scale-95 disabled:opacity-60 disabled:cursor-default';
const cardClass = 'bg-white dark:bg-dark-card/60 rounded-2xl p-5 md:p-6 shadow-sm border border-gray-100 dark:border-white/5';

export const WorkspaceBranding = ({ organizationId }: { organizationId: string | null }) => {
  const { addNotification } = useNotifications();
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [name, setName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#3750F0');
  const [secondaryColor, setSecondaryColor] = useState('#6D5BFF');
  const [customDomain, setCustomDomain] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!organizationId) {
      setLoading(false);
      setError('No se pudo identificar la organización.');
      return;
    }
    setLoading(true);
    setError(null);
    void getCurrentOrganization()
      .then((data) => {
        if (cancelled) return;
        setOrganization(data);
        setName(data.name || '');
        setLogoUrl(data.logo_url || '');
        setPrimaryColor(data.primary_color || '#3750F0');
        setSecondaryColor(data.secondary_color || '#6D5BFF');
        setCustomDomain(data.custom_domain || '');
      })
      .catch(() => {
        if (!cancelled) setError('No se pudo cargar la marca de la tienda.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [organizationId]);

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const data = await updateOrganizationBranding({
        name: name.trim(),
        logoUrl: logoUrl.trim(),
        primaryColor,
        secondaryColor,
        customDomain: customDomain.trim(),
      });
      setOrganization(data);
      setCustomDomain(data.custom_domain || '');
      addNotification({ type: 'success', title: 'Marca actualizada', message: 'La identidad de tu tienda se guardó correctamente.' });
    } catch (err: any) {
      const message = err.response?.data?.error || 'No se pudo guardar la marca de la tienda.';
      setError(message);
      addNotification({ type: 'error', title: 'Error', message });
    } finally {
      setSaving(false);
    }
  };

  const copyOrganizationId = async () => {
    if (!organizationId) return;
    try {
      await navigator.clipboard.writeText(organizationId);
      addNotification({ type: 'info', title: 'Copiado', message: 'El ID de la organización se copió al portapapeles.' });
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo copiar el ID.' });
    }
  };

  return (
    <div className="space-y-4">
      <section className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div>
            <h2 className="text-base md:text-lg font-bold text-slate-900 dark:text-white">Marca y dirección del espacio</h2>
            <p className={`${LIST_SECONDARY} mt-0.5`}>Identifica este espacio de trabajo dentro del CRM; no crea una página web pública para tu empresa.</p>
          </div>
          {organization?.status && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <Check className="h-3 w-3" /> {organization.status === 'active' ? 'Activa' : organization.status}
            </span>
          )}
        </div>

        {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-600 dark:bg-red-500/10">{error}</p>}

        <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300">
          El nombre y el logo identifican tu organización en el sistema. El subdominio es la dirección del espacio en el CRM; un dominio personalizado puede apuntar aquí después de configurar su DNS. La web comercial de tu empresa se administra aparte.
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-2">
            <span className={LIST_HEADER}>Nombre de la tienda</span>
            <input value={name} onChange={(event) => setName(event.target.value)} disabled={loading} placeholder="Nombre de tu tienda" className={inputClass} />
          </label>
          <label className="space-y-2">
            <span className={LIST_HEADER}>Subdominio</span>
            <input value={organization?.slug || ''} readOnly disabled className={`${inputClass} cursor-not-allowed opacity-60`} />
          </label>
          <label className="space-y-2 md:col-span-2">
            <span className={LIST_HEADER}>URL del logo</span>
            <input type="url" value={logoUrl} onChange={(event) => setLogoUrl(event.target.value)} disabled={loading} placeholder="https://..." className={inputClass} />
          </label>
          <label className="space-y-2">
            <span className={LIST_HEADER}>Color primario</span>
            <span className="flex items-center gap-3 rounded-xl border border-slate-200 p-2 dark:border-slate-800">
              <input type="color" value={primaryColor} onChange={(event) => setPrimaryColor(event.target.value.toUpperCase())} className="h-9 w-12 cursor-pointer rounded-lg border-0 bg-transparent" />
              <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">{primaryColor}</span>
            </span>
          </label>
          <label className="space-y-2">
            <span className={LIST_HEADER}>Color secundario</span>
            <span className="flex items-center gap-3 rounded-xl border border-slate-200 p-2 dark:border-slate-800">
              <input type="color" value={secondaryColor} onChange={(event) => setSecondaryColor(event.target.value.toUpperCase())} className="h-9 w-12 cursor-pointer rounded-lg border-0 bg-transparent" />
              <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">{secondaryColor}</span>
            </span>
          </label>
          <label className="space-y-2 md:col-span-2">
            <span className={LIST_HEADER}>Dominio personalizado</span>
            <input value={customDomain} onChange={(event) => setCustomDomain(event.target.value)} disabled={loading} placeholder="tienda.tudominio.com" className={inputClass} />
            <span className={`${LIST_SECONDARY} block`}>Después de guardarlo, configura el DNS del dominio según las instrucciones de la plataforma.</span>
          </label>
        </div>

        <div className="flex justify-end pt-6">
          <button type="button" onClick={() => void handleSave()} disabled={saving || loading || !name.trim()} className={primaryButtonClass}>
            {saving ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Save className="h-4 w-4" />}
            {saving ? 'Guardando...' : 'Guardar marca'}
          </button>
        </div>
      </section>

      <section className={cardClass}>
        <div className="mb-4 flex items-center gap-2">
          <Palette className="h-5 w-5 text-accent-500" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Vista previa</h2>
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="h-2" style={{ background: `linear-gradient(90deg, ${primaryColor}, ${secondaryColor})` }} />
          <div className="flex items-center gap-3 bg-slate-50 p-4 dark:bg-slate-900/50">
            {logoUrl ? <img src={logoUrl} alt="Vista previa del logo" className="h-10 w-10 rounded-xl object-contain" /> : (
              <span className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ backgroundColor: primaryColor }}><Building2 className="h-5 w-5" /></span>
            )}
            <div className="min-w-0">
              <p className={`${LIST_PRIMARY} truncate`}>{name || 'Nombre de la tienda'}</p>
              <p className={`${LIST_SECONDARY} truncate`}>{customDomain || `${organization?.slug || 'tu-tienda'} · Subdominio`}</p>
            </div>
          </div>
        </div>
      </section>

      <section className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className={LIST_HEADER}>Identificador de organización</p>
            <p className={`${LIST_SECONDARY} mt-1 break-all`}>{organizationId || 'Sin organización'}</p>
          </div>
          <button type="button" onClick={() => void copyOrganizationId()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:border-accent-500/40 dark:border-slate-700 dark:text-slate-300">
            <Copy className="h-3.5 w-3.5" /> Copiar ID
          </button>
        </div>
        <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-400 dark:border-slate-800">
          <Globe className="h-3.5 w-3.5" /> Los cambios de marca se aplican a las pantallas públicas de esta tienda.
        </div>
      </section>
    </div>
  );
};
