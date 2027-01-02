import { ChangeEvent, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Loader } from '../../../components/ui/Loader';
import { LIST_CELL, LIST_HEADER, LIST_SECONDARY } from '../../../components/ui/listStyles';
import api, { getCrmClients } from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { ClientCsvMapping, ClientImportRow, getClientCsvRows, parseClientRows, suggestClientCsvMapping } from '../utils/clientCsvImport';

const CSV_FIELDS: { key: keyof ClientCsvMapping; label: string; required?: boolean }[] = [
  { key: 'name', label: 'Nombre', required: true },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Teléfono' },
  { key: 'company', label: 'Empresa' },
  { key: 'status', label: 'Estado' },
  { key: 'source', label: 'Origen' },
  { key: 'notes', label: 'Notas' },
];

interface ImportFailure {
  rowNumber: number;
  message: string;
}

interface ImportResult {
  created: number;
  failures: ImportFailure[];
}

interface ClientCsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (rows: ClientImportRow[], onProgress: (percent: number) => void) => Promise<ImportResult>;
}

export const ClientCsvImportModal = ({ open, onClose, onImport }: ClientCsvImportModalProps) => {
  const navigate = useNavigate();
  const { organizationId } = useAuth();
  const [rows, setRows] = useState<ClientImportRow[]>([]);
  const [fileRows, setFileRows] = useState<string[][]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ClientCsvMapping>({ name: -1, email: -1, phone: -1, company: -1, status: -1, source: -1, notes: -1 });
  const [fileName, setFileName] = useState('');
  const [fileError, setFileError] = useState('');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ImportResult | null>(null);
  const clientsQuery = useQuery({
    queryKey: queryKeys.crm.clients(organizationId),
    queryFn: async () => {
      const clients: any[] = [];
      let offset = 0;
      while (true) {
        const page = await getCrmClients({ limit: 1000, offset });
        const batch = Array.isArray(page) ? page : [];
        clients.push(...batch);
        if (batch.length < 1000) return clients;
        offset += batch.length;
      }
    },
    enabled: open,
    staleTime: 30_000,
  });

  const readyRows = useMemo(() => rows.filter((row) => !row.error && !row.duplicate), [rows]);
  const invalidCount = rows.length - readyRows.length;

  const handleClose = () => {
    if (importing) return;
    setRows([]);
    setFileRows([]);
    setHeaders([]);
    setMapping({ name: -1, email: -1, phone: -1, company: -1, status: -1, source: -1, notes: -1 });
    setFileName('');
    setFileError('');
    setResult(null);
    setProgress(0);
    onClose();
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setResult(null);
    setRows([]);
    setFileRows([]);
    setHeaders([]);
    setFileError('');
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['csv', 'xls', 'xlsx'].includes(extension || '')) {
      setFileError('Selecciona un archivo CSV, Excel .xls o Excel .xlsx.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFileError('El archivo supera el límite de 10 MB. Divídelo y vuelve a intentarlo.');
      return;
    }
    if (clientsQuery.isError || !clientsQuery.data) {
      setFileError('No se pudo comprobar si ya existen clientes. Reintenta la carga antes de importar.');
      return;
    }
    try {
      let importedRows: string[][];
      if (extension === 'csv') {
        importedRows = getClientCsvRows(await file.text());
      } else {
        const response = await api.post('/conversations/contacts/parse-excel', file, {
          headers: { 'Content-Type': 'application/octet-stream' },
        });
        importedRows = Array.isArray(response.data?.rows) ? response.data.rows : [];
      }
      if (importedRows.length === 0) throw new Error('El archivo no contiene filas para importar.');
      const fileHeaders = importedRows[0].map(value => String(value || ''));
      const suggestedMapping = suggestClientCsvMapping(fileHeaders);
      setFileName(file.name);
      setFileRows(importedRows);
      setHeaders(fileHeaders);
      setMapping(suggestedMapping);
      setRows(parseClientRows(importedRows, clientsQuery.data, suggestedMapping));
    } catch (error: any) {
      setFileError(error?.response?.data?.error || (error instanceof Error ? error.message : 'No se pudo leer el archivo.'));
    }
  };

  const updateMapping = (key: keyof ClientCsvMapping, value: string) => {
    const next = { ...mapping, [key]: value === '' ? -1 : Number(value) };
    setMapping(next);
    try {
      setRows(parseClientRows(fileRows, clientsQuery.data || [], next));
      setFileError('');
    } catch (error) {
      setRows([]);
      setFileError(error instanceof Error ? error.message : 'Revisa el mapeo de columnas.');
    }
  };

  const handleImport = async () => {
    if (readyRows.length === 0 || importing) return;
    setImporting(true);
    setProgress(0);
    try {
      const importResult = await onImport(readyRows, setProgress);
      setProgress(100);
      setResult(importResult);
    } catch {
      setFileError('No se pudo completar la importación. Vuelve a intentarlo.');
    } finally {
      setImporting(false);
    }
  };

  const downloadTemplate = () => {
    const columns = [
      { title: 'Nombre *', width: '230px', color: '#0e7490' },
      { title: 'Email', width: '240px', color: '#2563eb' },
      { title: 'Teléfono', width: '170px', color: '#059669' },
      { title: 'Empresa', width: '220px', color: '#7c3aed' },
      { title: 'Estado', width: '150px', color: '#d97706' },
      { title: 'Origen', width: '170px', color: '#0891b2' },
      { title: 'Notas', width: '330px', color: '#475569' },
    ];
    const rows = Array.from({ length: 28 }, (_, index) => `<tr>${columns.map(() => `<td class="entry ${index % 2 ? 'alternate' : ''}">&nbsp;</td>`).join('')}</tr>`).join('');
    const html = `<!doctype html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><style>
      body{font-family:Calibri,Arial,sans-serif;color:#172033}table{border-collapse:collapse;table-layout:fixed}td{mso-number-format:"\\@"} .title{background:#102a43;color:#fff;font-size:18pt;font-weight:bold;height:42px;padding:12px 16px}.subtitle{background:#eaf2f8;color:#334e68;font-size:11pt;height:32px;padding:8px 16px}.guide{background:#f8fafc;color:#526477;font-size:10pt;height:28px;padding:7px 12px}.header{color:#fff;font-weight:bold;font-size:11pt;height:34px;padding:8px 10px;border:1px solid #fff}.entry{height:27px;padding:5px 9px;border:1px solid #dbe4ee;background:#fff}.alternate{background:#f5f8fc}
      </style></head><body><table><colgroup>${columns.map(column => `<col style="width:${column.width}">`).join('')}</colgroup><tr><td class="title" colspan="7">PLANTILLA DE CLIENTES · CRM</td></tr><tr><td class="subtitle" colspan="7">Completa una fila por cliente. El nombre es obligatorio; los demás campos son opcionales.</td></tr><tr><td class="guide" colspan="7">Estado permitido: lead, prospect, customer o churned · Puedes dejar vacías las filas que no uses.</td></tr><tr>${columns.map(column => `<td class="header" style="background:${column.color}">${column.title}</td>`).join('')}</tr>${rows}</table></body></html>`;
    const blob = new Blob(['\uFEFF', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'plantilla-clientes.xls';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Importar clientes al CRM"
      subtitle="Carga un archivo CSV o Excel, revisa los datos y confirma los clientes antes de importarlos."
      size="full"
      loading={importing}
      icon={<div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-500/10 text-accent-600"><FileSpreadsheet className="h-5 w-5" /></div>}
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={handleClose} disabled={importing}>Cerrar</Button>
          <Button variant="primary" onClick={handleImport} disabled={importing || readyRows.length === 0 || !!result}>
            {importing ? <><Loader size="xs" className="mr-2" /> Importando {progress}%</> : result ? 'Importación finalizada' : `Importar ${readyRows.length} clientes`}
          </Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Selecciona un archivo CSV o Excel</p>
            <p className="mt-1 text-xs text-slate-500">Formatos .csv, .xls y .xlsx. Se reconocen Nombre, Email, Teléfono, Empresa, Estado, Origen y Notas. Máximo 10 MB y 10,000 filas.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={downloadTemplate} leftIcon={<Download className="h-4 w-4" />}>Plantilla Excel</Button>
            <label className={`inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 focus-within:outline-none focus-within:ring-2 focus-within:ring-accent-500 focus-within:ring-offset-2 dark:bg-white dark:text-slate-900 ${importing || clientsQuery.isFetching ? 'pointer-events-none opacity-50' : ''}`}>
              <Upload className="h-4 w-4" /> Elegir archivo
              <input type="file" accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={handleFile} disabled={importing || clientsQuery.isFetching} />
            </label>
          </div>
        </div>

        {clientsQuery.isLoading && <p className="flex items-center gap-2 text-xs text-slate-500"><Loader size="xs" /> Revisando clientes existentes…</p>}
        {clientsQuery.isError && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
            <span>No se pudo revisar duplicados existentes.</span>
            <button type="button" className="font-bold underline" onClick={() => { void clientsQuery.refetch(); }}>Reintentar</button>
          </div>
        )}
        {fileName && <p className="text-xs text-slate-500">Archivo: <span className="font-semibold text-slate-700 dark:text-slate-200">{fileName}</span></p>}
        {fileError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{fileError}</p>}

        {headers.length > 0 && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-2 lg:grid-cols-3">
            {CSV_FIELDS.map((field) => (
              <label key={field.key} className="space-y-1">
                <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">{field.label}{field.required ? ' *' : ''}</span>
                <select
                  value={mapping[field.key] < 0 ? '' : mapping[field.key]}
                  onChange={(event) => updateMapping(field.key, event.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-accent-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="">No importar</option>
                  {headers.map((header, index) => <option key={`${index}-${header}`} value={index}>{header || `Columna ${index + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}

        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              <span><strong className="text-slate-900 dark:text-white">{rows.length}</strong> filas revisadas</span>
              <span><strong className="text-emerald-600">{readyRows.length}</strong> listas para importar</span>
              {invalidCount > 0 && <span><strong className="text-amber-600">{invalidCount}</strong> omitidas por error o duplicado</span>}
            </div>
            <div className="max-h-[42vh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full min-w-[760px] text-left">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                  <tr className={LIST_HEADER}><th className="px-3 py-2">Fila</th><th className="px-3 py-2">Nombre</th><th className="px-3 py-2">Contacto</th><th className="px-3 py-2">Empresa</th><th className="px-3 py-2">Estado</th><th className="px-3 py-2">Validación</th></tr>
                </thead>
                <tbody>
                  {rows.slice(0, 100).map((row) => {
                    const issue = row.error || row.duplicate;
                    return (
                      <tr key={row.rowNumber} className="border-t border-slate-100 dark:border-slate-800">
                        <td className={`px-3 py-2 ${LIST_SECONDARY}`}>{row.rowNumber}</td>
                        <td className={`px-3 py-2 ${LIST_CELL} font-semibold`}>{row.values.name || '—'}</td>
                        <td className={`px-3 py-2 ${LIST_CELL}`}>{row.values.email || row.values.phone || '—'}</td>
                        <td className={`px-3 py-2 ${LIST_CELL}`}>{row.values.company || '—'}</td>
                        <td className={`px-3 py-2 ${LIST_CELL}`}>{row.values.status}</td>
                        <td className={`px-3 py-2 ${LIST_CELL} ${issue ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                          {issue ? <span className="inline-flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{issue}</span> : 'Lista'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length > 100 && <p className="border-t border-slate-200 p-2 text-center text-xs text-slate-500">Vista previa limitada a 100 filas; se procesarán todas las filas válidas.</p>}
            </div>
          </>
        )}

        {result && (
          <div role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-700 dark:bg-slate-800/50">
            <p className="font-semibold text-slate-900 dark:text-white">Se crearon {result.created} clientes.</p>
            {result.failures.length > 0 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">{result.failures.length} filas no se importaron. {result.failures.slice(0, 4).map((failure) => `Fila ${failure.rowNumber}: ${failure.message}`).join(' · ')}</p>}
            {result.created > 0 && result.failures.length > 0 && <p className="mt-2 text-xs text-slate-500">Las filas creadas se conservaron; vuelve a cargar solo las filas fallidas si quieres reintentarlas.</p>}
            {result.created > 0 && <button type="button" onClick={() => { handleClose(); navigate('/crm'); }} className="mt-3 text-xs font-bold text-accent-700 underline underline-offset-2 dark:text-accent-300">Abrir registros del CRM</button>}
          </div>
        )}
      </div>
    </Modal>
  );
};
