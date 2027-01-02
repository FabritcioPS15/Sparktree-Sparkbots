import { useEffect, useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from './Button';
import { Dropdown, type DropdownOption } from './Dropdown';
import { Modal } from './Modal';
import { SearchBar } from './SearchBar';
import { type ViewMode } from './ViewToggle';

const VIEW_EVENT = 'sparkbot:collection-view';

export function useCollectionView(module: string) {
  const { organizationId, user } = useAuth();
  const key = JSON.stringify(['crm.view', organizationId, user?.id, module]);
  const [choice, setChoice] = useState<{ key: string; value: ViewMode }>();
  // Sincroniza instancias del hook (página + Header) en la misma pestaña:
  // el evento 'storage' no dispara en la pestaña que escribe.
  useEffect(() => {
    const onView = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string; value: ViewMode }>).detail;
      if (detail?.key === key) setChoice({ key, value: detail.value });
    };
    window.addEventListener(VIEW_EVENT, onView);
    return () => window.removeEventListener(VIEW_EVENT, onView);
  }, [key]);
  let value: ViewMode = 'table';
  if (choice?.key === key) value = choice.value;
  else {
    try { if (localStorage.getItem(key) === 'grid') value = 'grid'; } catch { /* Storage unavailable */ }
  }
  const onChange = (value: ViewMode) => {
    setChoice({ key, value });
    try { localStorage.setItem(key, value); } catch { /* Keep the in-memory choice */ }
    window.dispatchEvent(new CustomEvent(VIEW_EVENT, { detail: { key, value } }));
  };
  return { value, onChange };
}

interface Filter {
  label: string;
  value: string;
  defaultValue?: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
}

interface Props {
  search: string;
  placeholder: string;
  onSearch: (value: string) => void;
  filters: Filter[];
  order: Filter;
  count: number;
  orderInFiltersOnly?: boolean;
  /** Acciones secundarias al final de la barra (misma altura que filtros/orden). */
  actions?: ReactNode;
}

export function CollectionToolbar({ search, placeholder, onSearch, filters, order, count, orderInFiltersOnly = false, actions }: Props) {
  const [draft, setDraft] = useState<string[] | null>(null);
  const fields = [...filters, order];
  const active = filters.filter(filter => filter.value !== 'all');
  const clear = () => {
    filters.forEach(filter => filter.onChange(filter.defaultValue ?? 'all'));
    onSearch('');
  };
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-36">
          <SearchBar value={search} aria-label={placeholder} placeholder={placeholder}
            className="h-11 py-0" onChange={event => onSearch(event.target.value)} onClear={() => onSearch('')} />
        </div>
        <Button variant="outline" leftIcon={<SlidersHorizontal size={16} />}
          className="h-11"
          onClick={() => setDraft(fields.map(field => field.value))}>
          Filtros{active.length ? ' (' + active.length + ')' : ''}
        </Button>
        {!orderInFiltersOnly && (
          <div className="hidden md:block">
            <Dropdown ariaLabel="Ordenar por" value={order.value} onChange={order.onChange} options={order.options} />
          </div>
        )}
        {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
      </div>
      {(search || active.length > 0) && (
        <div className="crm-copy flex flex-wrap items-center gap-3">
          <span role="status">{count} {count === 1 ? 'resultado' : 'resultados'}</span>
          {active.map(filter => <span key={filter.label}>{filter.label} · {filter.options.find(opt => opt.value === filter.value)?.label}</span>)}
          <button type="button" onClick={clear} className="font-semibold underline underline-offset-2">Limpiar</button>
        </div>
      )}
      <Modal open={draft !== null} onClose={() => setDraft(null)} title="Filtros y orden"
        footer={<div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setDraft(null)}>Cancelar</Button>
          <Button onClick={() => {
            if (draft) fields.forEach((field, index) => { if (field.value !== draft[index]) field.onChange(draft[index]); });
            setDraft(null);
          }}>Aplicar filtros</Button>
        </div>}>
        <div className="space-y-4">
          {draft && fields.map((field, index) => (
            <div key={field.label}>
              <label className="crm-copy mb-1.5 block font-semibold" htmlFor={'collection-field-' + index}>{field.label}</label>
              <Dropdown id={'collection-field-' + index} options={field.options} value={draft[index]}
                onChange={value => setDraft(draft.map((previous, i) => i === index ? value : previous))} />
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
