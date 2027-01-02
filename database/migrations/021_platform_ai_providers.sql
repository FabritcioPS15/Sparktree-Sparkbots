-- Proveedores LLM globales: los administra super_admin y los consumen todas
-- las organizaciones. Las bases RAG continúan aisladas por organization_id.
-- No se copian credenciales antiguas de ai_provider_configs, porque podían ser
-- claves distintas por organización. Superadministración debe configurar la
-- credencial global explícitamente después de aplicar esta migración.

BEGIN;

-- Bloquea el acceso directo a credenciales antiguas por organización. El
-- backend actual ya no las consulta para atender chats.
ALTER TABLE public.ai_provider_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_provider_configs FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.platform_ai_provider_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  provider varchar(50) NOT NULL CHECK (provider IN ('openai', 'anthropic', 'llama', 'local')),
  api_key text NOT NULL,
  default_model varchar(255) NOT NULL,
  base_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider)
);

ALTER TABLE public.platform_ai_provider_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_ai_provider_configs FROM anon, authenticated;

COMMIT;
