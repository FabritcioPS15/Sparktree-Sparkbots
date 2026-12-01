BEGIN;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_potential BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_conversations_is_potential
  ON public.conversations (organization_id, is_potential)
  WHERE is_potential = TRUE;

COMMIT;
