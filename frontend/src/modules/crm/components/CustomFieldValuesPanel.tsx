import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { queryKeys, tenantKey } from '../../../services/queryKeys';
import { getCustomFieldValues, saveCustomFieldValues, type CustomFieldDefinition } from '../../../services/domains/customFields';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';

const inputClass = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
export const CustomFieldValuesPanel = ({ contactId }: { contactId: string }) => {
  const { organizationId } = useAuth(); const { can } = usePermissions(); const { addNotification } = useNotifications(); const queryClient = useQueryClient();
  const key = useMemo(() => tenantKey(organizationId, 'custom-fields', 'values', 'contact', contactId), [organizationId, contactId]);
  const query = useQuery({ queryKey: key, queryFn: () => getCustomFieldValues('contact', contactId), enabled: !!contactId });
  const [values, setValues] = useState<Record<string, unknown>>({});
  useEffect(() => { if (query.data) setValues(Object.fromEntries(query.data.map(field => [field.id, field.value ?? (field.field_type === 'boolean' ? false : '')]))); }, [query.data]);
  const mutation = useMutation({ mutationFn: () => saveCustomFieldValues('contact', contactId, values), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: key }); addNotification({ type: 'success', title: 'Datos guardados', message: 'Se actualizaron los campos del negocio.' }); }, onError: (error: any) => addNotification({ type: 'error', title: 'No se pudo guardar', message: error?.response?.data?.error || 'Revisa los datos e inténtalo de nuevo.' }) });
  const fields = query.data || [];
  if (query.isLoading) return <p className="py-3 text-sm text-slate-500">Cargando campos del negocio…</p>;
  if (query.isError) return <p role="alert" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">No se pudieron cargar los campos del negocio. Confirma que esté aplicada la migración 025.</p>;
  if (!fields.length) return <p className={LIST_SECONDARY}>Aún no hay campos personalizados. Un administrador puede agregarlos desde Configuración → Campos del negocio.</p>;
  return <div className="space-y-3">{fields.map((field: CustomFieldDefinition) => <label key={field.id} className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">{field.label}{field.is_required && <span className="ml-1 text-red-500">*</span>}</span>{field.field_type === 'select' ? <select className={inputClass} value={String(values[field.id] ?? '')} onChange={event => setValues(current => ({ ...current, [field.id]: event.target.value }))}><option value="">Seleccionar…</option>{(field.options || []).map(option => <option key={option} value={option}>{option}</option>)}</select> : field.field_type === 'boolean' ? <span className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(values[field.id])} onChange={event => setValues(current => ({ ...current, [field.id]: event.target.checked }))} /> Sí</span> : <input className={inputClass} type={field.field_type === 'number' ? 'number' : field.field_type === 'date' ? 'date' : 'text'} value={String(values[field.id] ?? '')} onChange={event => setValues(current => ({ ...current, [field.id]: field.field_type === 'number' && event.target.value !== '' ? Number(event.target.value) : event.target.value }))} />}</label>)}{can('crm.manage') && <div className="flex justify-end"><button type="button" disabled={mutation.isLoading} onClick={() => mutation.mutate()} className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent-600 px-3 text-xs font-semibold text-white hover:bg-accent-700 disabled:opacity-50"><Save className="h-3.5 w-3.5" />{mutation.isLoading ? 'Guardando…' : 'Guardar datos'}</button></div>}</div>;
};
