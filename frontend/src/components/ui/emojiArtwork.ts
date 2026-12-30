const images = import.meta.glob<string>('/node_modules/@twemoji/svg/*.svg', { exhaustive: true, eager: true, import: 'default' });
export function artwork(unicode: string) {
  const glyph = unicode.includes('\u200d') ? unicode : unicode.replace(/\ufe0f/g, '');
  const code = Array.from(glyph, char => char.codePointAt(0)!.toString(16)).join('-');
  return images['/node_modules/@twemoji/svg/' + code + '.svg'];
}
