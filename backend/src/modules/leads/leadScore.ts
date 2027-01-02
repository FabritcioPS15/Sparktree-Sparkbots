export interface LeadScoreItem {
  key: string;
  label: string;
  points: number;
  max: number;
}

export interface LeadScoreResult {
  score: number;
  breakdown: LeadScoreItem[];
}

const hasValue = (value: unknown): boolean =>
  typeof value === 'string' ? value.trim().length > 0 : value !== null && value !== undefined;

/**
 * Deterministic qualification score from CRM data already available on a lead.
 * It is intentionally calculated on read, so profile and conversation changes
 * cannot leave a stale score stored in custom_attributes.
 */
export const calculateLeadScore = (contact: any, conversations: any[] = []): LeadScoreResult => {
  const attrs = contact?.custom_attributes && typeof contact.custom_attributes === 'object'
    ? contact.custom_attributes
    : {};
  const name = String(contact?.profile_name || '').trim();
  const phoneDigits = String(contact?.phone_number || '').replace(/\D/g, '');
  const email = String(attrs.email || contact?.email || '').trim();
  const company = String(attrs.company || contact?.company || '').trim();
  const status = String(attrs.status || '').trim().toLowerCase();

  const activityDates = [contact?.last_active_at, ...conversations.map(item => item?.last_message_at)]
    .map(value => value ? new Date(value).getTime() : NaN)
    .filter(Number.isFinite);
  const latestActivity = activityDates.length ? Math.max(...activityDates) : NaN;
  const daysSinceActivity = Number.isFinite(latestActivity)
    ? Math.max(0, (Date.now() - latestActivity) / 86_400_000)
    : Infinity;

  const breakdown: LeadScoreItem[] = [
    { key: 'name', label: 'Nombre identificado', points: name && name.toLowerCase() !== 'sin nombre' ? 5 : 0, max: 5 },
    { key: 'phone', label: 'Teléfono válido', points: phoneDigits.length >= 7 ? 10 : 0, max: 10 },
    { key: 'email', label: 'Correo válido', points: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 5 : 0, max: 5 },
    { key: 'company', label: 'Empresa registrada', points: hasValue(company) ? 10 : 0, max: 10 },
    { key: 'budget', label: 'Presupuesto conocido', points: hasValue(attrs.budget) ? 15 : 0, max: 15 },
    { key: 'timeline', label: 'Plazo conocido', points: hasValue(attrs.timeline) ? 15 : 0, max: 15 },
    { key: 'qualification', label: 'Calificación comercial', points: status === 'qualified' || status === 'converted' ? 20 : status === 'contacted' ? 10 : 0, max: 20 },
    { key: 'conversation', label: 'Conversación iniciada', points: conversations.length > 0 ? 10 : 0, max: 10 },
    { key: 'recency', label: 'Actividad reciente', points: daysSinceActivity <= 7 ? 10 : daysSinceActivity <= 30 ? 5 : 0, max: 10 },
  ];

  return {
    score: breakdown.reduce((total, item) => total + item.points, 0),
    breakdown,
  };
};
