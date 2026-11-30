BEGIN;

CREATE OR REPLACE FUNCTION public.get_organization_resource_limit(
  p_organization_id uuid,
  p_metric text
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_type text;
  v_limits jsonb;
  v_value numeric;
  v_default integer;
BEGIN
  IF p_metric NOT IN ('users', 'channels', 'contacts', 'workflows') THEN
    RAISE EXCEPTION 'Métrica de recurso inválida';
  END IF;

  SELECT lower(COALESCE(p.type, o.plan, 'free')), COALESCE(p.limits, '{}'::jsonb)
  INTO v_plan_type, v_limits
  FROM public.organizations o
  LEFT JOIN public.subscriptions s ON s.id = (
    SELECT s2.id FROM public.subscriptions s2
    WHERE s2.organization_id = o.id
      AND s2.status IN ('active', 'trialing')
      AND s2.end_date > now()
      AND (s2.status <> 'trialing' OR (s2.trial_ends_at IS NOT NULL AND s2.trial_ends_at > now()))
    ORDER BY s2.created_at DESC
    LIMIT 1
  )
  LEFT JOIN public.plans p ON p.id = s.plan_id
  WHERE o.id = p_organization_id;

  v_plan_type := CASE v_plan_type
    WHEN 'basic' THEN 'starter'
    WHEN 'pro' THEN 'professional'
    WHEN 'premium' THEN 'professional'
    WHEN 'free' THEN 'free'
    WHEN 'starter' THEN 'starter'
    WHEN 'professional' THEN 'professional'
    WHEN 'enterprise' THEN 'enterprise'
    ELSE 'free'
  END;

  v_default := CASE p_metric
    WHEN 'users' THEN CASE v_plan_type WHEN 'free' THEN 1 WHEN 'starter' THEN 3 WHEN 'professional' THEN 10 ELSE -1 END
    WHEN 'channels' THEN CASE v_plan_type WHEN 'free' THEN 1 WHEN 'starter' THEN 3 WHEN 'professional' THEN 10 ELSE -1 END
    WHEN 'contacts' THEN CASE v_plan_type WHEN 'free' THEN 500 WHEN 'starter' THEN 5000 WHEN 'professional' THEN 50000 ELSE -1 END
    WHEN 'workflows' THEN CASE v_plan_type WHEN 'free' THEN 0 WHEN 'starter' THEN 5 WHEN 'professional' THEN 50 ELSE -1 END
  END;

  v_value := COALESCE(
    (v_limits ->> CASE p_metric
      WHEN 'users' THEN 'users'
      WHEN 'channels' THEN 'channels'
      WHEN 'contacts' THEN 'contacts'
      WHEN 'workflows' THEN 'workflows'
    END)::numeric,
    (v_limits ->> CASE p_metric
      WHEN 'users' THEN 'maxUsers'
      WHEN 'channels' THEN 'whatsappConnections'
      WHEN 'contacts' THEN 'maxContacts'
      ELSE ''
    END)::numeric,
    (v_limits ->> CASE p_metric
      WHEN 'users' THEN 'maxUsers'
      WHEN 'channels' THEN 'maxChannels'
      WHEN 'contacts' THEN 'maxContacts'
      ELSE ''
    END)::numeric,
    v_default
  );

  IF v_value <> -1 AND (v_value < 0 OR v_value <> trunc(v_value)) THEN
    v_value := v_default;
  END IF;
  RETURN v_value::integer;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_organization_subscription(
  p_organization_id uuid,
  p_plan_id uuid,
  p_cycle text DEFAULT 'monthly',
  p_trial_days integer DEFAULT 0
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan public.plans%ROWTYPE;
  v_subscription public.subscriptions%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF p_cycle NOT IN ('monthly', 'yearly') THEN
    RAISE EXCEPTION 'Ciclo inválido';
  END IF;
  IF p_trial_days < 0 OR p_trial_days > 14 THEN
    RAISE EXCEPTION 'Período de prueba inválido';
  END IF;

  PERFORM 1 FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plan no encontrado';
  END IF;

  UPDATE public.subscriptions
  SET status = 'cancelled', cancel_at_period_end = false, updated_at = v_now
  WHERE organization_id = p_organization_id AND status IN ('active', 'trialing');

  INSERT INTO public.subscriptions (
    organization_id, plan_id, status, cycle, start_date, end_date, trial_ends_at
  ) VALUES (
    p_organization_id,
    p_plan_id,
    CASE WHEN p_trial_days > 0 THEN 'trialing' ELSE 'active' END,
    p_cycle,
    v_now,
    CASE WHEN p_cycle = 'yearly' THEN v_now + interval '1 year' ELSE v_now + interval '1 month' END,
    CASE WHEN p_trial_days > 0 THEN v_now + (p_trial_days * interval '1 day') ELSE NULL END
  ) RETURNING * INTO v_subscription;

  RETURN v_subscription;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_organization_resource_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_metric text := TG_ARGV[0];
  v_count integer;
  v_limit integer;
BEGIN
  PERFORM 1 FROM public.organizations
  WHERE id = NEW.organization_id
  FOR UPDATE;

  IF TG_TABLE_NAME = 'organization_members' AND TG_OP = 'UPDATE' THEN
    IF (OLD.status = 'active' AND OLD.organization_id = NEW.organization_id) OR NEW.status <> 'active' THEN
      RETURN NEW;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'organization_members' THEN
    SELECT count(*) INTO v_count FROM public.organization_members
    WHERE organization_id = NEW.organization_id AND status = 'active';
  ELSIF TG_TABLE_NAME = 'contacts' THEN
    SELECT count(*) INTO v_count FROM public.contacts
    WHERE organization_id = NEW.organization_id;
  ELSIF TG_TABLE_NAME = 'flows' THEN
    SELECT count(*) INTO v_count FROM public.flows
    WHERE organization_id = NEW.organization_id AND status <> 'archived';
  ELSIF TG_TABLE_NAME IN ('whatsapp_connections', 'platform_connections') THEN
    SELECT
      (SELECT count(*) FROM public.whatsapp_connections WHERE organization_id = NEW.organization_id)
      + (SELECT count(*) FROM public.platform_connections WHERE organization_id = NEW.organization_id)
    INTO v_count;
  ELSE
    RAISE EXCEPTION 'Tabla de recurso no soportada';
  END IF;

  v_limit := public.get_organization_resource_limit(NEW.organization_id, v_metric);
  IF v_limit <> -1 AND v_count > v_limit THEN
    RAISE EXCEPTION 'LIMIT_EXCEEDED:%', v_metric USING ERRCODE = 'P0004';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_members_limit ON public.organization_members;
CREATE TRIGGER enforce_members_limit
AFTER INSERT ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('users');

DROP TRIGGER IF EXISTS enforce_member_activation_limit ON public.organization_members;
CREATE TRIGGER enforce_member_activation_limit
AFTER UPDATE OF status ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('users');

DROP TRIGGER IF EXISTS enforce_contacts_limit ON public.contacts;
CREATE TRIGGER enforce_contacts_limit
AFTER INSERT ON public.contacts
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('contacts');

DROP TRIGGER IF EXISTS enforce_flows_limit ON public.flows;
CREATE TRIGGER enforce_flows_limit
AFTER INSERT ON public.flows
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('workflows');

DROP TRIGGER IF EXISTS enforce_whatsapp_channels_limit ON public.whatsapp_connections;
CREATE TRIGGER enforce_whatsapp_channels_limit
AFTER INSERT ON public.whatsapp_connections
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('channels');

DROP TRIGGER IF EXISTS enforce_platform_channels_limit ON public.platform_connections;
CREATE TRIGGER enforce_platform_channels_limit
AFTER INSERT ON public.platform_connections
FOR EACH ROW EXECUTE FUNCTION public.enforce_organization_resource_limit('channels');

REVOKE ALL ON FUNCTION public.get_organization_resource_limit(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_organization_resource_limit() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_organization_subscription(uuid, uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_organization_subscription(uuid, uuid, text, integer) TO service_role;

COMMIT;
