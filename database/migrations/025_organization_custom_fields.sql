-- Campos tipados configurables por organización para contactos y citas.
CREATE TABLE IF NOT EXISTS organization_custom_field_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('contact', 'appointment')),
  field_key text NOT NULL,
  label text NOT NULL,
  field_type text NOT NULL CHECK (field_type IN ('text', 'number', 'date', 'select', 'boolean')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_required boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, entity_type, field_key),
  UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS organization_custom_field_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('contact', 'appointment')),
  entity_id uuid NOT NULL,
  field_definition_id uuid NOT NULL,
  value jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_custom_field_values_definition_fk
    FOREIGN KEY (organization_id, field_definition_id)
    REFERENCES organization_custom_field_definitions(organization_id, id) ON DELETE CASCADE,
  UNIQUE (field_definition_id, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_org_custom_field_values_entity
  ON organization_custom_field_values (organization_id, entity_type, entity_id);

ALTER TABLE organization_custom_field_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_custom_field_values ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY organization_custom_field_definitions_org_access ON organization_custom_field_definitions
    USING (organization_id = current_setting('app.organization_id', true)::uuid)
    WITH CHECK (organization_id = current_setting('app.organization_id', true)::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY organization_custom_field_values_org_access ON organization_custom_field_values
    USING (organization_id = current_setting('app.organization_id', true)::uuid)
    WITH CHECK (organization_id = current_setting('app.organization_id', true)::uuid);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
