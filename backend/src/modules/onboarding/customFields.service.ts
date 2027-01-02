import { supabase } from '../../core/config/supabase';

export const CUSTOM_FIELD_ENTITIES = ['contact', 'appointment'] as const;
export type CustomFieldEntity = typeof CUSTOM_FIELD_ENTITIES[number];
export const CUSTOM_FIELD_TYPES = ['text', 'number', 'date', 'select', 'boolean'] as const;
export type CustomFieldType = typeof CUSTOM_FIELD_TYPES[number];

const entityTable: Record<CustomFieldEntity, string> = { contact: 'contacts', appointment: 'calendar_events' };

export const customFieldsService = {
  async list(organizationId: string, entityType: CustomFieldEntity) {
    const { data, error } = await supabase.from('organization_custom_field_definitions').select('*')
      .eq('organization_id', organizationId).eq('entity_type', entityType).eq('is_active', true)
      .order('sort_order', { ascending: true }).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async create(organizationId: string, input: { entityType: CustomFieldEntity; label: string; fieldType: CustomFieldType; options: string[]; required: boolean }) {
    const baseKey = input.label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48);
    const fieldKey = baseKey || 'campo';
    const { data: duplicate, error: duplicateError } = await supabase.from('organization_custom_field_definitions').select('id')
      .eq('organization_id', organizationId).eq('entity_type', input.entityType).eq('field_key', fieldKey).maybeSingle();
    if (duplicateError) throw duplicateError;
    if (duplicate) throw Object.assign(new Error('Ya existe un campo con un nombre similar.'), { statusCode: 409 });
    const { data, error } = await supabase.from('organization_custom_field_definitions').insert({
      organization_id: organizationId,
      entity_type: input.entityType,
      field_key: fieldKey,
      label: input.label.trim(),
      field_type: input.fieldType,
      options: input.fieldType === 'select' ? input.options : [],
      is_required: input.required,
    }).select('*').single();
    if (error) throw error;
    return data;
  },

  async delete(organizationId: string, id: string) {
    const { data, error } = await supabase.from('organization_custom_field_definitions').delete()
      .eq('id', id).eq('organization_id', organizationId).select('id').maybeSingle();
    if (error) throw error;
    return Boolean(data);
  },

  async getValues(organizationId: string, entityType: CustomFieldEntity, entityId: string) {
    const { data: entity, error: entityError } = await supabase.from(entityTable[entityType]).select('id')
      .eq('id', entityId).eq('organization_id', organizationId).maybeSingle();
    if (entityError) throw entityError;
    if (!entity) throw Object.assign(new Error('El registro no existe en esta organización.'), { statusCode: 404 });
    const [definitions, valueRows] = await Promise.all([
      this.list(organizationId, entityType),
      supabase.from('organization_custom_field_values').select('field_definition_id, value')
        .eq('organization_id', organizationId).eq('entity_type', entityType).eq('entity_id', entityId),
    ]);
    if (valueRows.error) throw valueRows.error;
    const values = new Map((valueRows.data || []).map((row: any) => [row.field_definition_id, row.value]));
    return definitions.map((definition: any) => ({ ...definition, value: values.get(definition.id) ?? null }));
  },

  async saveValues(organizationId: string, entityType: CustomFieldEntity, entityId: string, values: Record<string, unknown>) {
    const fields = await this.getValues(organizationId, entityType, entityId);
    const byId = new Map(fields.map((field: any) => [field.id, field]));
    const rows: any[] = [];
    for (const field of fields as any[]) {
      if (field.is_required && !(field.id in values)) {
        throw Object.assign(new Error(`Completa el campo “${field.label}”.`), { statusCode: 400 });
      }
    }
    for (const [id, rawValue] of Object.entries(values)) {
      const field: any = byId.get(id);
      if (!field) throw Object.assign(new Error('Uno de los campos no pertenece a esta organización.'), { statusCode: 400 });
      const value = normalizeValue(field, rawValue);
      if (field.is_required && (value === null || value === '')) {
        throw Object.assign(new Error(`Completa el campo “${field.label}”.`), { statusCode: 400 });
      }
      rows.push({ organization_id: organizationId, entity_type: entityType, entity_id: entityId, field_definition_id: id, value, updated_at: new Date().toISOString() });
    }
    if (rows.length) {
      const { error } = await supabase.from('organization_custom_field_values').upsert(rows, { onConflict: 'field_definition_id,entity_id' });
      if (error) throw error;
    }
    return this.getValues(organizationId, entityType, entityId);
  },
};

function normalizeValue(field: any, value: unknown): unknown {
  if (value === null || value === undefined || value === '') return null;
  switch (field.field_type as CustomFieldType) {
    case 'text':
      if (typeof value !== 'string' || value.length > 2000) break;
      return value.trim();
    case 'number': {
      const numberValue = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(numberValue)) return numberValue;
      break;
    }
    case 'date':
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00`))) return value;
      break;
    case 'select':
      if (typeof value === 'string' && Array.isArray(field.options) && field.options.includes(value)) return value;
      break;
    case 'boolean':
      if (typeof value === 'boolean') return value;
      break;
  }
  throw Object.assign(new Error(`El valor de “${field.label}” no coincide con su tipo.`), { statusCode: 400 });
}
