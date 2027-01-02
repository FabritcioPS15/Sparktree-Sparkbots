// Compatibilidad: la API está dividida por dominio en ./domains/*.
// Este archivo re-exporta todo para no romper imports existentes.
// Preferir importar desde './domains/<dominio>' en código nuevo.
export { default } from './http';
export * from './domains/users';
export * from './domains/crm';
export * from './domains/conversations';
export * from './domains/analytics';
export * from './domains/reports';
export * from './domains/settings';
export * from './domains/flows';
export * from './domains/admin';
export * from './domains/channels';
export * from './domains/assignment';
export * from './domains/billing';
export * from './domains/notifications';
export * from './domains/organizations';
export * from './domains/customFields';
export * from './domains/auth';
export * from './domains/catalogs';
export * from './domains/knowledge';
export * from './domains/ai';
export * from './domains/aiAccess';
export * from './domains/calendar';
export * from './domains/businessHours';
export * from './domains/promotions';
export * from './domains/quotes';
export * from './domains/orders';
export * from './domains/campaigns';
export * from './domains/reminders';
export * from './domains/tasks';
export * from './domains/messageTemplates';
export * from './domains/sla';
export * from './domains/workQueue';
export * from './domains/csat';
export * from './domains/aiAssistant';
export * from './domains/announcements';
export * from './domains/internalNotes';
export * from './domains/navigationPreferences';
