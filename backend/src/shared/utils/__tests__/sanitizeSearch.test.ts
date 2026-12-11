import { sanitizeSearchTerm } from '../sanitizeSearch';

describe('sanitizeSearchTerm', () => {
  it('returns empty string for nullish/empty input', () => {
    expect(sanitizeSearchTerm(undefined)).toBe('');
    expect(sanitizeSearchTerm(null)).toBe('');
    expect(sanitizeSearchTerm('')).toBe('');
    expect(sanitizeSearchTerm('   ')).toBe('');
  });

  it('keeps plain search text intact', () => {
    expect(sanitizeSearchTerm('Juan Pérez')).toBe('Juan Pérez');
    expect(sanitizeSearchTerm('51966957922')).toBe('51966957922');
  });

  it('strips PostgREST/or() structural characters', () => {
    // Characters that could break out of the or() filter or alter ilike
    expect(sanitizeSearchTerm('a,b(c)d')).toBe('a b c d');
    expect(sanitizeSearchTerm('100%_off')).toBe('100 off');
    expect(sanitizeSearchTerm('x" OR 1=1 --')).toBe('x OR 1=1 --');
    expect(sanitizeSearchTerm("q'); DROP TABLE--")).toBe('q ; DROP TABLE--');
  });

  it('collapses whitespace and trims', () => {
    expect(sanitizeSearchTerm('  juan\t\n perez  ')).toBe('juan perez');
  });

  it('caps length at 100 characters', () => {
    expect(sanitizeSearchTerm('a'.repeat(200))).toHaveLength(100);
  });
});
