import api from '../http';

export type CustomFieldEntity = 'contact' | 'appointment';
export type CustomFieldType = 'text' | 'number' | 'date' | 'select' | 'boolean';
export interface CustomFieldDefinition {
  id: string; entity_type: CustomFieldEntity; field_key: string; label: string; field_type: CustomFieldType;
  options: string[]; is_required: boolean; sort_order: number; value?: unknown;
}

export const getCustomFieldDefinitions = async (entityType: CustomFieldEntity) => (await api.get(`/custom-fields/definitions/${entityType}`)).data.fields as CustomFieldDefinition[];
export const createCustomFieldDefinition = async (data: { entityType: CustomFieldEntity; label: string; fieldType: CustomFieldType; options?: string[]; required?: boolean }) => (await api.post('/custom-fields/definitions', data)).data.field as CustomFieldDefinition;
export const deleteCustomFieldDefinition = async (id: string) => (await api.delete(`/custom-fields/definitions/${id}`)).data;
export const getCustomFieldValues = async (entityType: CustomFieldEntity, entityId: string) => (await api.get(`/custom-fields/${entityType}/${entityId}/values`)).data.fields as CustomFieldDefinition[];
export const saveCustomFieldValues = async (entityType: CustomFieldEntity, entityId: string, values: Record<string, unknown>) => (await api.put(`/custom-fields/${entityType}/${entityId}/values`, { values })).data.fields as CustomFieldDefinition[];
