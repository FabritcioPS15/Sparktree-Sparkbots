export interface ClientImportValues {
  name: string;
  email: string;
  phone: string;
  company: string;
  status: string;
  source: string;
  notes: string;
}

export interface ClientImportRow {
  rowNumber: number;
  values: ClientImportValues;
  error?: string;
  duplicate?: string;
}

export type ClientCsvMapping = Record<keyof ClientImportValues, number>;

const normalizeHeader = (value: string) => value
  .trim()
  .toLocaleLowerCase('es')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]/g, '');

const HEADER_ALIASES: Record<keyof ClientImportValues, string[]> = {
  name: ['nombre', 'name', 'cliente', 'contacto', 'razonsocial'],
  email: ['email', 'correo', 'correoelectronico', 'mail'],
  phone: ['telefono', 'phone', 'tel', 'celular', 'movil'],
  company: ['empresa', 'company', 'organizacion'],
  status: ['estado', 'status'],
  source: ['origen', 'source'],
  notes: ['notas', 'notes', 'observaciones'],
};

const parseCsv = (text: string): string[][] => {
  const input = text.replace(/^\uFEFF/, '');
  const firstLine = input.split(/\r?\n/, 1)[0] || '';
  let commaCount = 0;
  let semicolonCount = 0;
  let quoted = false;
  for (let i = 0; i < firstLine.length; i += 1) {
    if (firstLine[i] === '"') {
      if (quoted && firstLine[i + 1] === '"') i += 1;
      else quoted = !quoted;
    } else if (!quoted && firstLine[i] === ',') commaCount += 1;
    else if (!quoted && firstLine[i] === ';') semicolonCount += 1;
  }
  const delimiter = semicolonCount > commaCount ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  quoted = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && char === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);
  if (quoted) throw new Error('Hay un campo entre comillas que no se cerró correctamente.');
  return rows;
};

const phoneKey = (value: string) => value.replace(/\D/g, '');
const emailKey = (value: string) => value.trim().toLowerCase();

export const getClientCsvHeaders = (text: string) => {
  const headers = parseCsv(text)[0];
  if (!headers?.length) throw new Error('El archivo no tiene una fila de encabezados.');
  return headers;
};

export const getClientCsvRows = (text: string) => parseCsv(text);

export const suggestClientCsvMapping = (headers: string[]): ClientCsvMapping => {
  const normalized = headers.map(normalizeHeader);
  return Object.fromEntries(
    (Object.keys(HEADER_ALIASES) as (keyof ClientImportValues)[]).map((key) => [
      key,
      normalized.findIndex((header) => HEADER_ALIASES[key].includes(header)),
    ]),
  ) as ClientCsvMapping;
};

export const parseClientRows = (rows: string[][], existingClients: any[] = [], mapping?: ClientCsvMapping): ClientImportRow[] => {
  if (rows.length < 2) throw new Error('El archivo debe incluir encabezados y al menos una fila de datos.');
  if (rows.length > 10_001) throw new Error('El archivo supera el límite de 10,000 filas por importación. Divídelo en archivos más pequeños.');

  const columns = mapping || suggestClientCsvMapping(rows[0]);
  if (columns.name < 0) throw new Error('No encontramos una columna de nombre. Usa “Nombre” o “Name” como encabezado.');

  const existingPhones = new Set(existingClients.map((client) => phoneKey(String(client.phone || ''))).filter(Boolean));
  const existingEmails = new Set(existingClients.map((client) => emailKey(String(client.email || ''))).filter(Boolean));
  const filePhones = new Set<string>();
  const fileEmails = new Set<string>();
  const statusAliases: Record<string, string> = {
    lead: 'lead', prospect: 'prospect', prospecto: 'prospect',
    customer: 'customer', cliente: 'customer', churned: 'churned', perdido: 'churned',
  };

  return rows.slice(1).map((cells, index) => ({ cells, index })).filter(({ cells }) => cells.some(cell => String(cell || '').trim() !== '')).map(({ cells, index }) => {
    const get = (key: keyof ClientImportValues) => columns[key] < 0 ? '' : (cells[columns[key]] || '').trim();
    const values: ClientImportValues = {
      name: get('name'),
      email: get('email'),
      phone: get('phone'),
      company: get('company'),
      status: statusAliases[get('status').toLocaleLowerCase('es')] || get('status').toLowerCase() || 'lead',
      source: get('source') || 'csv_import',
      notes: get('notes'),
    };
    const row: ClientImportRow = { rowNumber: index + 2, values };
    const phone = phoneKey(values.phone);
    const email = emailKey(values.email);

    if (!values.name) row.error = 'El nombre es obligatorio.';
    else if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) row.error = 'El correo no tiene un formato válido.';
    else if (!['lead', 'prospect', 'customer', 'churned'].includes(values.status)) row.error = 'Estado inválido. Usa lead, prospect, customer o churned.';
    else if ((phone && existingPhones.has(phone)) || (email && existingEmails.has(email))) row.duplicate = 'Ya existe un cliente con ese teléfono o correo.';
    else if ((phone && filePhones.has(phone)) || (email && fileEmails.has(email))) row.duplicate = 'El teléfono o correo está repetido en el archivo.';

    if (!row.error && !row.duplicate) {
      if (phone) filePhones.add(phone);
      if (email) fileEmails.add(email);
    }
    return row;
  });
};

export const parseClientCsv = (text: string, existingClients: any[] = [], mapping?: ClientCsvMapping): ClientImportRow[] =>
  parseClientRows(parseCsv(text), existingClients, mapping);
