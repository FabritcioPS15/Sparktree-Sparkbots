export type ChatSticker = {
  id: string;
  url: string;
  name: string;
  createdAt: number;
};

const STICKERS_STORAGE_KEY = 'sparkbot_stickers';
const RECENT_EMOJIS_STORAGE_KEY = 'sparkbot_recent_emojis';

export const MAX_STICKERS = 60;
export const MAX_RECENT_EMOJIS = 24;

const STICKER_SIZE = 512;
// Meta acepta stickers de hasta 100 KB; el base64 añade ~33 %.
const MAX_DATA_URL_LENGTH = 136_000;
const WEBP_QUALITIES = [0.92, 0.85, 0.75, 0.65, 0.55];

const VALID_STICKER = (value: any): value is ChatSticker =>
  !!value && typeof value.url === 'string' && value.url.startsWith('data:image/');

export function loadStickers(): ChatSticker[] {
  try {
    const raw = localStorage.getItem(STICKERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(VALID_STICKER).slice(0, MAX_STICKERS);
  } catch {
    return [];
  }
}

export function persistStickers(stickers: ChatSticker[]): void {
  try {
    localStorage.setItem(STICKERS_STORAGE_KEY, JSON.stringify(stickers));
  } catch {
    // cuota llena o almacenamiento no disponible
  }
}

export function loadRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_EMOJIS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e: any) => typeof e === 'string').slice(0, MAX_RECENT_EMOJIS);
  } catch {
    return [];
  }
}

export function persistRecentEmojis(emojis: string[]): void {
  try {
    localStorage.setItem(RECENT_EMOJIS_STORAGE_KEY, JSON.stringify(emojis));
  } catch {
    // cuota llena o almacenamiento no disponible
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    img.src = src;
  });
}

/**
 * Convierte cualquier imagen en un sticker WebP cuadrado (512x512, fondo
 * transparente). Se re-codifica para normalizar stickers recibidos y para
 * que Cloud API acepte el archivo (exige `image/webp` y <= 100 KB).
 */
export async function sourceToStickerDataUrl(source: Blob | string): Promise<string> {
  const objectUrl = typeof source === 'string' ? null : URL.createObjectURL(source);
  try {
    const img = await loadImage(objectUrl || (source as string));
    const naturalWidth = img.naturalWidth || STICKER_SIZE;
    const naturalHeight = img.naturalHeight || STICKER_SIZE;
    if (!naturalWidth || !naturalHeight) throw new Error('La imagen no tiene contenido.');

    const canvas = document.createElement('canvas');
    canvas.width = STICKER_SIZE;
    canvas.height = STICKER_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar la imagen.');

    const scale = Math.min(STICKER_SIZE / naturalWidth, STICKER_SIZE / naturalHeight);
    const drawWidth = Math.max(1, Math.round(naturalWidth * scale));
    const drawHeight = Math.max(1, Math.round(naturalHeight * scale));
    ctx.drawImage(img, (STICKER_SIZE - drawWidth) / 2, (STICKER_SIZE - drawHeight) / 2, drawWidth, drawHeight);

    let fallback: string | null = null;
    for (const quality of WEBP_QUALITIES) {
      const dataUrl = canvas.toDataURL('image/webp', quality);
      if (!dataUrl.startsWith('data:image/webp')) {
        throw new Error('Tu navegador no puede crear stickers en formato WebP.');
      }
      if (dataUrl.length <= MAX_DATA_URL_LENGTH) return dataUrl;
      fallback = dataUrl;
    }

    throw new Error('La imagen es demasiado grande para usarla como sticker (máx. 100 KB).');
  } catch (error: any) {
    if (error?.name === 'SecurityError') {
      throw new Error('La imagen no permite convertirse en sticker.');
    }
    throw error;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

const stickerId = () => `stk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export async function fileToSticker(file: File): Promise<ChatSticker> {
  const url = await sourceToStickerDataUrl(file);
  const name = file.name.replace(/\.[^.]+$/, '').trim() || 'Sticker';
  return { id: stickerId(), url, name, createdAt: Date.now() };
}

export async function urlToSticker(url: string, name = 'Sticker'): Promise<ChatSticker> {
  const dataUrl = await sourceToStickerDataUrl(url);
  return { id: stickerId(), url: dataUrl, name, createdAt: Date.now() };
}
