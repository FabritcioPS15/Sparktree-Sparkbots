// Deals guardados localmente cuando el backend no responde.
// Se muestran en el pipeline junto a los deals del servidor hasta que se
// pueda sincronizar (marcados con _local).

const STORAGE_KEY = 'crm_pipeline_local_deals';

export interface LocalDeal {
  id: string;
  name: string;
  value: number;
  stage: string;
  probability: number;
  expected_close_date?: string;
  notes?: string;
  client_id?: string;
  crm_clients?: { name?: string; company?: string; phone?: string } | null;
  created_at: string;
  updated_at: string;
  _local?: boolean;
}

export const isLocalDealId = (id?: string) => !!id && id.startsWith('local-');

export const getLocalDeals = (): LocalDeal[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveLocalDeals = (deals: LocalDeal[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(deals));
  } catch {
    // storage lleno o no disponible
  }
};

export const addLocalDeal = (
  deal: Omit<LocalDeal, 'id' | 'created_at' | 'updated_at' | '_local'> & Partial<LocalDeal>
): LocalDeal => {
  const now = new Date().toISOString();
  const record: LocalDeal = {
    _local: true,
    ...deal,
    id: deal.id || `local-${Date.now()}`,
    created_at: deal.created_at || now,
    updated_at: now,
  };
  saveLocalDeals([record, ...getLocalDeals()]);
  return record;
};

export const updateLocalDeal = (id: string, patch: Partial<LocalDeal>) => {
  saveLocalDeals(
    getLocalDeals().map((d) =>
      d.id === id ? { ...d, ...patch, updated_at: new Date().toISOString() } : d
    )
  );
};

export const removeLocalDeal = (id: string) => {
  saveLocalDeals(getLocalDeals().filter((d) => d.id !== id));
};
