import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight, Bot, BookOpen, ChevronDown, CircleHelp, CreditCard, Headphones,
  LifeBuoy, MessageCircle, Plug, Search, ShieldCheck, Users, Workflow,
} from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { Card } from '../../../components/ui/Card';
import { SearchBar } from '../../../components/ui/SearchBar';

const guides = [
  { title: 'Conectar canales', description: 'Vincula WhatsApp y otros canales para recibir mensajes en la bandeja.', icon: Plug, path: '/connections', category: 'Configuración' },
  { title: 'Gestionar conversaciones', description: 'Asigna chats al equipo, usa respuestas rápidas y revisa el estado de atención.', icon: MessageCircle, path: '/conversations', category: 'Atención' },
  { title: 'Crear automatizaciones', description: 'Diseña flujos para responder, clasificar y dar seguimiento a los contactos.', icon: Workflow, path: '/flow-manager', category: 'Automatización' },
  { title: 'Organizar clientes y leads', description: 'Consulta contactos, registra prospectos y actualiza oportunidades del pipeline.', icon: Users, path: '/crm', category: 'CRM' },
  { title: 'Configurar la base de conocimiento', description: 'Agrega información que el asistente puede usar para responder preguntas.', icon: Bot, path: '/knowledge-bases', category: 'Automatización' },
  { title: 'Administrar el equipo', description: 'Revisa agentes, asignaciones y disponibilidad de atención.', icon: ShieldCheck, path: '/agents', category: 'Equipo' },
  { title: 'Revisar plan y uso', description: 'Consulta el plan contratado, consumo y opciones de facturación.', icon: CreditCard, path: '/billing', category: 'Cuenta' },
];

const faqs = [
  { question: '¿Cómo conecto WhatsApp?', answer: 'Abre Conexiones, elige el tipo de conexión disponible y sigue los pasos que aparecen. Cuando el canal indique que está conectado, sus mensajes podrán llegar a Conversaciones.', path: '/connections' },
  { question: '¿Cómo asigno una conversación a otra persona?', answer: 'Abre el chat y utiliza la opción de asignación en la cabecera de la conversación. Elige un miembro del equipo para que quede a cargo.', path: '/conversations' },
  { question: '¿Cómo hago que el bot responda automáticamente?', answer: 'Crea o revisa un flujo, configura su disparador y publica los cambios. Confirma también que el canal y las condiciones de activación coincidan.', path: '/flow-manager' },
  { question: '¿Dónde veo clientes y oportunidades?', answer: 'En el área Clientes puedes abrir Contactos, Leads, Pipeline y Cotizaciones desde el menú lateral.', path: '/crm' },
  { question: '¿Cómo cambio quién puede usar una función?', answer: 'La visibilidad depende del rol y los permisos de cada miembro. Revisa los permisos del equipo en Ajustes.', path: '/settings' },
];

export const Support = () => {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const query = search.trim().toLocaleLowerCase('es');
  const visibleGuides = useMemo(() => guides.filter(item =>
    !query || `${item.title} ${item.description} ${item.category}`.toLocaleLowerCase('es').includes(query)
  ), [query]);
  const visibleFaqs = useMemo(() => faqs.map((faq, index) => ({ ...faq, index })).filter(faq =>
    !query || `${faq.question} ${faq.answer}`.toLocaleLowerCase('es').includes(query)
  ), [query]);

  return (
    <PageContainer>
      <PageHeader title="Ayuda y soporte" description="Guías prácticas para configurar y usar tu CRM." icon={LifeBuoy} />
      <PageBody>
        <div className="mx-auto w-full max-w-6xl space-y-8">
          <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white px-5 py-6 dark:border-slate-700 dark:bg-slate-900 sm:px-8">
            <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-16 h-52 w-52 rounded-full bg-accent-500/10 blur-3xl" />
            <div className="relative max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full bg-accent-500/10 px-3 py-1 text-xs font-semibold text-accent-700 dark:text-accent-300"><BookOpen className="h-3.5 w-3.5" /> Centro de ayuda</span>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">¿Qué quieres resolver?</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Busca una guía o explora las tareas más comunes del sistema.</p>
              <div className="mt-4 max-w-xl"><SearchBar value={search} onChange={event => setSearch(event.target.value)} onClear={() => setSearch('')} placeholder="Buscar conexiones, chats, leads..." /></div>
            </div>
          </section>

          <section aria-labelledby="help-guides-heading">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div><h2 id="help-guides-heading" className="text-lg font-semibold text-slate-900 dark:text-white">Guías por tema</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Accesos y orientación para las tareas de cada área.</p></div>
              <span className="text-xs font-medium text-slate-400">{visibleGuides.length} guías</span>
            </div>
            {visibleGuides.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleGuides.map(({ title, description, icon: Icon, path, category }) => (
                <button key={title} type="button" onClick={() => navigate(path)} className="group rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500">
                  <Card className="h-full transition-colors group-hover:border-accent-400/60">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-500/10 text-accent-600 dark:text-accent-400"><Icon className="h-5 w-5" /></span>
                      <div className="min-w-0"><span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{category}</span><h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{title}</h3><p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{description}</p><span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-accent-600 dark:text-accent-400">Abrir sección <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span></div>
                    </div>
                  </Card>
                </button>
              ))}
            </div> : <Card className="py-8 text-center"><Search className="mx-auto h-6 w-6 text-slate-300" /><p className="mt-2 text-sm text-slate-500">No encontramos guías con esa búsqueda.</p></Card>}
          </section>

          <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
            <div>
              <div className="mb-4"><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Preguntas frecuentes</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Respuestas rápidas a dudas habituales.</p></div>
              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
                {visibleFaqs.map(({ question, answer, path, index }) => <div key={question} className="px-4 sm:px-5">
                  <button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)} className="flex w-full items-center justify-between gap-3 py-4 text-left text-sm font-semibold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500 dark:text-slate-100">
                    {question}<ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${openFaq === index ? 'rotate-180' : ''}`} />
                  </button>
                  {openFaq === index && <div className="pb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300"><p>{answer}</p><button type="button" onClick={() => navigate(path)} className="mt-2 inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline dark:text-accent-400">Ir a la sección <ArrowRight className="h-3.5 w-3.5" /></button></div>}
                </div>)}
                {visibleFaqs.length === 0 && <p className="p-5 text-sm text-slate-500">No encontramos preguntas con esa búsqueda.</p>}
              </div>
            </div>

            <Card className="h-fit border-accent-500/20">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-500/10 text-accent-600 dark:text-accent-400"><Headphones className="h-5 w-5" /></span>
              <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">¿Necesitas más ayuda?</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">Escríbenos y cuéntanos qué necesitas resolver.</p>
              <a href="mailto:support@sparkbot.io?subject=Ayuda%20con%20SparkBot" className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent-500 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-accent-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2"><CircleHelp className="h-4 w-4" /> Contactar soporte</a>
            </Card>
          </section>
        </div>
      </PageBody>
    </PageContainer>
  );
};
