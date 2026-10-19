import { supabase } from '../../core/config/supabase';

export const CHAT_MEDIA_BUCKET = 'chat-media';

let bucketReady = false;

async function ensureBucket(): Promise<void> {
  if (bucketReady) return;
  try {
    const { error } = await supabase.storage.createBucket(CHAT_MEDIA_BUCKET, {
      public: true,
    });
    if (error && !/already exists|duplicate/i.test(error.message || '')) {
      console.warn('[ChatMedia] Could not create bucket:', error.message);
    }
  } catch (error: any) {
    console.warn('[ChatMedia] Bucket check failed:', error?.message || error);
  } finally {
    bucketReady = true;
  }
}

function extensionFor(contentType: string, filename?: string): string {
  const fromName = filename?.split('.').pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;

  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'application/pdf': 'pdf',
  };

  return map[contentType] || contentType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'bin';
}

/**
 * Sube un archivo recibido por WhatsApp a Supabase Storage y devuelve su URL
 * pública. Si falla, retorna null para que el mensaje igual se guarde.
 */
export async function uploadChatMedia(params: {
  organizationId: string;
  buffer: Buffer;
  contentType?: string;
  filename?: string;
  prefix?: string;
}): Promise<string | null> {
  const { organizationId, buffer, filename, prefix } = params;
  const contentType = params.contentType || 'application/octet-stream';

  if (!buffer || buffer.length === 0) return null;

  try {
    await ensureBucket();

    const ext = extensionFor(contentType, filename);
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const safePrefix = (prefix || 'inbound').replace(/[^a-z0-9_-]/gi, '');
    const filePath = `${organizationId}/${safePrefix}/${unique}.${ext}`;

    const { error } = await supabase.storage
      .from(CHAT_MEDIA_BUCKET)
      .upload(filePath, buffer, { contentType, upsert: false });

    if (error) {
      console.warn('[ChatMedia] Upload failed:', error.message);
      return null;
    }

    const { data } = supabase.storage.from(CHAT_MEDIA_BUCKET).getPublicUrl(filePath);
    return data?.publicUrl || null;
  } catch (error: any) {
    console.warn('[ChatMedia] Upload error:', error?.message || error);
    return null;
  }
}
