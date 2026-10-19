-- Bucket para archivos (imágenes, videos, audios y documentos) recibidos por
-- WhatsApp. El backend también intenta crearlo automáticamente al subir el
-- primer archivo, pero este script deja el bucket listo en producción.
INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-media', 'chat-media', true)
ON CONFLICT (id) DO NOTHING;

-- Acelera la búsqueda de mensajes al procesar "eliminar para todos".
CREATE INDEX IF NOT EXISTS idx_messages_whatsapp_message_id
  ON public.messages (whatsapp_message_id);
