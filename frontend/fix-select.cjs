// Uso: node fix-select.cjs <archivo> <markerUniqueString> <reemplazoFile>
// Reemplaza el bloque <select>...</select> que contiene markerUniqueString por el contenido de reemplazoFile.
const fs = require('fs');
const [file, marker, replFile] = process.argv.slice(2);
const lines = fs.readFileSync(file, 'utf8').split('\n');
const mIdx = lines.findIndex(l => l.includes(marker));
if (mIdx < 0) { console.error('marker no encontrado'); process.exit(1); }
let s = mIdx;
while (s >= 0 && !lines[s].includes('<select')) s--;
let e = mIdx;
while (e < lines.length && !lines[e].includes('</select>')) e++;
if (s < 0 || e >= lines.length) { console.error('bloque no encontrado', s, e); process.exit(1); }
console.log(file, '-> reemplazando lineas', s + 1, 'a', e + 1);
const repl = fs.readFileSync(replFile, 'utf8').replace(/\n$/, '').split('\n');
lines.splice(s, e - s + 1, ...repl);
fs.writeFileSync(file, lines.join('\n'));
console.log('done');
