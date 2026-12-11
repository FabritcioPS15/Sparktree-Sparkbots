/**
 * Sanitiza términos de búsqueda para uso seguro en filtros PostgREST
 * (`or()` / `ilike`). Elimina caracteres con significado estructural
 * en esas expresiones y limita la longitud.
 */
export const sanitizeSearchTerm = (raw: unknown): string =>
  String(raw || '')
    .replace(/[%_(),."'\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
