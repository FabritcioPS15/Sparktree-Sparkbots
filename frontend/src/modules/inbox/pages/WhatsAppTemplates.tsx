import { useState, useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  RefreshCw, Plus, Trash2, CheckCircle2, Clock, XCircle, AlertTriangle,
  Copy, Cloud, ExternalLink, Eye, FileText, Pencil, Key, Smartphone,
  ChevronDown, Globe, MessageSquare, X, AlertCircle, Shield,
  Megaphone, Wrench, ShieldCheck, ListFilter
} from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { Modal } from '../../../components/ui/Modal';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { Loader } from '../../../components/ui/Loader';
import { SearchBar } from '../../../components/ui/SearchBar';
import { Dropdown } from '../../../components/ui/Dropdown';
import { ViewToggle, ViewMode } from '../../../components/ui/ViewToggle';
import { DataTable, Column } from '../../../components/ui/DataTable';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { cn } from '../../../utils/cn';
import { useNotifications } from '../../../contexts/NotificationContext';
import api, {
  getConnectionTemplates,
  createConnectionTemplate,
  updateConnectionTemplate,
  deleteConnectionTemplate,
  createWhatsAppCloudConnection,
  updateConnectionWabaId,
} from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';

// ─── Types ────────────────────────────────────────────────────────────────────

interface MetaTemplate {
  id: string;
  name: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'DISABLED' | 'PAUSED';
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  language: string;
  components: MetaComponent[];
  rejected_reason?: string;
  quality_score?: { score: string; date: string };
}

interface MetaComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  text?: string;
  buttons?: MetaButton[];
  example?: any;
}

interface MetaButton {
  type: 'QUICK_REPLY' | 'PHONE_NUMBER' | 'URL';
  text: string;
  phone_number?: string;
  url?: string;
}

interface CloudConnection {
  id: string;
  display_name: string;
  status: string;
  platform_account_id?: string;
  config?: {
    phone_number_id?: string;
    waba_id?: string;
    phone_number?: string;
  };
}

// ─── Meta Template Validator ──────────────────────────────────────────────────

interface ValidationCheck {
  id: string;
  label: string;
  level: 'ok' | 'error' | 'warning';
  detail?: string;
}

const extractVariables = (text: string) =>
  [...text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m => m[1].trim());

function validateMetaTemplate(input: {
  name: string;
  headerText?: string;
  bodyText: string;
  footerText?: string;
  buttons: MetaButton[];
}): { valid: boolean; checks: ValidationCheck[]; paramMode: 'named' | 'positional' | 'none' } {
  const checks: ValidationCheck[] = [];
  const name = input.name.trim();
  const header = (input.headerText || '').trim();
  const body = input.bodyText.trim();
  const footer = (input.footerText || '').trim();

  // 1. Nombre
  if (!name) {
    checks.push({ id: 'name', label: 'Nombre del template', level: 'error', detail: 'El nombre es obligatorio.' });
  } else if (!/^[a-z0-9_]+$/.test(name)) {
    checks.push({ id: 'name', label: 'Nombre del template', level: 'error', detail: 'Solo minúsculas, números y guiones bajos (_).' });
  } else if (name.length > 512) {
    checks.push({ id: 'name', label: 'Nombre del template', level: 'error', detail: 'Máximo 512 caracteres.' });
  } else {
    checks.push({ id: 'name', label: 'Nombre válido (minúsculas y guión bajo)', level: 'ok' });
  }

  // 2. Body
  if (!body) {
    checks.push({ id: 'body', label: 'Cuerpo del mensaje', level: 'error', detail: 'El cuerpo del mensaje es obligatorio.' });
  } else if (body.length > 1024) {
    checks.push({ id: 'body', label: 'Cuerpo del mensaje', level: 'error', detail: `Excede el límite de Meta (${body.length}/1024 caracteres).` });
  } else if (/^\{\{[^{}]+\}\}/.test(body) || /\{\{[^{}]+\}\}$/.test(body)) {
    checks.push({ id: 'body', label: 'Posición de variables en el cuerpo', level: 'error', detail: 'Meta rechaza plantillas cuyo cuerpo empiece o termine directamente con una variable.' });
  } else {
    checks.push({ id: 'body', label: `Cuerpo válido (${body.length}/1024 caracteres)`, level: 'ok' });
  }

  // 3. Variables
  const headerVars = extractVariables(header);
  const bodyVars = extractVariables(body);
  const allVars = [...headerVars, ...bodyVars];
  let paramMode: 'named' | 'positional' | 'none' = 'none';

  if (allVars.length > 0) {
    const areNumeric = allVars.every(v => /^\d+$/.test(v));
    const areNamed = allVars.every(v => /^[a-z][a-z0-9_]*$/.test(v));

    if (!areNumeric && !areNamed) {
      checks.push({
        id: 'vars',
        label: 'Formato de variables',
        level: 'error',
        detail: 'No mezcles variables numéricas ({{1}}) con nombradas ({{nombre}}), ni uses espacios o mayúsculas.',
      });
    } else if (areNumeric) {
      paramMode = 'positional';
      const nums = [...new Set(allVars.map(Number))].sort((a, b) => a - b);
      const isSequential = nums[0] === 1 && nums.every((n, i) => n === i + 1);
      if (!isSequential) {
        checks.push({ id: 'vars', label: 'Variables posicionales', level: 'error', detail: 'Las variables numéricas deben ser secuenciales empezando en {{1}}, {{2}}...' });
      } else {
        checks.push({ id: 'vars', label: `${nums.length} variable(s) posicional(es) válida(s)`, level: 'ok' });
      }
    } else {
      paramMode = 'named';
      if (new Set(allVars).size !== allVars.length) {
        checks.push({ id: 'vars', label: 'Variables nombradas', level: 'error', detail: 'Cada variable nombrada debe ser única.' });
      } else {
        checks.push({ id: 'vars', label: `${allVars.length} variable(s) nombrada(s) válida(s)`, level: 'ok' });
      }
    }
  } else {
    checks.push({ id: 'vars', label: 'Sin variables dinámicas (texto fijo)', level: 'ok' });
  }

  // 4. Header
  if (header.length > 60) {
    checks.push({ id: 'header', label: 'Header de texto', level: 'error', detail: `Máximo 60 caracteres (${header.length}/60).` });
  } else if (headerVars.length > 1) {
    checks.push({ id: 'header', label: 'Variables en Header', level: 'error', detail: 'Meta solo permite máximo 1 variable en el Header.' });
  } else if (header) {
    checks.push({ id: 'header', label: `Header válido (${header.length}/60 caracteres)`, level: 'ok' });
  }

  // 5. Footer
  if (footer.length > 60) {
    checks.push({ id: 'footer', label: 'Footer', level: 'error', detail: `Máximo 60 caracteres (${footer.length}/60).` });
  } else if (extractVariables(footer).length > 0) {
    checks.push({ id: 'footer', label: 'Variables en Footer', level: 'error', detail: 'Meta no permite variables {{...}} en el Footer.' });
  } else if (footer) {
    checks.push({ id: 'footer', label: `Footer válido (${footer.length}/60 caracteres)`, level: 'ok' });
  }

  // 6. Botones
  if (input.buttons.length > 3) {
    checks.push({ id: 'buttons', label: 'Límite de botones', level: 'error', detail: 'Máximo 3 botones por plantilla.' });
  } else if (input.buttons.length > 0) {
    const emptyBtn = input.buttons.find(b => !b.text.trim());
    const longBtn = input.buttons.find(b => b.text.trim().length > 25);
    const badUrl = input.buttons.find(b => b.type === 'URL' && !/^https?:\/\/.+/i.test((b.url || '').trim()));
    const badPhone = input.buttons.find(b => b.type === 'PHONE_NUMBER' && !/^\+?\d{7,15}$/.test((b.phone_number || '').replace(/[\s-]/g, '')));
    if (emptyBtn) {
      checks.push({ id: 'buttons', label: 'Texto de botones', level: 'error', detail: 'Todos los botones deben tener texto.' });
    } else if (longBtn) {
      checks.push({ id: 'buttons', label: 'Longitud de botones', level: 'error', detail: 'El texto de cada botón no debe superar 25 caracteres.' });
    } else if (badUrl) {
      checks.push({ id: 'buttons', label: 'URL del botón', level: 'error', detail: 'La URL del botón debe empezar por https:// o http://.' });
    } else if (badPhone) {
      checks.push({ id: 'buttons', label: 'Teléfono del botón', level: 'error', detail: 'Ingresa un teléfono válido con código de país (ej. +51999888777).' });
    } else {
      checks.push({ id: 'buttons', label: `${input.buttons.length} botón(es) válido(s)`, level: 'ok' });
    }
  }

  const valid = !checks.some(c => c.level === 'error');
  return { valid, checks, paramMode };
}

// ─── Status Config ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, {
  label: string; icon: any; className: string; pulse?: boolean; description: string;
}> = {
  APPROVED: {
    label: 'Aprobado', icon: CheckCircle2,
    className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    description: 'Listo para usar en campañas',
  },
  PENDING: {
    label: 'Pendiente', icon: Clock,
    className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    pulse: true,
    description: 'Esperando aprobación de Meta (24-48h)',
  },
  REJECTED: {
    label: 'Rechazado', icon: XCircle,
    className: 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20',
    description: 'Meta rechazó este template',
  },
  DISABLED: {
    label: 'Deshabilitado', icon: AlertTriangle,
    className: 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border border-slate-500/20',
    description: 'Template deshabilitado por Meta',
  },
  PAUSED: {
    label: 'Pausado', icon: AlertTriangle,
    className: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20',
    description: 'Template pausado temporalmente',
  },
};

const CATEGORY_CONFIG: Record<string, { label: string; className: string }> = {
  MARKETING: { label: 'Marketing', className: 'bg-purple-500/10 text-purple-600 dark:text-purple-400' },
  UTILITY: { label: 'Utilidad', className: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
  AUTHENTICATION: { label: 'Autenticación', className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
};

const LANGUAGE_LABELS: Record<string, string> = {
  es: 'Español', es_MX: 'Español (MX)', es_AR: 'Español (AR)',
  en_US: 'Inglés (US)', en_GB: 'Inglés (UK)',
  pt_BR: 'Portugués (BR)', pt_PT: 'Portugués',
  fr: 'Francés', de: 'Alemán', it: 'Italiano',
};

// ─── WhatsApp Preview ─────────────────────────────────────────────────────────

const WhatsAppPreview = ({
  header, body, footer, buttons,
}: { header?: string; body: string; footer?: string; buttons?: MetaButton[] }) => {
  const now = new Date();
  const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

  return (
    <div className="flex justify-center">
      <div className="w-full max-w-[280px] bg-[#e5ddd5] dark:bg-[#0a1628] rounded-2xl p-3 shadow-xl">
        <div className="bg-[#128C7E] rounded-xl p-2.5 mb-2 flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
            <MessageSquare className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-white text-xs font-bold">Tu empresa</p>
            <p className="text-white/70 text-[10px]">Business Account</p>
          </div>
        </div>
        <div className="bg-white dark:bg-[#1f2937] rounded-xl p-3 shadow-sm relative">
          <div className="absolute -left-2 top-3 w-0 h-0 border-t-[6px] border-t-transparent border-r-[8px] border-r-white dark:border-r-[#1f2937] border-b-[6px] border-b-transparent" />
          {header && (
            <p className="text-[11px] font-black text-slate-900 dark:text-white mb-1.5 leading-snug">{header}</p>
          )}
          <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
            {body || <span className="text-slate-400 italic">Escribe el cuerpo del mensaje...</span>}
          </p>
          {footer && (
            <p className="text-[10px] text-slate-400 mt-1.5 leading-snug">{footer}</p>
          )}
          <p className="text-right text-[9px] text-slate-400 mt-1">{timeStr} ✓✓</p>
        </div>
        {buttons && buttons.length > 0 && (
          <div className="mt-1 space-y-1">
            {buttons.map((btn, i) => (
              <div key={i} className="bg-white dark:bg-[#1f2937] rounded-xl px-3 py-2 text-center shadow-sm">
                <span className="text-[11px] font-bold text-[#128C7E]">{btn.text || `Botón ${i + 1}`}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Template Form Modal (Crear / Editar + Validar) ──────────────────────────

const TemplateFormModal = ({
  open, onClose, connectionId, editingTemplate, onSaved,
}: {
  open: boolean;
  onClose: () => void;
  connectionId: string;
  editingTemplate?: MetaTemplate | null;
  onSaved: () => void;
}) => {
  const { addNotification } = useNotifications();
  const isEditing = Boolean(editingTemplate);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'edit' | 'preview' | 'validate'>('edit');

  const [form, setForm] = useState({
    name: '',
    category: 'MARKETING',
    language: 'es',
    headerText: '',
    bodyText: '',
    footerText: '',
  });
  const [buttons, setButtons] = useState<MetaButton[]>([]);

  useEffect(() => {
    if (editingTemplate) {
      const h = editingTemplate.components.find(c => c.type === 'HEADER')?.text || '';
      const b = editingTemplate.components.find(c => c.type === 'BODY')?.text || '';
      const f = editingTemplate.components.find(c => c.type === 'FOOTER')?.text || '';
      const btns = editingTemplate.components.find(c => c.type === 'BUTTONS')?.buttons || [];
      setForm({
        name: editingTemplate.name,
        category: editingTemplate.category,
        language: editingTemplate.language,
        headerText: h,
        bodyText: b,
        footerText: f,
      });
      setButtons(btns.map(btn => ({ ...btn })));
    } else {
      setForm({ name: '', category: 'MARKETING', language: 'es', headerText: '', bodyText: '', footerText: '' });
      setButtons([]);
    }
    setActiveTab('edit');
  }, [editingTemplate, open]);

  const setField = (key: string, val: string) => setForm(prev => ({ ...prev, [key]: val }));

  const addButton = () => {
    if (buttons.length >= 3) return;
    setButtons(prev => [...prev, { type: 'QUICK_REPLY', text: '' }]);
  };
  const removeButton = (i: number) => setButtons(prev => prev.filter((_, idx) => idx !== i));
  const updateButton = (i: number, key: string, val: string) => {
    setButtons(prev => prev.map((b, idx) => idx === i ? { ...b, [key]: val } : b));
  };

  const validation = useMemo(() => validateMetaTemplate({
    name: form.name,
    headerText: form.headerText,
    bodyText: form.bodyText,
    footerText: form.footerText,
    buttons,
  }), [form.name, form.headerText, form.bodyText, form.footerText, buttons]);

  const buildComponents = () => {
    const comps: any[] = [];
    if (form.headerText.trim()) {
      const headerComp: any = { type: 'HEADER', format: 'TEXT', text: form.headerText.trim() };
      const headerVars = extractVariables(form.headerText);
      if (headerVars.length > 0) {
        headerComp.example = validation.paramMode === 'positional'
          ? { header_text: headerVars.map(v => `Ejemplo ${v}`) }
          : { header_text_named_params: headerVars.map(v => ({ param_name: v, example: `[${v}]` })) };
      }
      comps.push(headerComp);
    }
    const bodyComp: any = { type: 'BODY', text: form.bodyText.trim() };
    const bodyVars = extractVariables(form.bodyText);
    if (bodyVars.length > 0) {
      bodyComp.example = validation.paramMode === 'positional'
        ? { body_text: [bodyVars.map(v => `Ejemplo ${v}`)] }
        : { body_text_named_params: bodyVars.map(v => ({ param_name: v, example: `[${v}]` })) };
    }
    comps.push(bodyComp);
    if (form.footerText.trim()) comps.push({ type: 'FOOTER', text: form.footerText.trim() });
    if (buttons.length > 0) {
      comps.push({
        type: 'BUTTONS',
        buttons: buttons.map(b => ({
          type: b.type,
          text: b.text.trim(),
          ...(b.type === 'PHONE_NUMBER' ? { phone_number: b.phone_number?.trim() } : {}),
          ...(b.type === 'URL' ? { url: b.url?.trim() } : {}),
        })),
      });
    }
    return comps;
  };

  const handleSubmit = async () => {
    if (!validation.valid) {
      setActiveTab('validate');
      const firstErr = validation.checks.find(c => c.level === 'error');
      return addNotification({
        type: 'error',
        title: firstErr?.label || 'Validación fallida',
        message: firstErr?.detail || 'Corrige los errores antes de enviar a Meta.',
      });
    }

    setSaving(true);
    try {
      const components = buildComponents();
      if (isEditing && editingTemplate) {
        await updateConnectionTemplate(connectionId, editingTemplate.id, {
          category: form.category,
          components,
        });
        addNotification({
          type: 'success',
          title: '¡Template actualizado!',
          message: 'Los cambios se enviaron a Meta para revisión.',
        });
      } else {
        await createConnectionTemplate(connectionId, {
          name: form.name.trim(),
          category: form.category,
          language: form.language,
          ...(validation.paramMode === 'named' ? { parameter_format: 'named' } : {}),
          components,
        });
        addNotification({
          type: 'success',
          title: '¡Template enviado!',
          message: 'Meta revisará el template. Puede tardar 24-48 horas.',
        });
      }
      onSaved();
      onClose();
    } catch (err: any) {
      addNotification({ type: 'error', title: 'Error de Meta', message: err?.response?.data?.error || err.message });
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const errorCount = validation.checks.filter(c => c.level === 'error').length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Editar Template: ${editingTemplate?.name}` : 'Nuevo Template de WhatsApp'}
      icon={<Cloud className="w-5 h-5 text-emerald-500" />}
      footer={
        <div className="flex items-center justify-between gap-2">
          <button onClick={onClose} disabled={saving} className="px-4 h-10 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 transition-all">
            Cancelar
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('validate')}
              className={cn(
                'flex items-center gap-1.5 px-3.5 h-10 rounded-xl text-xs font-bold border transition-all',
                validation.valid
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
              )}
            >
              {validation.valid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              {validation.valid ? 'Válido' : `${errorCount} error(es)`}
            </button>
            <button onClick={handleSubmit} disabled={saving} className="flex items-center gap-2 px-5 h-10 rounded-xl text-sm font-bold bg-emerald-500 text-white hover:bg-emerald-600 transition-all disabled:opacity-40">
              {saving ? <Loader size="xs" /> : <Cloud className="w-4 h-4" />}
              {isEditing ? 'Guardar en Meta' : 'Enviar a Meta'}
            </button>
          </div>
        </div>
      }
    >
      {/* Tabs */}
      <div className="flex rounded-xl bg-slate-100 dark:bg-white/5 p-1 mb-5">
        {([
          { id: 'edit', label: 'Editar' },
          { id: 'preview', label: 'Vista previa' },
          { id: 'validate', label: `Validar${errorCount > 0 ? ` (${errorCount})` : ''}` },
        ] as const).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${activeTab === tab.id ? 'bg-white dark:bg-white/10 shadow text-slate-900 dark:text-white' : 'text-slate-500'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'preview' ? (
        <div className="py-2">
          <WhatsAppPreview
            header={form.headerText || undefined}
            body={form.bodyText || 'Escribe el cuerpo del mensaje...'}
            footer={form.footerText || undefined}
            buttons={buttons.length > 0 ? buttons : undefined}
          />
        </div>
      ) : activeTab === 'validate' ? (
        <div className="space-y-2.5 py-1">
          <div className={cn(
            'p-3.5 rounded-xl border flex items-center gap-3',
            validation.valid
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-300'
          )}>
            {validation.valid ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <XCircle className="w-5 h-5 shrink-0" />}
            <div>
              <p className="text-xs font-bold">
                {validation.valid ? 'Plantilla lista para enviarse a Meta' : 'Se detectaron problemas con las reglas de Meta'}
              </p>
              <p className="text-[11px] opacity-80">
                {validation.valid ? 'Cumple el formato de nombre, límites de caracteres, variables y botones.' : 'Revisa los puntos marcados en rojo antes de guardar.'}
              </p>
            </div>
          </div>
          {validation.checks.map(check => (
            <div key={check.id} className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50/70 dark:bg-white/[0.02]">
              {check.level === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{check.label}</p>
                {check.detail && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{check.detail}</p>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Nombre del template <span className="text-red-400">*</span>
            </label>
            <input
              value={form.name}
              disabled={isEditing}
              onChange={e => setField('name', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
              placeholder="ej. bienvenida_nuevo_cliente"
              className="w-full mt-1.5 px-4 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-emerald-500/50 focus:ring-4 focus:ring-emerald-500/5 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60 disabled:opacity-60"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              {isEditing ? 'Meta no permite cambiar el nombre ni el idioma de una plantilla existente.' : 'Solo minúsculas, números y guión bajo. Sin espacios.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Categoría</label>
              <select value={form.category} onChange={e => setField('category', e.target.value)} className="w-full mt-1.5 px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white">
                <option value="MARKETING">Marketing</option>
                <option value="UTILITY">Utilidad</option>
                <option value="AUTHENTICATION">Autenticación</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Idioma</label>
              <select value={form.language} disabled={isEditing} onChange={e => setField('language', e.target.value)} className="w-full mt-1.5 px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white disabled:opacity-60">
                {Object.entries(LANGUAGE_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>{label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Header <span className="text-slate-400 font-normal normal-case">(opcional, máx. 60)</span></label>
            <input value={form.headerText} onChange={e => setField('headerText', e.target.value)} placeholder="Título en negrita del mensaje" className="w-full mt-1.5 px-4 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-emerald-500/50 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Cuerpo del mensaje <span className="text-red-400">*</span></label>
            <textarea value={form.bodyText} onChange={e => setField('bodyText', e.target.value)} rows={5} placeholder={'Hola {{nombre_completo}}, su vehículo con placa {{placa}} está por vencer.'} className="w-full mt-1.5 px-4 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-emerald-500/50 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60 resize-none" />
            <div className="mt-1.5 px-3 py-2 bg-emerald-500/5 border border-emerald-500/10 rounded-lg">
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">Variables:</span> Usa <code className="bg-emerald-500/10 text-emerald-600 px-1 rounded">{'{{nombre}}'}</code> o posicionales <code className="bg-emerald-500/10 text-emerald-600 px-1 rounded">{'{{1}}'}</code> (sin mezclarlas).
              </p>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Footer <span className="text-slate-400 font-normal normal-case">(opcional, máx. 60)</span></label>
            <input value={form.footerText} onChange={e => setField('footerText', e.target.value)} placeholder="Texto pequeño al final" className="w-full mt-1.5 px-4 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl focus:border-emerald-500/50 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400/60" />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Botones <span className="text-slate-400 font-normal normal-case">(máx. 3)</span></label>
              {buttons.length < 3 && (
                <button type="button" onClick={addButton} className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1">
                  <Plus className="w-3 h-3" /> Agregar
                </button>
              )}
            </div>
            <div className="space-y-2">
              {buttons.map((btn, i) => (
                <div key={i} className="flex items-center gap-2 p-2.5 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <select value={btn.type} onChange={e => updateButton(i, 'type', e.target.value)} className="text-xs px-2 py-1.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-slate-900 dark:text-white">
                    <option value="QUICK_REPLY">Respuesta rápida</option>
                    <option value="PHONE_NUMBER">Teléfono</option>
                    <option value="URL">URL</option>
                  </select>
                  <input value={btn.text} onChange={e => updateButton(i, 'text', e.target.value)} placeholder="Texto del botón" className="flex-1 text-xs px-3 py-1.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-slate-900 dark:text-white placeholder-slate-400/60" />
                  {btn.type === 'PHONE_NUMBER' && <input value={btn.phone_number || ''} onChange={e => updateButton(i, 'phone_number', e.target.value)} placeholder="+51..." className="w-24 text-xs px-2 py-1.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-slate-900 dark:text-white" />}
                  {btn.type === 'URL' && <input value={btn.url || ''} onChange={e => updateButton(i, 'url', e.target.value)} placeholder="https://..." className="w-32 text-xs px-2 py-1.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-slate-900 dark:text-white" />}
                  <button type="button" onClick={() => removeButton(i)} className="p-1 text-slate-400 hover:text-red-500 transition-colors"><X className="w-3.5 h-3.5" /></button>
                </div>
              ))}
              {buttons.length === 0 && (
                <p className="text-[11px] text-slate-400 text-center py-3 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">Sin botones — click en "Agregar" para incluir</p>
              )}
            </div>
          </div>

          <div className="p-3 bg-amber-500/5 border border-amber-500/15 rounded-xl flex gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Meta revisará el template. Una vez aprobado (24-48h) aparecerá con estado <span className="text-emerald-500 font-bold">APPROVED</span> y podrás usarlo en campañas.
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
};

// ─── Inspect & Validate Template Modal ───────────────────────────────────────

const TemplateInspectModal = ({
  template, onClose, onEdit, onSync, syncing,
}: {
  template: MetaTemplate | null;
  onClose: () => void;
  onEdit: (t: MetaTemplate) => void;
  onSync: () => void;
  syncing: boolean;
}) => {
  if (!template) return null;
  const headerComp = template.components.find(c => c.type === 'HEADER');
  const bodyComp = template.components.find(c => c.type === 'BODY');
  const footerComp = template.components.find(c => c.type === 'FOOTER');
  const buttonsComp = template.components.find(c => c.type === 'BUTTONS');
  const status = STATUS_CONFIG[template.status] || STATUS_CONFIG.DISABLED;
  const StatusIcon = status.icon;

  const validation = validateMetaTemplate({
    name: template.name,
    headerText: headerComp?.text || '',
    bodyText: bodyComp?.text || '',
    footerText: footerComp?.text || '',
    buttons: buttonsComp?.buttons || [],
  });

  return (
    <Modal
      open={Boolean(template)}
      onClose={onClose}
      title={`Validar y visualizar: ${template.name}`}
      icon={<Eye className="w-5 h-5 text-emerald-500" />}
      footer={
        <div className="flex items-center justify-between gap-2">
          <button onClick={onClose} className="px-4 h-10 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
            Cerrar
          </button>
          <div className="flex items-center gap-2">
            <button onClick={onSync} disabled={syncing} className="flex items-center gap-1.5 px-4 h-10 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500">
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} /> Validar con Meta
            </button>
            <button onClick={() => { onClose(); onEdit(template); }} className="flex items-center gap-1.5 px-4 h-10 rounded-xl text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600">
              <Pencil className="w-3.5 h-3.5" /> Editar plantilla
            </button>
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
        <div className="py-1">
          <WhatsAppPreview
            header={headerComp?.text}
            body={bodyComp?.text || ''}
            footer={footerComp?.text}
            buttons={buttonsComp?.buttons}
          />
        </div>
        <div className="space-y-3">
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/70 bg-slate-50/70 dark:bg-white/[0.02]">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Estado en Meta</p>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${status.className}`}>
              <StatusIcon className="w-3.5 h-3.5" />
              {status.label} ({template.status})
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{status.description}</p>
            {template.rejected_reason && (
              <p className="text-xs text-rose-500 mt-1.5 font-medium">Motivo: {template.rejected_reason}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Validación de reglas de Meta</p>
            {validation.checks.map(c => (
              <div key={c.id} className="flex items-start gap-2 text-xs">
                {c.level === 'ok' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                )}
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{c.label}</span>
                  {c.detail && <p className="text-[11px] text-rose-500">{c.detail}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
};

// ─── Cloud API Credentials Modal ──────────────────────────────────────────────

const CloudApiCredentialsModal = ({
  open, onClose, selectedConnection, onConnected,
}: {
  open: boolean;
  onClose: () => void;
  selectedConnection?: CloudConnection | null;
  onConnected: (connectionId?: string) => void;
}) => {
  const { addNotification } = useNotifications();
  const [mode, setMode] = useState<'new' | 'waba'>(selectedConnection ? 'waba' : 'new');
  const [saving, setSaving] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [webhookVerifyToken, setWebhookVerifyToken] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(selectedConnection ? 'waba' : 'new');
    setWabaId(selectedConnection?.config?.waba_id || '');
  }, [open, selectedConnection]);

  const handleSave = async () => {
    if (mode === 'waba' && selectedConnection) {
      if (!wabaId.trim()) {
        return addNotification({ type: 'error', title: 'WABA ID requerido', message: 'Ingresa el ID de tu cuenta de WhatsApp Business (WABA).' });
      }
      setSaving(true);
      try {
        await updateConnectionWabaId(selectedConnection.id, wabaId.trim());
        addNotification({ type: 'success', title: 'WABA ID actualizado', message: 'Ahora se sincronizarán los templates con ese WABA.' });
        onConnected(selectedConnection.id);
        onClose();
      } catch (err: any) {
        addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || err.message });
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!displayName.trim() || !phoneNumberId.trim() || !accessToken.trim()) {
      return addNotification({
        type: 'error',
        title: 'Campos obligatorios',
        message: 'Nombre, Phone Number ID y Access Token son obligatorios.',
      });
    }

    setSaving(true);
    try {
      const resp = await createWhatsAppCloudConnection({
        displayName: displayName.trim(),
        phoneNumber: phoneNumber.trim() || undefined,
        phoneNumberId: phoneNumberId.trim(),
        accessToken: accessToken.trim(),
        wabaId: wabaId.trim() || undefined,
        webhookVerifyToken: webhookVerifyToken.trim() || undefined,
      });
      addNotification({
        type: 'success',
        title: 'WhatsApp Cloud API vinculado',
        message: 'Las credenciales se guardaron y verificaron correctamente.',
      });
      onConnected(resp?.connection?.id);
      onClose();
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: 'No se pudo vincular Cloud API',
        message: err?.response?.data?.error || err.message,
      });
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Credenciales de WhatsApp Cloud API"
      icon={<Key className="w-5 h-5 text-emerald-500" />}
      footer={
        <div className="flex items-center justify-between">
          <button onClick={onClose} disabled={saving} className="px-4 h-10 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
            Cancelar
          </button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 h-10 rounded-xl text-sm font-bold bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-40">
            {saving ? <Loader size="xs" /> : <CheckCircle2 className="w-4 h-4" />}
            {mode === 'waba' ? 'Actualizar WABA ID' : 'Conectar Cloud API'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {selectedConnection && (
          <div className="flex rounded-xl bg-slate-100 dark:bg-white/5 p-1">
            <button
              type="button"
              onClick={() => setMode('waba')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${mode === 'waba' ? 'bg-white dark:bg-white/10 shadow text-slate-900 dark:text-white' : 'text-slate-500'}`}
            >
              Actualizar WABA ({selectedConnection.display_name})
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${mode === 'new' ? 'bg-white dark:bg-white/10 shadow text-slate-900 dark:text-white' : 'text-slate-500'}`}
            >
              Nueva línea Cloud API
            </button>
          </div>
        )}

        {mode === 'waba' && selectedConnection ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Si tus plantillas no cargan automáticamente, pega el <strong>WhatsApp Business Account ID (WABA ID)</strong> desde Meta Business Suite → Cuentas de WhatsApp.
            </p>
            <div>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">WABA ID *</label>
              <input
                value={wabaId}
                onChange={e => setWabaId(e.target.value)}
                placeholder="ej. 109876543210987"
                className="w-full mt-1.5 px-4 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Nombre de la línea *</label>
                <input value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="ej. Ventas Principal" className="w-full mt-1.5 px-3.5 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Número WhatsApp</label>
                <input value={phoneNumber} onChange={e => setPhoneNumber(e.target.value)} placeholder="ej. +51999888777" className="w-full mt-1.5 px-3.5 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Phone Number ID *</label>
                <input value={phoneNumberId} onChange={e => setPhoneNumberId(e.target.value)} placeholder="ID numérico de Meta" className="w-full mt-1.5 px-3.5 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white" />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">WABA ID (recomendado)</label>
                <input value={wabaId} onChange={e => setWabaId(e.target.value)} placeholder="ID de la cuenta WABA" className="w-full mt-1.5 px-3.5 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white" />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Access Token permanente *</label>
              <textarea value={accessToken} onChange={e => setAccessToken(e.target.value)} rows={3} placeholder="EAA..." className="w-full mt-1.5 px-3.5 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white resize-none" />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Webhook Verify Token <span className="text-slate-400 font-normal normal-case">(opcional)</span></label>
              <input value={webhookVerifyToken} onChange={e => setWebhookVerifyToken(e.target.value)} placeholder="Token de verificación de webhook" className="w-full mt-1.5 px-3.5 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white" />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

// ─── Template Card ────────────────────────────────────────────────────────────

const TemplateCard = ({
  template, onDelete, onCopy, onEdit, onInspect,
}: {
  template: MetaTemplate;
  onDelete: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onInspect: () => void;
}) => {
  const status = STATUS_CONFIG[template.status] || STATUS_CONFIG['DISABLED'];
  const StatusIcon = status.icon;
  const category = CATEGORY_CONFIG[template.category] || { label: template.category, className: 'bg-slate-500/10 text-slate-500' };
  const [expanded, setExpanded] = useState(false);
  const { can } = usePermissions();
  const canManageIntegrations = can('integrations.manage');

  const bodyComp = template.components.find(c => c.type === 'BODY');
  const headerComp = template.components.find(c => c.type === 'HEADER');
  const footerComp = template.components.find(c => c.type === 'FOOTER');
  const buttonsComp = template.components.find(c => c.type === 'BUTTONS');

  return (
    <div className={`group bg-white dark:bg-slate-800/60 rounded-2xl border transition-all duration-300 hover:shadow-lg hover:-translate-y-0.5 overflow-hidden ${template.status === 'APPROVED' ? 'border-emerald-500/15 dark:border-emerald-500/10' : template.status === 'PENDING' ? 'border-amber-500/15 dark:border-amber-500/10' : template.status === 'REJECTED' ? 'border-red-500/15 dark:border-red-500/10' : 'border-slate-200/80 dark:border-slate-700/60'}`}>
      <div className={`h-0.5 w-full ${template.status === 'APPROVED' ? 'bg-gradient-to-r from-emerald-400 to-emerald-500' : template.status === 'PENDING' ? 'bg-gradient-to-r from-amber-400 to-amber-500' : template.status === 'REJECTED' ? 'bg-gradient-to-r from-red-400 to-red-500' : 'bg-gradient-to-r from-slate-300 to-slate-400'}`} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${status.className}`}>
                <StatusIcon className={`w-3 h-3 ${status.pulse ? 'animate-pulse' : ''}`} />
                {status.label}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${category.className}`}>{category.label}</span>
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400">
                <Globe className="w-2.5 h-2.5" />
                {LANGUAGE_LABELS[template.language] || template.language}
              </span>
            </div>
            <h3 className={cn(LIST_PRIMARY, 'truncate')}>{template.name}</h3>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <KebabMenu actions={[
              { label: 'Ver / Validar', icon: <Eye className="w-3.5 h-3.5" />, onClick: onInspect },
              ...(canManageIntegrations ? [
                { label: 'Editar', icon: <Pencil className="w-3.5 h-3.5" />, onClick: onEdit },
              ] : []),
              { label: 'Copiar nombre', icon: <Copy className="w-3.5 h-3.5" />, onClick: onCopy },
              { label: expanded ? 'Ocultar preview' : 'Preview rápido', icon: <Smartphone className="w-3.5 h-3.5" />, onClick: () => setExpanded(e => !e) },
              ...(canManageIntegrations ? [
                { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: onDelete, variant: 'danger' as const },
              ] : []),
            ]} />
          </div>
        </div>

        {bodyComp?.text && (
          <p className={cn(LIST_SECONDARY, 'leading-relaxed line-clamp-2 mb-2')}>{bodyComp.text}</p>
        )}

        {template.status === 'REJECTED' && template.rejected_reason && (
          <div className="flex items-start gap-2 mt-2 p-2 bg-red-500/5 border border-red-500/10 rounded-lg">
            <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
            <p className="text-xs text-red-500 leading-relaxed">{template.rejected_reason}</p>
          </div>
        )}

        {template.status === 'PENDING' && (
          <div className="flex items-center gap-2 mt-2 p-2 bg-amber-500/5 border border-amber-500/10 rounded-lg">
            <Clock className="w-3 h-3 text-amber-500 animate-pulse shrink-0" />
            <p className="text-xs text-amber-600 dark:text-amber-400">Meta está revisando este template (24-48h)</p>
          </div>
        )}

        {buttonsComp?.buttons && buttonsComp.buttons.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {buttonsComp.buttons.slice(0, 3).map((btn, i) => (
              <span key={i} className="px-2 py-0.5 text-[10px] font-bold bg-[#128C7E]/10 text-[#128C7E] rounded-full border border-[#128C7E]/20">{btn.text}</span>
            ))}
          </div>
        )}

        {expanded && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <WhatsAppPreview
              header={headerComp?.text}
              body={bodyComp?.text || ''}
              footer={footerComp?.text}
              buttons={buttonsComp?.buttons}
            />
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Main Page ────────────────────────────────────────────────────────────────

export const WhatsAppTemplates = () => {
  const { addNotification } = useNotifications();
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();
  const { can } = usePermissions();
  const canManageIntegrations = can('integrations.manage');

  const [selectedConnectionId, setSelectedConnectionId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [showCreate, setShowCreate] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<MetaTemplate | null>(null);
  const [inspectTarget, setInspectTarget] = useState<MetaTemplate | null>(null);
  const [showCredentialsModal, setShowCredentialsModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MetaTemplate | null>(null);

  const connectionsQuery = useQuery({
    queryKey: queryKeys.channels.platformConnections(organizationId),
    queryFn: async () => {
      const resp = await api.get('/platform/connections');
      return ((resp.data || []) as any[])
        .filter((c) => c.platform_type === 'whatsapp')
        .map((c) => ({
          id: c.id,
          display_name: c.display_name,
          platform_type: c.platform_type,
          status: c.status,
          // No cachear credenciales, tokens ni secretos en React Query
          config: c.config
            ? {
                waba_id: c.config.waba_id,
                phone_number_id: c.config.phone_number_id,
                phone_number: c.config.phone_number,
              }
            : undefined,
        })) as CloudConnection[];
    },
    enabled: !!organizationId,
    staleTime: 30 * 1000,
  });
  const cloudConnections = connectionsQuery.data || [];
  const loadingConnections = connectionsQuery.isLoading;

  const templatesQuery = useQuery({
    queryKey: queryKeys.channels.waTemplates(organizationId, selectedConnectionId),
    queryFn: () => getConnectionTemplates(selectedConnectionId),
    enabled: !!organizationId && !!selectedConnectionId,
  });
  const templates = (Array.isArray(templatesQuery.data) ? templatesQuery.data : []) as MetaTemplate[];
  const loading = templatesQuery.isLoading;
  const syncing = templatesQuery.isFetching && !templatesQuery.isLoading;

  // Selección automática de la primera conexión disponible
  useEffect(() => {
    if (cloudConnections.length === 0) return;
    setSelectedConnectionId((prev) =>
      prev && cloudConnections.some((c) => c.id === prev) ? prev : cloudConnections[0].id
    );
  }, [cloudConnections]);

  const refreshConnections = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.channels.platformConnections(organizationId) });
  const refreshTemplates = (connectionId?: string) =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.channels.waTemplates(organizationId, connectionId || selectedConnectionId),
    });
  const syncTemplates = async () => {
    if (!selectedConnectionId) return;
    const result = await templatesQuery.refetch();
    if (result.isError) {
      const err: any = result.error;
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || err?.message || 'No se pudieron sincronizar los templates.' });
    }
  };
  const handleConnected = (connectionId?: string) => {
    refreshConnections();
    if (connectionId) {
      setSelectedConnectionId(connectionId);
      refreshTemplates(connectionId);
    }
  };

  const deleteMutation = useMutation({
    mutationFn: (target: MetaTemplate) =>
      deleteConnectionTemplate(selectedConnectionId, target.name, target.id),
    onSuccess: (_data, target) => {
      queryClient.setQueryData<MetaTemplate[]>(
        queryKeys.channels.waTemplates(organizationId, selectedConnectionId),
        (prev) => (Array.isArray(prev) ? prev.filter((t) => t.id !== target.id) : []),
      );
      refreshTemplates();
      addNotification({ type: 'success', title: 'Template eliminado', message: `"${target.name}" fue eliminado de Meta.` });
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || err.message });
    },
  });
  const deleting = deleteMutation.isLoading;

  const handleDelete = () => {
    if (!deleteTarget || !selectedConnectionId) return;
    deleteMutation.mutate(deleteTarget);
  };

  const copyTemplateName = (name: string) => {
    navigator.clipboard.writeText(name);
    addNotification({ type: 'success', title: 'Copiado', message: `"${name}" copiado al portapapeles.` });
  };

  const filtered = templates.filter(t => {
    const matchSearch = t.name.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'ALL' || t.status === filterStatus;
    const matchCat = filterCategory === 'ALL' || t.category === filterCategory;
    return matchSearch && matchStatus && matchCat;
  });

  const selectedConnection = cloudConnections.find(c => c.id === selectedConnectionId);

  const columns: Column<MetaTemplate>[] = [
    {
      key: 'name',
      header: 'Template',
      render: (_, t) => {
        const bodyComp = t.components.find(c => c.type === 'BODY');
        return (
          <div className="min-w-0">
            <p className={cn(LIST_PRIMARY, 'truncate max-w-[260px]')}>{t.name}</p>
            <p className={cn(LIST_SECONDARY, 'truncate max-w-[320px]')}>{bodyComp?.text || '—'}</p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Estado',
      render: (_, t) => {
        const status = STATUS_CONFIG[t.status] || STATUS_CONFIG.DISABLED;
        const StatusIcon = status.icon;
        return (
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${status.className}`}>
            <StatusIcon className={`w-3 h-3 ${status.pulse ? 'animate-pulse' : ''}`} />
            {status.label}
          </span>
        );
      },
    },
    {
      key: 'category',
      header: 'Categoría',
      render: (_, t) => {
        const category = CATEGORY_CONFIG[t.category] || { label: t.category, className: 'bg-slate-500/10 text-slate-500' };
        return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${category.className}`}>{category.label}</span>;
      },
    },
    {
      key: 'language',
      header: 'Idioma',
      render: (_, t) => (
        <span className={LIST_SECONDARY}>{LANGUAGE_LABELS[t.language] || t.language}</span>
      ),
    },
    {
      key: 'actions',
      header: '',
      className: 'text-right',
      render: (_, t) => (
        <div className="flex items-center justify-end">
          <KebabMenu actions={[
            { label: 'Ver / Validar', icon: <Eye className="w-3.5 h-3.5" />, onClick: () => setInspectTarget(t) },
            ...(canManageIntegrations ? [
              { label: 'Editar', icon: <Pencil className="w-3.5 h-3.5" />, onClick: () => setEditingTemplate(t) },
            ] : []),
            { label: 'Copiar nombre', icon: <Copy className="w-3.5 h-3.5" />, onClick: () => copyTemplateName(t.name) },
            ...(canManageIntegrations ? [
              { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => setDeleteTarget(t), variant: 'danger' as const },
            ] : []),
          ]} />
        </div>
      ),
    },
  ];

  if (!loadingConnections && cloudConnections.length === 0) {
    return (
      <PageContainer>
        <PageHeader title="Templates de WhatsApp" description="Gestiona los templates oficiales de Meta/WhatsApp Cloud API" icon={Cloud} />
        <PageBody>
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="relative mb-6">
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#25D366]/20 to-[#128C7E]/20 flex items-center justify-center">
                <Cloud className="w-10 h-10 text-[#25D366]" />
              </div>
              <div className="absolute -top-1 -right-1 w-6 h-6 bg-amber-400 rounded-full flex items-center justify-center">
                <AlertTriangle className="w-3 h-3 text-white" />
              </div>
            </div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white mb-2">Necesitas conectar WhatsApp Cloud API</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mb-8 leading-relaxed">
              Los templates de Meta solo están disponibles para cuentas de <strong>WhatsApp Business Cloud API</strong>. Conecta tu cuenta para ver, crear y gestionar templates aprobados por Meta.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
            {canManageIntegrations && (
              <button onClick={() => setShowCredentialsModal(true)} className="flex items-center gap-2 px-6 h-11 bg-[#25D366] text-white text-sm font-bold rounded-xl hover:bg-[#128C7E] transition-all shadow-lg shadow-[#25D366]/25">
                <Key className="w-4 h-4" /> Conectar Cloud API
              </button>
            )}
              <a href="https://business.facebook.com/wa/manage/message-templates/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-6 h-11 border-2 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-bold rounded-xl hover:border-slate-400 transition-all">
                <ExternalLink className="w-4 h-4" /> Meta Business Manager
              </a>
            </div>
          </div>
        </PageBody>
        <CloudApiCredentialsModal
          open={showCredentialsModal}
          onClose={() => setShowCredentialsModal(false)}
          onConnected={(id) => handleConnected(id)}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Templates de WhatsApp"
        description="Templates oficiales de Meta — gestiona y crea templates para campañas masivas"
        icon={Cloud}
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <div className="flex items-center gap-1.5 h-10 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              {cloudConnections.length > 1 ? (
                <div className="relative min-w-0">
                  <select
                    value={selectedConnectionId}
                    onChange={e => setSelectedConnectionId(e.target.value)}
                    className="w-full max-w-[150px] pr-4 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-transparent outline-none appearance-none truncate cursor-pointer"
                  >
                    {cloudConnections.map(c => (
                      <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                        {c.display_name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 text-emerald-600 dark:text-emerald-400 pointer-events-none" />
                </div>
              ) : (
                <span
                  className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 truncate max-w-[140px] sm:max-w-[170px]"
                  title={selectedConnection?.display_name}
                >
                  {selectedConnection?.display_name || 'Línea sin nombre'}
                </span>
              )}
              <span className="text-[9px] font-black uppercase tracking-widest text-emerald-700/60 dark:text-emerald-400/70 shrink-0">Cloud API</span>
            </div>

            {canManageIntegrations && (
            <button
              type="button"
              onClick={() => setShowCredentialsModal(true)}
              className="inline-flex items-center gap-1.5 px-3 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-[12px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#25D366]/40 hover:bg-[#25D366]/10 transition-all"
            >
              <Key className="w-3.5 h-3.5 text-[#25D366]" /> Credenciales Cloud API
            </button>
            )}

            <a
              href="https://business.facebook.com/wa/manage/message-templates/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-[12px] font-semibold text-[#25D366] hover:border-[#25D366]/40 hover:bg-[#25D366]/10 transition-all"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Meta
            </a>

            {canManageIntegrations && (
              <HeaderButton onClick={() => setShowCreate(true)} disabled={!selectedConnectionId} icon={<Plus className="w-4 h-4" />}>
                Nuevo Template
              </HeaderButton>
            )}
          </div>
        }
      />

      <PageBody>
        <div className="bg-white dark:bg-slate-900/95 rounded-xl border border-slate-100 dark:border-slate-600/60 shadow-sm overflow-hidden p-6">
        {/* Search + filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <SearchBar
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar templates por nombre..."
          />
            <div className="flex items-center gap-2 shrink-0">
              <Dropdown
                value={filterCategory}
                onChange={setFilterCategory}
                options={[
                  { value: 'ALL', label: 'Todas las Categorías', icon: ListFilter },
                  { value: 'MARKETING', label: 'Marketing', icon: Megaphone },
                  { value: 'UTILITY', label: 'Utilidad', icon: Wrench },
                  { value: 'AUTHENTICATION', label: 'Autenticación', icon: ShieldCheck },
                ]}
              />
              <Dropdown
                value={filterStatus}
                onChange={setFilterStatus}
                options={[
                  { value: 'ALL', label: 'Todos los Estados', icon: ListFilter },
                  { value: 'APPROVED', label: 'Aprobado', icon: CheckCircle2 },
                  { value: 'PENDING', label: 'Pendiente', icon: Clock },
                  { value: 'REJECTED', label: 'Rechazado', icon: XCircle },
                  { value: 'DISABLED', label: 'Deshabilitado', icon: AlertTriangle },
                ]}
              />
              <button onClick={() => syncTemplates()} disabled={syncing} className="flex items-center gap-2 px-4 h-10 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:border-[#25D366] hover:text-[#25D366] transition-all shrink-0">
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                Sincronizar
              </button>
              <ViewToggle value={viewMode} onChange={setViewMode} />
            </div>
          </div>

        {/* Templates */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#25D366]/10 flex items-center justify-center mx-auto mb-3">
                <Cloud className="w-6 h-6 text-[#25D366] animate-pulse" />
              </div>
              <p className="text-sm font-bold text-slate-500">Cargando templates de Meta...</p>
            </div>
          </div>
        ) : templatesQuery.isError ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="p-4 bg-red-500/10 rounded-2xl mb-4"><AlertTriangle className="w-10 h-10 text-red-500" /></div>
            <h3 className="text-base font-black text-slate-900 dark:text-white mb-1">No se pudieron cargar los templates</h3>
            <p className="text-xs text-slate-400 max-w-sm mb-5">
              {(templatesQuery.error as any)?.response?.data?.error || (templatesQuery.error as any)?.message || 'Verifica tus credenciales de WhatsApp Cloud API.'}
            </p>
            <button onClick={() => syncTemplates()} className="flex items-center gap-2 px-5 h-10 bg-[#25D366] text-white text-sm font-bold rounded-xl hover:bg-[#128C7E] transition-all">
              <RefreshCw className="w-4 h-4" /> Reintentar
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="p-4 bg-[#25D366]/10 rounded-2xl mb-4"><FileText className="w-10 h-10 text-[#25D366]" /></div>
            <h3 className="text-base font-black text-slate-900 dark:text-white mb-1">{templates.length === 0 ? 'No hay templates' : 'Sin resultados'}</h3>
            <p className="text-xs text-slate-400 max-w-sm mb-5">{templates.length === 0 ? 'Crea tu primer template de WhatsApp para empezar a enviar campañas.' : 'Prueba con otros filtros o términos de búsqueda.'}</p>
            {templates.length === 0 && (
              <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-5 h-10 bg-[#25D366] text-white text-sm font-bold rounded-xl hover:bg-[#128C7E] transition-all">
                <Plus className="w-4 h-4" /> Crear template
              </button>
            )}
          </div>
        ) : viewMode === 'table' ? (
          <DataTable data={filtered} columns={columns} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map(t => (
              <TemplateCard
                key={t.id}
                template={t}
                onDelete={() => setDeleteTarget(t)}
                onCopy={() => copyTemplateName(t.name)}
                onEdit={() => setEditingTemplate(t)}
                onInspect={() => setInspectTarget(t)}
              />
            ))}
          </div>
        )}

        {templates.length > 0 && (
          <div className="mt-4 flex items-start gap-3 px-4 py-3 bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-slate-800 rounded-xl">
            <Shield className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <p className={cn(LIST_SECONDARY, 'leading-relaxed')}>
              Los templates deben cumplir con las <a href="https://developers.facebook.com/docs/whatsapp/message-templates/guidelines" target="_blank" rel="noopener noreferrer" className="text-[#25D366] hover:underline">políticas de Meta</a>. Los templates APPROVED pueden usarse en campañas de mensajes salientes.
            </p>
          </div>
        )}
        </div>
      </PageBody>

      {(showCreate || editingTemplate) && selectedConnectionId && (
        <TemplateFormModal
          open={showCreate || Boolean(editingTemplate)}
          onClose={() => { setShowCreate(false); setEditingTemplate(null); }}
          connectionId={selectedConnectionId}
          editingTemplate={editingTemplate}
          onSaved={() => refreshTemplates()}
        />
      )}

      <TemplateInspectModal
        template={inspectTarget}
        onClose={() => setInspectTarget(null)}
        onEdit={(t) => setEditingTemplate(t)}
        onSync={() => syncTemplates()}
        syncing={syncing}
      />

      <CloudApiCredentialsModal
        open={showCredentialsModal}
        onClose={() => setShowCredentialsModal(false)}
        selectedConnection={selectedConnection}
        onConnected={(id) => handleConnected(id)}
      />

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Eliminar template"
        icon={<Trash2 className="w-5 h-5 text-red-500" />}
        footer={
          <div className="flex items-center justify-between">
            <button onClick={() => setDeleteTarget(null)} className="px-4 h-10 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 transition-all">Cancelar</button>
            <button onClick={handleDelete} disabled={deleting} className="flex items-center gap-2 px-5 h-10 rounded-xl text-sm font-bold bg-red-500 text-white hover:bg-red-600 transition-all disabled:opacity-40">
              {deleting ? <Loader size="xs" /> : <Trash2 className="w-4 h-4" />} Eliminar
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            ¿Eliminar el template <span className="font-bold text-slate-900 dark:text-white">"{deleteTarget?.name}"</span> de Meta?
          </p>
          <div className="p-3 bg-red-500/5 border border-red-500/10 rounded-xl flex gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <p className="text-xs text-red-500 leading-relaxed">Esta acción es permanente. Si el template está siendo usado en campañas activas, esas campañas fallarán.</p>
          </div>
        </div>
      </Modal>
    </PageContainer>
  );
};
