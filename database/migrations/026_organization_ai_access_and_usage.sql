BEGIN;

CREATE TABLE IF NOT EXISTS public.organization_ai_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider_source text NOT NULL DEFAULT 'platform' CHECK (provider_source IN ('platform', 'custom')),
  platform_ai_enabled boolean NOT NULL DEFAULT true,
  custom_provider_enabled boolean NOT NULL DEFAULT true,
  monthly_token_limit_override bigint CHECK (monthly_token_limit_override IS NULL OR monthly_token_limit_override >= -1),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.organization_ai_provider_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider varchar(50) NOT NULL CHECK (provider IN ('openai', 'anthropic', 'llama', 'local')),
  api_key text NOT NULL,
  default_model varchar(255) NOT NULL,
  base_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, provider)
);

CREATE TABLE IF NOT EXISTS public.organization_ai_usage_periods (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  tokens_used bigint NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, period_start)
);

ALTER TABLE public.organization_ai_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_ai_provider_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_ai_usage_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_ai_settings FROM anon, authenticated;
REVOKE ALL ON public.organization_ai_provider_configs FROM anon, authenticated;
REVOKE ALL ON public.organization_ai_usage_periods FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_platform_ai_tokens(
  p_organization_id uuid,
  p_period_start date,
  p_tokens bigint,
  p_limit bigint
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_current bigint;
BEGIN
  IF p_organization_id IS NULL OR p_period_start IS NULL OR p_tokens IS NULL OR p_tokens < 1
     OR p_limit IS NULL OR p_limit < -1 THEN
    RAISE EXCEPTION 'Invalid platform AI reservation';
  END IF;

  INSERT INTO public.organization_ai_usage_periods (organization_id, period_start, tokens_used)
  VALUES (p_organization_id, p_period_start, 0)
  ON CONFLICT (organization_id, period_start) DO NOTHING;

  SELECT tokens_used INTO v_current
  FROM public.organization_ai_usage_periods
  WHERE organization_id = p_organization_id AND period_start = p_period_start
  FOR UPDATE;

  IF p_limit <> -1 AND v_current + p_tokens > p_limit THEN
    RAISE EXCEPTION 'AI_LIMIT_EXCEEDED';
  END IF;

  UPDATE public.organization_ai_usage_periods
  SET tokens_used = v_current + p_tokens, updated_at = now()
  WHERE organization_id = p_organization_id AND period_start = p_period_start;
  RETURN v_current + p_tokens;
END;
$$;

CREATE OR REPLACE FUNCTION public.settle_platform_ai_tokens(
  p_organization_id uuid,
  p_period_start date,
  p_reserved bigint,
  p_actual bigint
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_used bigint;
BEGIN
  IF p_organization_id IS NULL OR p_period_start IS NULL OR p_reserved IS NULL OR p_reserved < 1
     OR p_actual IS NULL OR p_actual < 0 THEN
    RAISE EXCEPTION 'Invalid platform AI settlement';
  END IF;

  UPDATE public.organization_ai_usage_periods
  SET tokens_used = GREATEST(0, tokens_used - p_reserved + p_actual), updated_at = now()
  WHERE organization_id = p_organization_id AND period_start = p_period_start
  RETURNING tokens_used INTO v_used;
  RETURN COALESCE(v_used, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_platform_ai_tokens(uuid, date, bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.settle_platform_ai_tokens(uuid, date, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_platform_ai_tokens(uuid, date, bigint, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_platform_ai_tokens(uuid, date, bigint, bigint) TO service_role;

COMMIT;
