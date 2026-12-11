// Trunca texto respetando grafemas (emoji, ZWJ, acentos) y el límite de
// unidades UTF-16 que imponen las APIs de mensajería (Meta/Baileys).
// `.substring()` corta a mitad de emoji (ej. "👨‍💻" ocupa 5 unidades UTF-16)
// y parte palabras a la mitad; aquí se retrocede al límite de grafema.

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

export function graphemes(text: string): string[] {
  if (segmenter) return Array.from(segmenter.segment(text), (s) => s.segment);
  // Fallback: puntos de código (no agrupa secuencias ZWJ, pero no parte surrogates)
  return Array.from(text);
}

/**
 * Devuelve `text` recortado para que su longitud UTF-16 (`.length`) no
 * supere `maxLength`, cortando siempre en un límite de grafema.
 */
export function truncateGraphemes(text: string, maxLength: number): string {
  if (!text || text.length <= maxLength) return text;

  let result = '';
  let units = 0;
  for (const g of graphemes(text)) {
    if (units + g.length > maxLength) break;
    result += g;
    units += g.length;
  }
  return result;
}
