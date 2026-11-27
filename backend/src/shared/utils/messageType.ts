const DB_MESSAGE_TYPES = new Set([
  'text',
  'image',
  'audio',
  'video',
  'document',
  'location',
  'contact',
]);

/**
 * Normaliza el tipo de mensaje a un valor aceptado por el CHECK constraint de
 * public.messages.type. Los tipos internos del motor de flujos ('media',
 * 'interactive', 'capture', etc.) no existen en la base de datos y hacían que
 * el INSERT fallara, perdiéndose el mensaje.
 */
export function normalizeMessageType(
  type?: string | null,
  mediaType?: string | null
): string {
  const normalizedType = (type || '').toLowerCase();

  // Los stickers se guardan como 'image' (con mimetype image/webp) porque el
  // CHECK de messages.type no incluye 'sticker'.
  if (normalizedType === 'sticker') return 'image';

  if (DB_MESSAGE_TYPES.has(normalizedType)) return normalizedType;

  if (normalizedType === 'media' || normalizedType === 'interactive') {
    const normalizedMedia = (mediaType || '').toLowerCase();
    if (normalizedMedia === 'sticker') return 'image';
    if (DB_MESSAGE_TYPES.has(normalizedMedia)) return normalizedMedia;
    return normalizedType === 'interactive' ? 'text' : 'document';
  }

  return 'text';
}
