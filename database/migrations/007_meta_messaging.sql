CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_contact_identity
  ON public.contacts (organization_id, platform_type, platform_user_id)
  WHERE platform_type IN ('instagram', 'facebook_messenger')
    AND platform_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_message_provider_id
  ON public.messages (organization_id, platform_message_id)
  WHERE platform_message_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_instagram_config_connection
  ON public.instagram_configs (platform_connection_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_facebook_messenger_config_connection
  ON public.facebook_messenger_configs (platform_connection_id);
