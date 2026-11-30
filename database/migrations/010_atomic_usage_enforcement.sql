BEGIN;

CREATE OR REPLACE FUNCTION public.reserve_organization_usage(
  p_organization_id uuid,
  p_subscription_id uuid,
  p_metrics jsonb,
  p_limits jsonb
)
RETURNS public.usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subscription public.subscriptions%ROWTYPE;
  v_usage public.usage%ROWTYPE;
  v_metric text;
  v_alias text;
  v_current numeric;
  v_increment numeric;
  v_limit numeric;
BEGIN
  IF p_organization_id IS NULL OR p_subscription_id IS NULL
     OR p_metrics IS NULL OR jsonb_typeof(p_metrics) <> 'object'
     OR p_limits IS NULL OR jsonb_typeof(p_limits) <> 'object' THEN
    RAISE EXCEPTION 'Datos de consumo inválidos';
  END IF;

  PERFORM 1 FROM public.subscriptions
  WHERE id = p_subscription_id
  FOR UPDATE;

  SELECT * INTO v_subscription
  FROM public.subscriptions
  WHERE id = p_subscription_id;

  IF NOT FOUND OR v_subscription.organization_id <> p_organization_id THEN
    RAISE EXCEPTION 'Suscripción no encontrada' USING ERRCODE = 'P0002';
  END IF;

  IF v_subscription.status NOT IN ('active', 'trialing')
     OR v_subscription.end_date <= now()
     OR (v_subscription.status = 'trialing' AND (
       v_subscription.trial_ends_at IS NULL OR v_subscription.trial_ends_at <= now()
     )) THEN
    RAISE EXCEPTION 'Suscripción inactiva' USING ERRCODE = 'P0003';
  END IF;

  FOREACH v_metric IN ARRAY ARRAY[
    'users', 'channels', 'messages', 'contacts', 'workflows', 'aiTokens', 'apiCalls', 'storageGb'
  ] LOOP
    v_alias := CASE v_metric
      WHEN 'users' THEN 'maxUsers'
      WHEN 'channels' THEN 'whatsappConnections'
      WHEN 'messages' THEN 'conversations'
      WHEN 'contacts' THEN 'maxContacts'
      WHEN 'storageGb' THEN 'storage'
      ELSE ''
    END;
    v_increment := COALESCE((p_metrics ->> v_metric)::numeric, 0);
    IF v_increment < 0 OR NOT isfinite(v_increment) THEN
      RAISE EXCEPTION 'Métrica inválida: %', v_metric;
    END IF;

    v_limit := COALESCE((p_limits ->> v_metric)::numeric, 0);
    IF v_limit < 0 AND v_limit <> -1 THEN
      RAISE EXCEPTION 'Límite inválido: %', v_metric;
    END IF;
    IF v_limit = -1 THEN
      CONTINUE;
    END IF;

    SELECT COALESCE(SUM(
      COALESCE((u.metrics ->> v_metric)::numeric, (u.metrics ->> v_alias)::numeric, 0)
    ), 0)
    INTO v_current
    FROM public.usage u
    WHERE u.organization_id = p_organization_id
      AND u.subscription_id = p_subscription_id
      AND u.created_at >= v_subscription.start_date
      AND u.created_at <= v_subscription.end_date;

    IF v_current + v_increment > v_limit THEN
      RAISE EXCEPTION 'LIMIT_EXCEEDED:%', v_metric;
    END IF;
  END LOOP;

  INSERT INTO public.usage (
    organization_id,
    subscription_id,
    period_start,
    period_end,
    metrics
  ) VALUES (
    p_organization_id,
    p_subscription_id,
    v_subscription.start_date,
    v_subscription.end_date,
    p_metrics
  ) RETURNING * INTO v_usage;

  RETURN v_usage;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_organization_usage(uuid, uuid, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_organization_usage(uuid, uuid, jsonb, jsonb) TO service_role;

COMMIT;
