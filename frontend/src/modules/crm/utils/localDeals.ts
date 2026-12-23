// Deals guardados localmente cuando el backend no responde.
// Se muestran en el pipeline junto a los deals del servidor hasta que se
// pueda sincronizar (marcados con _local).

export const localDealScope = (organizationId?: string | null, userId?: string) =>
  organizationId && userId ? JSON.stringify(['crm_pipeline_local_deals', organizationId, userId]) : null;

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

export const getLocalDeals = (scope: string | null): LocalDeal[] => {
  try {
    if (!scope) return [];
    const raw = localStorage.getItem(scope);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveLocalDeals = (scope: string | null, deals: LocalDeal[]) => {
  if (!scope) throw new Error("Selecciona una organización para guardar la oportunidad.");
  localStorage.setItem(scope, JSON.stringify(deals));
};

export const addLocalDeal = (
  scope: string | null,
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
  saveLocalDeals(scope, [record, ...getLocalDeals(scope)]);
  return record;
};

export const updateLocalDeal = (scope: string | null, id: string, patch: Partial<LocalDeal>) => {
  saveLocalDeals(scope,
    getLocalDeals(scope).map((d) =>
      d.id === id ? { ...d, ...patch, updated_at: new Date().toISOString() } : d
    )
  );
};

export const removeLocalDeal = (scope: string | null, id: string) => {
  saveLocalDeals(scope, getLocalDeals(scope).filter((d) => d.id !== id));
};
