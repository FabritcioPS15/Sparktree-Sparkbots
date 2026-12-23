/**
 * H5 — Catálogo de categorías de notificación conocidas.
 * El backend acepta cualquier string como categoría (compatibilidad), pero el
 * catálogo define las que la UI muestra con etiqueta y permite silenciar.
 */
export const NOTIFICATION_CATEGORIES = [
  { id: 'general', label: 'General' },
  { id: 'sla', label: 'SLA' },
  { id: 'assignment', label: 'Asignaciones' },
  { id: 'tasks', label: 'Tareas' },
  { id: 'handoff', label: 'Atención humana' },
  { id: 'reminders', label: 'Recordatorios' },
  { id: 'billing', label: 'Facturación' },
  { id: 'system', label: 'Sistema' },
  { id: 'messages', label: 'Mensajes' },
  { id: 'mentions', label: 'Menciones' },
] as const;

export type NotificationCategoryId = (typeof NOTIFICATION_CATEGORIES)[number]['id'];

export const NOTIFICATION_CATEGORY_IDS = NOTIFICATION_CATEGORIES.map((c) => c.id);
