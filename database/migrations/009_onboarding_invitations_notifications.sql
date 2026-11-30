-- Migration 009: transactional store onboarding, invitations and notification indexes
-- Review before applying. Requires migration 008.

CREATE TABLE IF NOT EXISTS public.organization_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'staff', 'agent')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  token_hash text NOT NULL UNIQUE,
  invited_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_invitations_unique_email UNIQUE (organization_id, email)
);

CREATE INDEX IF NOT EXISTS idx_organization_invitations_org_status
  ON public.organization_invitations(organization_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_user
  ON public.notifications(organization_id, user_id, (metadata->>'dedupeKey'))
  WHERE (metadata->>'dedupeKey') IS NOT NULL AND user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_category
  ON public.notifications(organization_id, type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_expiry
  ON public.notifications(organization_id, (metadata->>'expiresAt'))
  WHERE (metadata->>'expiresAt') IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_methods_one_default
  ON public.payment_methods(organization_id)
  WHERE is_default = true;

CREATE OR REPLACE FUNCTION public.provision_organization(
  p_name text,
  p_slug text,
  p_owner_name text,
  p_owner_email text,
  p_password_hash text,
  p_plan_id uuid DEFAULT NULL,
  p_trial_days integer DEFAULT 14,
  p_logo_url text DEFAULT NULL,
  p_primary_color text DEFAULT NULL,
  p_secondary_color text DEFAULT NULL,
  p_custom_domain text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_organization_id uuid;
  v_user_id uuid;
  v_plan_id uuid;
  v_plan_type text;
  v_plan_cycle text;
  v_legacy_plan text;
  v_status text;
  v_end_date timestamptz;
  v_trial_ends_at timestamptz;
BEGIN
  IF length(trim(p_name)) < 2 OR length(p_name) > 120 THEN
    RAISE EXCEPTION 'Nombre de organización inválido';
  END IF;
  IF p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR length(p_slug) > 63 THEN
    RAISE EXCEPTION 'Slug inválido';
  END IF;
  IF length(trim(p_owner_name)) < 2 OR length(p_owner_name) > 120 THEN
    RAISE EXCEPTION 'Nombre del administrador inválido';
  END IF;
  IF p_owner_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(p_owner_email) > 254 THEN
    RAISE EXCEPTION 'Email inválido';
  END IF;
  IF length(p_password_hash) < 20 THEN
    RAISE EXCEPTION 'Hash de contraseña inválido';
  END IF;
  IF p_trial_days < 0 OR p_trial_days > 14 THEN
    RAISE EXCEPTION 'Período de prueba inválido';
  END IF;
  IF p_custom_domain IS NOT NULL AND p_custom_domain !~ '^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$' THEN
    RAISE EXCEPTION 'Dominio personalizado inválido';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users WHERE lower(email) = lower(p_owner_email)) THEN
    RAISE EXCEPTION 'Ya existe un usuario con este email';
  END IF;

  IF p_plan_id IS NULL THEN
    SELECT id INTO v_plan_id FROM public.plans WHERE type = 'free' AND is_active = true ORDER BY created_at LIMIT 1;
  ELSE
    SELECT id INTO v_plan_id FROM public.plans WHERE id = p_plan_id AND is_active = true;
  END IF;
  IF v_plan_id IS NULL THEN
    RAISE EXCEPTION 'Plan no encontrado';
  END IF;

  SELECT type, cycle INTO v_plan_type, v_plan_cycle FROM public.plans WHERE id = v_plan_id;
  v_legacy_plan := CASE v_plan_type WHEN 'starter' THEN 'basic' WHEN 'professional' THEN 'pro' ELSE v_plan_type END;
  v_status := CASE WHEN p_trial_days > 0 THEN 'trialing' ELSE 'active' END;
  v_end_date := CASE
    WHEN v_plan_cycle = 'yearly' THEN now() + interval '1 year'
    ELSE now() + interval '1 month'
  END;
  v_trial_ends_at := CASE WHEN p_trial_days > 0 THEN now() + (p_trial_days * interval '1 day') ELSE NULL END;

  INSERT INTO public.organizations (
    name, slug, plan, status, logo_url, primary_color, secondary_color, custom_domain
  ) VALUES (
    trim(p_name), p_slug, v_legacy_plan, 'active', p_logo_url, p_primary_color, p_secondary_color, lower(nullif(trim(p_custom_domain), ''))
  ) RETURNING id INTO v_organization_id;

  INSERT INTO public.users (organization_id, email, full_name, password_hash, role)
  VALUES (v_organization_id, lower(trim(p_owner_email)), trim(p_owner_name), p_password_hash, 'admin')
  RETURNING id INTO v_user_id;

  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_organization_id, v_user_id, 'admin', 'active');

  INSERT INTO public.subscriptions (
    organization_id, plan_id, status, cycle, start_date, end_date, trial_ends_at
  ) VALUES (
    v_organization_id, v_plan_id, v_status, v_plan_cycle, now(), v_end_date, v_trial_ends_at
  );

  RETURN jsonb_build_object(
    'organizationId', v_organization_id,
    'userId', v_user_id,
    'slug', p_slug,
    'status', v_status,
    'trialEndsAt', v_trial_ends_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_organization_invitation(
  p_token_hash text,
  p_full_name text,
  p_password_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invitation public.organization_invitations%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_user_id uuid;
BEGIN
  SELECT * INTO v_invitation
  FROM public.organization_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND OR v_invitation.status <> 'pending' OR v_invitation.expires_at <= now() THEN
    RAISE EXCEPTION 'Invitación inválida o expirada';
  END IF;
  IF length(trim(p_full_name)) < 2 OR length(p_full_name) > 120 THEN
    RAISE EXCEPTION 'Nombre inválido';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = v_invitation.organization_id AND status = 'active') THEN
    RAISE EXCEPTION 'Organización no disponible';
  END IF;

  SELECT * INTO v_user FROM public.users WHERE lower(email) = lower(v_invitation.email);
  IF FOUND THEN
    v_user_id := v_user.id;
    IF v_user.password_hash IS NULL THEN
      IF p_password_hash IS NULL OR length(p_password_hash) < 20 THEN
        RAISE EXCEPTION 'Contraseña requerida';
      END IF;
      UPDATE public.users SET password_hash = p_password_hash WHERE id = v_user_id;
    END IF;
  ELSE
    IF p_password_hash IS NULL OR length(p_password_hash) < 20 THEN
      RAISE EXCEPTION 'Contraseña requerida';
    END IF;
    INSERT INTO public.users (organization_id, email, full_name, password_hash, role)
    VALUES (v_invitation.organization_id, lower(v_invitation.email), trim(p_full_name), p_password_hash, v_invitation.role)
    RETURNING id INTO v_user_id;
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_invitation.organization_id, v_user_id, v_invitation.role, 'active')
  ON CONFLICT (organization_id, user_id)
  DO UPDATE SET role = EXCLUDED.role, status = 'active', updated_at = now();

  UPDATE public.organization_invitations
  SET status = 'accepted', accepted_at = now(), updated_at = now()
  WHERE id = v_invitation.id;

  RETURN jsonb_build_object('userId', v_user_id, 'organizationId', v_invitation.organization_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_organization_member_role(
  p_organization_id uuid,
  p_user_id uuid,
  p_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.organization_members%ROWTYPE;
  v_admin_count integer;
  v_role text;
BEGIN
  IF p_role NOT IN ('admin', 'staff', 'agent') THEN
    RAISE EXCEPTION 'Rol inválido';
  END IF;

  PERFORM 1 FROM public.organization_members
  WHERE organization_id = p_organization_id
  ORDER BY user_id
  FOR UPDATE;

  SELECT * INTO v_member
  FROM public.organization_members
  WHERE organization_id = p_organization_id AND user_id = p_user_id;
  IF NOT FOUND OR v_member.status <> 'active' THEN
    RETURN NULL;
  END IF;

  IF v_member.role = 'admin' AND p_role <> 'admin' THEN
    SELECT count(*) INTO v_admin_count
    FROM public.organization_members
    WHERE organization_id = p_organization_id AND role = 'admin' AND status = 'active';
    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'La organización debe conservar al menos un administrador';
    END IF;
  END IF;

  UPDATE public.organization_members
  SET role = p_role, updated_at = now()
  WHERE organization_id = p_organization_id AND user_id = p_user_id
  RETURNING role INTO v_role;

  RETURN jsonb_build_object('userId', p_user_id, 'role', v_role, 'status', 'active');
END;
$$;

REVOKE ALL ON FUNCTION public.provision_organization(text, text, text, text, text, uuid, integer, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_organization_invitation(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_organization_member_role(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provision_organization(text, text, text, text, text, uuid, integer, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_organization_member_role(uuid, uuid, text) TO service_role;

ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;
