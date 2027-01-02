import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip';

type GuideStep = { title: string; description: string };
type Guide = { title: string; steps: GuideStep[] };

const guides: Record<string, Guide> = {
  '/my-day': { title: 'Mi día', steps: [
    { title: 'Tu cola de trabajo', description: 'Revisa aquí las conversaciones, tareas y seguimientos que requieren atención durante tu jornada.' },
    { title: 'Prioriza vencimientos', description: 'Empieza por los elementos vencidos o próximos a vencer y abre el registro para ver su contexto.' },
    { title: 'Mantén el seguimiento', description: 'Al terminar una gestión, actualiza el estado o registra la siguiente tarea para que el equipo tenga continuidad.' },
  ] },
  '/clients': { title: 'Clientes', steps: [
    { title: 'Encuentra personas rápido', description: 'Busca por nombre o contacto y usa los filtros para acotar el listado.' },
    { title: 'Abre el perfil', description: 'El perfil reúne datos, actividad, notas y conversaciones vinculadas a la persona.' },
    { title: 'Conecta perfiles con cuidado', description: 'Si una persona aparece en varios canales, selecciona y confirma manualmente los perfiles antes de unirlos.' },
  ] },
  '/leads': { title: 'Leads', steps: [
    { title: 'Identifica leads activos', description: 'El estado distingue nuevos, contactados, calificados, convertidos y perdidos.' },
    { title: 'Usa el score como señal', description: 'El score resume información y actividad disponible; ayuda a priorizar, pero no confirma una venta.' },
    { title: 'Convierte cuando corresponda', description: 'Usa “Convertir en cliente” para elegir un perfil existente o crear uno. Puedes abrir una oportunidad opcionalmente.' },
  ] },
  '/pipeline': { title: 'Pipeline', steps: [
    { title: 'Sigue cada oportunidad', description: 'Cada tarjeta representa un negocio asociado a un cliente, con etapa y valor estimado.' },
    { title: 'Mueve la etapa', description: 'Actualiza la oportunidad conforme avanza la conversación comercial.' },
    { title: 'Registra el resultado', description: 'Al cerrarla, marca si fue ganada o perdida. Solo las ganadas cuentan como ventas concretadas.' },
  ] },
  '/crm': { title: 'Resumen CRM', steps: [
    { title: 'Lee los indicadores', description: 'Leads, clientes y oportunidades son registros distintos; revisa el texto de apoyo de cada cifra.' },
    { title: 'Revisa el origen', description: 'Compara contactos añadidos manualmente con los que llegan por canales o campañas.' },
    { title: 'Continúa el seguimiento', description: 'Abre Leads, Clientes o Pipeline para trabajar los registros detrás de cada indicador.' },
  ] },
  '/tasks': { title: 'Tareas', steps: [
    { title: 'Filtra tu trabajo', description: 'Usa el filtro para ver tareas propias, sin asignar, vencidas o por estado.' },
    { title: 'Abre el contexto', description: 'Las tareas pueden relacionarse con clientes, conversaciones u oportunidades.' },
    { title: 'Cierra o reprograma', description: 'Al completar una tarea, actualiza su estado. Si cambia la fecha, reprograma el seguimiento.' },
  ] },
  '/calendar': { title: 'Calendario', steps: [
    { title: 'Consulta la agenda', description: 'Revisa eventos por fecha y abre cada uno para consultar sus detalles.' },
    { title: 'Registra compromisos', description: 'Crea eventos con título, fecha y hora claros para que el equipo sepa qué debe atender.' },
    { title: 'Relaciona el seguimiento', description: 'Cuando aplique, vincula el evento con el cliente o conversación correspondiente.' },
  ] },
  '/reminders': { title: 'Recordatorios', steps: [
    { title: 'Define a quién avisar', description: 'Selecciona contactos y revisa la audiencia antes de programar un recordatorio.' },
    { title: 'Programa el envío', description: 'Configura contenido y fecha. Confirma el canal que utilizará la conexión.' },
    { title: 'Revisa resultados', description: 'Consulta el estado del envío para distinguir programación, entrega y errores.' },
  ] },
  '/connections': { title: 'Conexiones', steps: [
    { title: 'Elige el canal', description: 'Abre la red que usa tu negocio y revisa sus requisitos antes de conectar.' },
    { title: 'Completa la autorización', description: 'Sigue el método propio del canal y espera a que el estado indique conexión activa.' },
    { title: 'Prueba la bandeja', description: 'Envía o recibe un mensaje de prueba y confirma que la conversación llegue al Inbox.' },
  ] },
  '/whatsapp': { title: 'WhatsApp', steps: [
    { title: 'Elige una modalidad', description: 'QR y API de Meta son conexiones distintas; usa la que corresponda a tu operación.' },
    { title: 'Verifica el estado', description: 'Confirma que la línea figure conectada antes de usarla en automatizaciones o campañas.' },
    { title: 'Revisa conversaciones', description: 'Los mensajes recibidos se gestionan desde Conversaciones.' },
  ] },
  '/whatsapp-qr': { title: 'WhatsApp por QR', steps: [
    { title: 'Prepara el teléfono', description: 'Abre Dispositivos vinculados en WhatsApp y mantén el teléfono conectado a Internet.' },
    { title: 'Escanea el QR', description: 'Escanea el código desde el teléfono y espera la confirmación de conexión.' },
    { title: 'Confirma la línea', description: 'Comprueba el estado y envía un mensaje de prueba desde Conversaciones.' },
  ] },
  '/whatsapp-api': { title: 'API de WhatsApp', steps: [
    { title: 'Revisa requisitos de Meta', description: 'Necesitas una cuenta de WhatsApp Business y los datos de integración configurados por el administrador.' },
    { title: 'Completa la conexión', description: 'Autoriza la cuenta y valida el número asociado antes de enviar mensajes.' },
    { title: 'Usa plantillas aprobadas', description: 'Los mensajes iniciados por la empresa fuera de la ventana de atención requieren una plantilla aprobada por Meta.' },
  ] },
  '/instagram-config': { title: 'Instagram', steps: [
    { title: 'Comprueba la cuenta', description: 'Usa una cuenta profesional vinculada a la página de Facebook correspondiente.' },
    { title: 'Autoriza permisos', description: 'Completa la autorización con la cuenta que administra el negocio.' },
    { title: 'Valida la bandeja', description: 'Confirma la conexión y revisa que los mensajes aparezcan en Conversaciones.' },
  ] },
  '/facebook-config': { title: 'Messenger', steps: [
    { title: 'Selecciona la página', description: 'Conecta la página de Facebook que administra el negocio.' },
    { title: 'Autoriza el acceso', description: 'Acepta los permisos solicitados para recibir y responder mensajes.' },
    { title: 'Haz una prueba', description: 'Verifica que un mensaje de Messenger aparezca en Conversaciones.' },
  ] },
  '/telegram-config': { title: 'Telegram', steps: [
    { title: 'Prepara el bot', description: 'Crea o selecciona el bot de Telegram y ten a mano su token.' },
    { title: 'Conecta el canal', description: 'Guarda la configuración y espera la confirmación del sistema.' },
    { title: 'Prueba el chat', description: 'Escribe al bot y confirma que el mensaje llegue a Conversaciones.' },
  ] },
  '/tiktok-config': { title: 'TikTok', steps: [
    { title: 'Revisa elegibilidad', description: 'La mensajería requiere una cuenta Business disponible para la integración.' },
    { title: 'Autoriza la cuenta', description: 'Completa el acceso con el usuario de negocio correspondiente.' },
    { title: 'Confirma el estado', description: 'Verifica que la conexión quede activa antes de configurar respuestas.' },
  ] },
  '/flow-manager': { title: 'Automatizaciones', steps: [
    { title: 'Elige un disparador', description: 'Define qué evento inicia la automatización, como un mensaje entrante o una condición.' },
    { title: 'Configura los pasos', description: 'Añade respuestas y acciones en el orden en que deben ejecutarse.' },
    { title: 'Prueba antes de activar', description: 'Simula un caso y activa la automatización cuando el recorrido esperado funcione.' },
  ] },
  '/campaigns': { title: 'Campañas', steps: [
    { title: 'Prepara la audiencia', description: 'Importa o selecciona contactos y revisa duplicados y datos de contacto.' },
    { title: 'Redacta y valida', description: 'Elige canal y contenido. Para API de WhatsApp usa una plantilla aprobada cuando corresponda.' },
    { title: 'Revisa el envío', description: 'Comprueba el resumen de destinatarios y sigue los estados de entrega.' },
  ] },
  '/knowledge-bases': { title: 'Bases de conocimiento', steps: [
    { title: 'Organiza la información', description: 'Crea una base para el negocio o tema que responderá la IA.' },
    { title: 'Añade fuentes confiables', description: 'Carga documentos claros y actualizados con productos, políticas y preguntas frecuentes.' },
    { title: 'Prueba las respuestas', description: 'Consulta ejemplos reales y corrige la fuente si la respuesta omite o inventa información.' },
  ] },
  '/analytics': { title: 'Analíticas', steps: [
    { title: 'Selecciona el período', description: 'Usa un rango de fechas consistente para comparar actividad.' },
    { title: 'Interpreta cada métrica', description: 'Revisa la definición del indicador y su cobertura antes de sacar conclusiones.' },
    { title: 'Convierte hallazgos en acciones', description: 'Identifica canales o etapas que necesitan seguimiento y abre el módulo correspondiente.' },
  ] },
  '/orders': { title: 'Pedidos', steps: [
    { title: 'Registra el pedido', description: 'Añade cliente, productos y cantidades para conservar el contexto comercial.' },
    { title: 'Actualiza el estado', description: 'Mantén el estado del pedido alineado con su preparación y entrega.' },
    { title: 'Confirma la entrega', description: 'Cierra el seguimiento cuando el pedido se haya entregado o registra el problema.' },
  ] },
  '/cotizaciones': { title: 'Cotizaciones', steps: [
    { title: 'Arma la propuesta', description: 'Selecciona el cliente y agrega productos, cantidades y precios.' },
    { title: 'Revisa antes de enviar', description: 'Confirma totales, vigencia y datos del cliente.' },
    { title: 'Da seguimiento', description: 'Actualiza el resultado cuando el cliente acepte, rechace o solicite cambios.' },
  ] },
  '/catalogs': { title: 'Catálogos', steps: [
    { title: 'Mantén datos completos', description: 'Registra nombre, descripción, precio y disponibilidad de cada producto o servicio.' },
    { title: 'Ordena el catálogo', description: 'Usa categorías y nombres consistentes para que el equipo encuentre rápido cada opción.' },
    { title: 'Revisa precios', description: 'Actualiza precios y disponibilidad antes de generar cotizaciones o pedidos.' },
  ] },
  '/promotions': { title: 'Promociones', steps: [
    { title: 'Define la oferta', description: 'Especifica beneficio, vigencia y condiciones para evitar ambigüedades.' },
    { title: 'Elige dónde mostrarla', description: 'Selecciona el canal o módulo donde la promoción estará disponible.' },
    { title: 'Revisa su vigencia', description: 'Desactiva o actualiza ofertas cuando ya no estén disponibles.' },
  ] },
  '/sla': { title: 'SLA', steps: [
    { title: 'Define tiempos objetivo', description: 'Configura cuánto puede esperar una primera respuesta y una resolución.' },
    { title: 'Ajusta horarios', description: 'Alinea el calendario de atención con los horarios reales del negocio.' },
    { title: 'Usa alertas para actuar', description: 'Revisa conversaciones próximas a vencer para intervenir antes del incumplimiento.' },
  ] },
  '/assignment-rules': { title: 'Reglas y agentes', steps: [
    { title: 'Revisa agentes disponibles', description: 'Confirma que cada agente esté activo y pueda recibir conversaciones.' },
    { title: 'Define condiciones', description: 'Ordena reglas por prioridad y especifica canal, horario o criterios de asignación.' },
    { title: 'Simula y revisa historial', description: 'Prueba una conversación de ejemplo y comprueba el resultado antes de dejar la regla activa.' },
  ] },
  '/business-hours': { title: 'Horarios de atención', steps: [
    { title: 'Configura la jornada', description: 'Define días y horas de atención según el horario local del negocio.' },
    { title: 'Ajusta excepciones', description: 'Agrega feriados o cierres especiales para no marcar incumplimientos incorrectos.' },
    { title: 'Verifica el SLA', description: 'Los tiempos de respuesta deben usar este calendario para calcular vencimientos.' },
  ] },
  '/whatsapp-templates': { title: 'Plantillas de Meta', steps: [
    { title: 'Sincroniza plantillas', description: 'La lista procede de la conexión de WhatsApp Business API activa.' },
    { title: 'Revisa aprobación', description: 'Solo las plantillas aprobadas pueden enviarse; respeta categoría e idioma.' },
    { title: 'Personaliza con datos', description: 'Comprueba las variables antes de enviar para no dejar marcadores vacíos.' },
  ] },
  '/reports': { title: 'Reportes', steps: [
    { title: 'Selecciona el reporte', description: 'Abre el informe relacionado con la operación que necesitas revisar.' },
    { title: 'Define el período', description: 'Usa fechas y filtros consistentes para comparar resultados.' },
    { title: 'Exporta o comparte', description: 'Revisa los datos antes de exportarlos y confirma que el rango sea el correcto.' },
  ] },
  '/message-templates': { title: 'Plantillas de mensajes', steps: [
    { title: 'Crea respuestas reutilizables', description: 'Guarda mensajes frecuentes para que el equipo responda con claridad y consistencia.' },
    { title: 'Usa variables con cuidado', description: 'Asegúrate de que los datos personalizados estén disponibles en el contacto.' },
    { title: 'Inserta desde Conversaciones', description: 'Selecciona la plantilla al responder y revisa el texto final antes de enviarlo.' },
  ] },
  '/email': { title: 'Correo', steps: [
    { title: 'Prepara destinatarios', description: 'Confirma las direcciones y el contexto de las personas a quienes escribirás.' },
    { title: 'Redacta el mensaje', description: 'Usa un asunto claro y revisa el contenido y los enlaces antes del envío.' },
    { title: 'Verifica el resultado', description: 'Revisa la bandeja o el estado del envío para dar seguimiento.' },
  ] },
  '/settings': { title: 'Ajustes', steps: [
    { title: 'Ubica la configuración', description: 'Las secciones agrupan preferencias de cuenta, espacio de trabajo y experiencia.' },
    { title: 'Guarda los cambios', description: 'Después de editar, confirma el guardado y espera el aviso de éxito.' },
    { title: 'Revisa permisos', description: 'Algunas opciones dependen de tu rol y solo están disponibles para administración.' },
  ] },
  '/agents': { title: 'Agentes', steps: [
    { title: 'Administra disponibilidad', description: 'Comprueba quién puede recibir conversaciones y tareas.' },
    { title: 'Revisa carga y asignación', description: 'Usa reglas y límites para distribuir el trabajo entre el equipo.' },
    { title: 'Ajusta al cambiar el equipo', description: 'Actualiza agentes y reglas cuando alguien se incorpora o deja de atender.' },
  ] },
  '/surveys': { title: 'Encuestas', steps: [
    { title: 'Configura la encuesta', description: 'Define la pregunta y el momento de envío después de la atención.' },
    { title: 'Prueba el recorrido', description: 'Verifica el mensaje y la experiencia de respuesta antes de activarla.' },
    { title: 'Lee los resultados', description: 'Revisa respuestas y comentarios para detectar oportunidades de mejora.' },
  ] },
  '/support': { title: 'Atención', steps: [
    { title: 'Revisa solicitudes', description: 'Abre cada caso para consultar el contexto y la conversación relacionada.' },
    { title: 'Asigna responsable', description: 'Asegúrate de que cada solicitud tenga una persona encargada.' },
    { title: 'Registra la resolución', description: 'Actualiza el estado y deja notas útiles para el siguiente seguimiento.' },
  ] },
  '/billing': { title: 'Facturación', steps: [
    { title: 'Consulta el estado', description: 'Revisa el plan, pagos y fechas de facturación del espacio.' },
    { title: 'Verifica el uso', description: 'Consulta consumo y límites antes de hacer cambios al plan.' },
    { title: 'Actualiza datos con cuidado', description: 'Confirma los datos de pago y facturación al guardarlos.' },
  ] },
  '/notifications': { title: 'Notificaciones', steps: [
    { title: 'Revisa avisos recientes', description: 'Abre una notificación para ir al registro o actividad relacionada.' },
    { title: 'Distingue lo pendiente', description: 'Marca como leídos los avisos atendidos para mantener clara la bandeja.' },
    { title: 'Ajusta preferencias', description: 'Configura qué eventos requieren atención según las opciones disponibles en tu cuenta.' },
  ] },
  '/roles-permissions': { title: 'Roles y permisos', steps: [
    { title: 'Revisa el rol', description: 'Cada rol agrupa permisos para módulos y acciones del sistema.' },
    { title: 'Aplica el acceso mínimo', description: 'Concede solo los permisos que la persona necesita para su trabajo.' },
    { title: 'Comprueba el resultado', description: 'Verifica el acceso con la cuenta correspondiente después de guardar cambios.' },
  ] },
  '/admin/staff': { title: 'Personal', steps: [
    { title: 'Consulta miembros', description: 'Revisa usuarios activos e invitaciones pendientes de la organización.' },
    { title: 'Asigna acceso', description: 'Selecciona el rol y permisos adecuados para cada persona.' },
    { title: 'Mantén el equipo actualizado', description: 'Revoca o ajusta accesos cuando cambien las responsabilidades.' },
  ] },
  '/admin/organizations': { title: 'Organizaciones', steps: [
    { title: 'Busca una organización', description: 'Usa el listado para localizar la empresa y revisar su perfil.' },
    { title: 'Inspecciona su estado', description: 'Consulta miembros, configuración y estado operativo antes de editar.' },
    { title: 'Guarda cambios administrativos', description: 'Verifica los datos y registra solo ajustes necesarios para la organización.' },
  ] },
  '/audit-logs': { title: 'Auditoría', steps: [
    { title: 'Filtra actividad', description: 'Busca por usuario, evento o período para acotar el historial.' },
    { title: 'Abre un registro', description: 'Revisa quién realizó la acción y qué entidad fue afectada.' },
    { title: 'Usa el historial para investigar', description: 'Compara eventos relacionados antes de corregir una configuración.' },
  ] },
  '/webhooks': { title: 'Webhooks y API', steps: [
    { title: 'Configura el destino', description: 'Registra una URL disponible y define los eventos que debe recibir.' },
    { title: 'Protege credenciales', description: 'Guarda secretos de manera segura y no los compartas en mensajes.' },
    { title: 'Verifica entregas', description: 'Consulta respuestas y registros para depurar errores de integración.' },
  ] },
  '/ai/providers': { title: 'Proveedores de IA', steps: [
    { title: 'Configura como superadministrador', description: 'Las credenciales del proveedor son internas y no deben exponerse a usuarios de empresas.' },
    { title: 'Valida disponibilidad', description: 'Comprueba el proveedor y modelo antes de habilitar funciones de IA.' },
    { title: 'Mantén claves protegidas', description: 'Rota credenciales cuando corresponda y limita el acceso administrativo.' },
  ] },
  '/superadmin/companies': { title: 'Empresas', steps: [
    { title: 'Busca el tenant', description: 'Localiza la empresa y revisa su estado antes de intervenir.' },
    { title: 'Consulta datos de operación', description: 'Verifica plan, usuarios y configuración relevante.' },
    { title: 'Registra cambios con cuidado', description: 'Aplica solo acciones administrativas necesarias para el soporte.' },
  ] },
  '/superadmin/business-metrics': { title: 'Métricas del negocio', steps: [
    { title: 'Elige el período', description: 'Usa el mismo intervalo para comparar ingresos, uso y actividad.' },
    { title: 'Interpreta la cobertura', description: 'Distingue métricas globales de las métricas de una organización individual.' },
    { title: 'Investiga variaciones', description: 'Abre los módulos de origen para entender cambios inesperados.' },
  ] },
  '/superadmin/system-logs': { title: 'Logs del sistema', steps: [
    { title: 'Filtra eventos', description: 'Acota por fecha, nivel o componente para encontrar el incidente.' },
    { title: 'Lee el contexto', description: 'Relaciona errores cercanos en tiempo antes de determinar su causa.' },
    { title: 'Comparte hallazgos internos', description: 'Incluye hora y referencia del evento al escalar un problema.' },
  ] },
};

export const ModuleTutorial = ({ pathname }: { pathname: string }) => {
  const guidePath = useMemo(() => Object.keys(guides).sort((a, b) => b.length - a.length).find((path) => pathname === path || pathname.startsWith(`${path}/`)), [pathname]);
  const guide = guidePath ? guides[guidePath] : null;
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [dialogHeight, setDialogHeight] = useState(240);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { setOpen(false); setStepIndex(0); }, [guidePath]);
  const step = guide?.steps[stepIndex];
  const selector = stepIndex === 0 ? '[data-tour="module-heading"], [data-tour="module-body"]'
    : stepIndex === 1 ? '[data-tour="module-primary-content"], [data-tour="module-body"]'
      : '[data-tour="module-actions"], [data-tour="module-body"]';

  useEffect(() => {
    if (!open) return;
    const element = document.querySelector<HTMLElement>(selector);
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const measure = () => {
      const rect = element?.getBoundingClientRect();
      setSpotlight(rect ? { top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 } : null);
    };
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, selector]);

  useEffect(() => {
    if (!open) return;
    const measureDialog = () => setDialogHeight(dialogRef.current?.getBoundingClientRect().height || 240);
    const frame = window.requestAnimationFrame(measureDialog);
    window.addEventListener('resize', measureDialog);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener('resize', measureDialog); };
  }, [open, stepIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
      if (event.key === 'ArrowRight') advance();
      if (event.key === 'ArrowLeft') setStepIndex((index) => Math.max(0, index - 1));
      if (event.key === 'Tab') {
        const buttons = Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);
        const first = buttons[0];
        const last = buttons.at(-1);
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    nextRef.current?.focus();
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, stepIndex]);

  const finish = () => { setOpen(false); triggerRef.current?.focus(); };
  const advance = () => !guide || stepIndex === guide.steps.length - 1 ? finish() : setStepIndex((index) => index + 1);
  const close = () => finish();
  if (!guide || !step) return null;
  const viewportWidth = typeof window === 'undefined' ? 1024 : window.innerWidth;
  const viewportHeight = typeof window === 'undefined' ? 768 : window.innerHeight;
  const dialogWidth = Math.min(352, Math.max(0, viewportWidth - 32));
  const anchorCenter = spotlight ? spotlight.left + spotlight.width / 2 : viewportWidth / 2;
  const cardLeft = Math.min(Math.max(anchorCenter - dialogWidth / 2, 16), Math.max(16, viewportWidth - dialogWidth - 16));
  const preferredTop = spotlight
    ? (spotlight.top > dialogHeight + 24 ? spotlight.top - dialogHeight - 14 : spotlight.top + spotlight.height + 14)
    : (viewportHeight - dialogHeight) / 2;
  const cardTop = Math.min(Math.max(preferredTop, 16), Math.max(16, viewportHeight - dialogHeight - 16));

  return (
    <>
      <Tooltip content="Tutorial">
        <button ref={triggerRef} type="button" aria-label="Abrir tutorial" onClick={() => { setStepIndex(0); setOpen(true); }} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white">
          <BookOpen className="h-4 w-4" />
        </button>
      </Tooltip>
      {open && createPortal((
        <>
          {!spotlight && <div className="fixed inset-0 z-[90] bg-slate-950/70" aria-hidden="true" />}
          {spotlight && <div aria-hidden="true" className="pointer-events-none fixed z-[90] rounded-xl border-2 border-accent-400 shadow-[0_0_0_9999px_rgba(2,6,23,.72)] transition-all duration-200" style={spotlight} />}
          <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="module-tutorial-title" aria-describedby="module-tutorial-description" className="fixed z-[92] max-h-[calc(100dvh-2rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900" style={{ top: cardTop, left: cardLeft }}>
            <div className="flex items-start justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-[.12em] text-accent-600 dark:text-accent-400">{guide.title} · {stepIndex + 1} de {guide.steps.length}</p><h2 id="module-tutorial-title" className="mt-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">{step.title}</h2></div>
              <button type="button" onClick={close} aria-label="Cerrar tutorial" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 dark:hover:bg-slate-800 dark:hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <p id="module-tutorial-description" className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{step.description}</p>
            <div className="mt-5 flex items-center justify-between gap-3">
              <button type="button" onClick={close} className="text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white">Omitir</button>
              <div className="flex items-center gap-2">
                {stepIndex > 0 && <button type="button" onClick={() => setStepIndex((index) => Math.max(0, index - 1))} aria-label="Paso anterior" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><ChevronLeft className="h-4 w-4" /></button>}
                <button ref={nextRef} type="button" onClick={advance} className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent-600 px-3.5 text-sm font-semibold text-white hover:bg-accent-700">{stepIndex === guide.steps.length - 1 ? 'Terminar' : 'Siguiente'}{stepIndex < guide.steps.length - 1 && <ChevronRight className="h-4 w-4" />}</button>
              </div>
            </div>
          </section>
        </>
      ), document.body)}
    </>
  );
};
