# Auditoría de producto y frontend del CRM

## Resumen ejecutivo

La aplicación ya cuenta con una base útil de componentes compartidos, sobre todo para encabezados, botones, tablas, filtros, estados y diálogos. El problema principal no es la falta de componentes: es que hay demasiadas áreas visibles a la vez, varias rutas se solapan y algunas pantallas muestran información estimada o local como si fuera una función completa del producto. La recomendación es reducir la carga inicial mediante navegación por tareas y niveles de madurez, y corregir primero los puntos que pueden afectar la confianza del cliente.

Esta auditoría revisa el código del frontend, sus rutas, componentes comunes, diálogos y algunos recorridos de datos. Permite confirmar qué hace el código y encontrar riesgos de presentación. No sustituye entrevistas, analítica de uso ni pruebas con datos reales; por eso las propuestas de visibilidad deben contrastarse con clientes antes de retirar funciones.

## Alcance y método

- Se revisaron las rutas declaradas en `frontend/src/App.tsx`, los grupos del menú lateral, las páginas bajo `frontend/src/modules` y los componentes de `frontend/src/components`.
- Se buscaron usos de componentes de UI, modales, confirmaciones, menús, pop-ups, acceso a API, almacenamiento local, datos de ejemplo y estados de error.
- Los conteos son una fotografía del código: 62 declaraciones de ruta en `App.tsx`; 46 usos de `Modal` en 27 archivos; 18 usos de `ConfirmDialog` en 16 archivos; y 85 usos de `Dropdown` en 29 archivos. Los usos de pruebas están excluidos de los conteos de UI.
- “Funcional” significa que el frontend tiene una ruta y una interacción conectada visible en código. No afirma que cada integración esté desplegada ni que todos los endpoints y permisos funcionen en producción.

## Diagnóstico

| Área | Evaluación | Evidencia y consecuencia |
|---|---|---|
| Reutilización | Parcialmente buena | Encabezados, botones, dropdowns y diálogos se comparten mucho. Los listados se comparten menos: `DataTable` aparece en 14 archivos, `ResponsiveList` en 4 y `GridCard` en 2. Varias páginas aún dibujan formularios, tarjetas y estados vacíos por su cuenta. |
| Coherencia visual | Irregular | Existen tokens y constantes para texto de listado, pero hay páginas extensas con patrones propios. El menú ofrece muchos conceptos al mismo nivel, así que la jerarquía visual no ayuda a elegir qué hacer primero. |
| Capacidad funcional | Amplia, con límites | Muchas áreas usan React Query y endpoints reales. Otras usan persistencia local, datos predeterminados o aproximaciones. La interfaz no siempre distingue esos límites con suficiente claridad. |
| Sobrecarga de producto | Alta para un cliente estándar | El menú de cliente mezcla CRM, productividad, ventas, automatización y canales. La suma de accesos visibles y subaccesos se acerca a 30 destinos antes de contar ajustes, soporte y notificaciones. |
| Mantenibilidad | Riesgo medio/alto | Algunas pantallas concentran demasiadas responsabilidades: Conversaciones (4.449 líneas), Templates WhatsApp (1.444), Clientes (1.280), Recordatorios (1.124) y Notificaciones (1.039). Esto dificulta revisar cambios y mantener comportamientos uniformes. |

## Inventario de módulos y valor para clientes

### Trabajo diario y CRM

| Módulo / ruta | Valor de negocio | Lectura del frontend | Recomendación de producto |
|---|---|---|---|
| Dashboard `/` | Ver salud del negocio y entrar a tareas prioritarias | Reúne métricas, actividad y accesos; varios requests tienen fallback silencioso | Mantener como inicio, priorizar pendientes y explicar periodo/origen de cada métrica |
| Mi día `/my-day` | Organizar conversaciones, tareas y SLA del agente | Cola de trabajo enfocada al rol | Mantener como puerta de entrada para agentes y equipos de atención |
| Conversaciones `/conversations` | Atender clientes desde canales conectados | Es el flujo de mayor valor diario y una de las páginas más grandes; incluye muchas acciones y modales | Mantener como módulo principal; dividir internamente por paneles y recorridos sin quitar capacidad |
| Clientes `/clients` | Guardar y consultar personas y empresas | CRUD, búsqueda, selección, acciones y ficha; la misma página cambia de modo | Mantener como núcleo; separar claramente cliente actual de prospecto en términos y filtros |
| Clientes potenciales `/clients/potentials` | Ver prospectos | Reutiliza la página de clientes con `defaultTab="potentials"` | Unificar con Leads bajo una sección “Contactos” y una vista/filtro de etapa |
| Leads `/leads` | Priorizar y dar seguimiento a prospectos | Consulta CRM y edita contactos; `mapLead` completa campos como score 85, etiqueta HOT LEAD, interacciones 1 e `isHappyPath: true` como valores por defecto | Corregir datos derivados para que no parezcan mediciones reales; explicar fuente y criterios de puntuación |
| Resumen CRM `/crm` | Resumen de relaciones y oportunidades | Ruta separada, pero no aparece como entrada principal del menú lateral | Integrarlo como pestaña contextual de Contactos/Ventas o quitar la ruta de la navegación principal |
| Pipeline `/pipeline` | Seguir oportunidades hasta cierre | Vista de etapas, formularios y estados; soporta varias vistas | Mantener para ventas; poner siguiente acción, responsable y antigüedad de oportunidad en primer plano |
| Tareas `/tasks` | Coordinar trabajo del equipo | CRUD, filtros y asignaciones | Mantener como herramienta horizontal; incluir contexto del cliente y oportunidad en cada tarea |
| Calendario `/calendar` | Coordinar citas y fechas | Tiene consultas y mutaciones para eventos | Mantener si el negocio agenda citas; agrupar junto a Tareas en “Trabajo” |
| Recordatorios `/reminders` | Programar seguimientos | Flujo CRUD amplio, página extensa y formulario de creación independiente | Mantener el caso de uso, pero integrar seguimientos simples en ficha/cola y dejar la página como vista de gestión |
| Correo `/email` | Redactar mensajes de correo | Abre `mailto:` para enviar; el historial y las firmas se guardan en `localStorage` del navegador. El registro se agrega antes de que el usuario confirme el envío y el campo BCC no se incluye en el enlace `mailto:` | Renombrar y explicar “Abrir en tu aplicación de correo”; no presentarlo como bandeja ni comprobante de entrega. Incluir BCC y registrar como enviado solo con una integración que pueda confirmar el resultado |

### Ventas y crecimiento

| Módulo / ruta | Valor de negocio | Lectura del frontend | Recomendación |
|---|---|---|---|
| Cotizaciones `/cotizaciones` | Preparar propuestas | CRUD, estados, lista y detalle | Mantener dentro de Ventas, vincular cada cotización con contacto y oportunidad |
| Catálogos `/catalogs` | Presentar productos o servicios | Página de gestión y editor propio | Útil para comercio y servicios; ofrecerlo solo cuando el cliente lo active |
| Pedidos `/orders` | Seguir compromisos de venta | Consulta, creación y eliminación con mutaciones | Mantener para empresas que reciben pedidos; mostrar relación con cotización y cliente |
| Promociones `/promotions` | Administrar descuentos/ofertas | Consulta y mutaciones de alta y borrado | Módulo opcional; puede vivir dentro de Ventas o Marketing |
| Campañas `/campaigns` | Ejecutar campañas | Flujo propio y actualización de envíos | Avanzado y de alto valor para marketing; requiere transparencia de canal, audiencia, consentimiento y estado de entrega |
| Analíticas `/analytics` y Reportes `/reports` | Medir resultados | Rutas separadas; no hay acceso de primer nivel a Reportes en el menú visible | Consolidar bajo “Informes” y retirar cifras sin procedencia o periodo definido |
| Facturación `/billing` | Comprender costos | Usa datos de Analytics, fija el plan en S/ 189.90, estima distribución de mensajes 15/10/5 y muestra tendencias aleatorias con `Math.random()` | Prioridad máxima: no mostrar estimaciones como facturación real; separar plan, consumo medido y estimación, o deshabilitar la sección hasta tener datos confiables |
| Planes y Pagos `/billing/plans`, `/billing/payments` | Gestionar suscripción y cobros | Consultas y acciones de suscripción/facturas | Mantener en Ajustes/Facturación, visible solo a responsables de cuenta |
| Uso `/billing/usage` | Entender consumo y límites | Consulta de uso por API | Mantener como administración, no como destino de trabajo diario |

### Atención, automatización y canales

| Módulo / ruta | Valor de negocio | Lectura del frontend | Recomendación |
|---|---|---|---|
| WhatsApp `/whatsapp`, `/whatsapp-qr`, `/whatsapp-api` | Conectar líneas y atender clientes | Hay lista de líneas, conexión QR y configuración Cloud API por separado | Agrupar bajo “Canales”, pero distinguir conexión, administración de números y plantillas como tareas |
| Templates de WhatsApp `/whatsapp-templates` | Gestionar plantillas Meta | Página amplia con varios diálogos; específica de canal | Mostrar dentro de WhatsApp, no como un módulo IA de nivel equivalente |
| Instagram `/instagram-config`, Messenger `/facebook-config` | Conectar mensajería Meta | Comparten `MetaConnectionConfig`, OAuth, requisitos y estados | Buena reutilización funcional; unificar bajo Canales y describir qué cuenta/permisos serán necesarios |
| Telegram `/telegram-config` | Conectar bot | Flujo real de creación de bot, token, validación y desconexión | Avanzado; ocultar detalles técnicos hasta que el usuario elija Telegram |
| TikTok `/tiktok-config` | Conectar mensajes de TikTok | La propia interfaz informa que OAuth aún no está habilitado | No presentarlo al cliente como integración conectable; mantenerlo en “En preparación” o desactivar su acceso principal |
| Constructor de Bots `/flow-manager` y `/flows` | Crear automatizaciones | Ambas rutas cargan el mismo `FlowManager`; hay selector de catálogo con IDs y productos `mock-*` | Una sola ruta canónica; reemplazar el mock por catálogos reales o señalar claramente el modo de demostración y bloquear persistencia de IDs ficticios |
| Plantillas de mensajes `/message-templates` | Reutilizar respuestas | CRUD de plantillas | Mantener junto a Conversaciones y automatizaciones; evitar duplicar conceptos con templates de Meta |
| Reglas de asignación `/assignment-rules` | Distribuir conversaciones | Tiene consultas, simulación y mutaciones | Función potente para equipos; mover a configuración de Atención o Automatización avanzada |
| Horarios `/business-hours` | Definir disponibilidad | CRUD de horarios | Mantener como configuración de Atención, no en primera línea de navegación |
| Base de conocimiento `/knowledge-base`, `/knowledge-bases` | Dar contexto a agentes y bots | Una página compartida se monta en dos rutas casi iguales | Una ruta única; conectar explícitamente con el bot/asistente y explicar límites de documentos/indexación |
| SLA `/sla` | Controlar tiempos de respuesta | Tiene políticas, intervalos, excepciones y métricas; es extensa | Mantener para operación de soporte; ocultar para equipos que no configuren niveles de servicio |
| Agentes `/agents` y Soporte `/support` | Configurar equipo o pedir ayuda | Agentes consulta usuarios/asignaciones; Soporte parece ser el canal de ayuda del producto | Separar claramente “Equipo de atención” de “Ayuda de SparkTree”; revisar cuál pertenece al menú del cliente |
| Encuestas `/surveys`, `/survey/:token` | Recibir satisfacción de clientes | Página de administración y endpoint público de respuesta | Mantener como complemento de Atención; entrar solo tras habilitar CSAT |
| Webhooks `/webhooks` | Integrar sistemas externos | Interfaz de integración técnica | Dejar en herramientas avanzadas para administradores o integradores |

### Administración de la plataforma

| Módulo / ruta | Destinatario | Recomendación |
|---|---|---|
| Ajustes `/settings` | Administrador del espacio | Conservar como centro único de equipo, marca y preferencias; separar ajustes básicos y avanzados |
| Roles y permisos `/roles-permissions` | Administrador | Mover dentro de Ajustes > Equipo y acceso |
| Organizaciones `/admin/organizations`, personal `/admin/staff` | Administrador de plataforma/organización | Asegurar que el menú y los permisos distingan administración del espacio de administración global |
| Notificaciones `/notifications` | Todos, con preferencias de administrador | El centro de notificaciones sí es transversal; reglas/categorías deben quedar en Ajustes |
| Auditoría `/audit-logs` | Administrador/auditor | Mantener en Administración avanzada |
| Proveedores IA `/ai/providers` | Administrador técnico | Mantener oculto a operadores; representar la configuración del proveedor como requisito del asistente, no como módulo de CRM diario |
| Empresas, métricas y logs `/superadmin/*` | Superadministrador de SparkTree | Ya están restringidos por rol en el grupo; nunca deben mezclarse con la navegación de clientes |

## Componentes reutilizables

### Reutilización comprobable

| Componente o familia | Uso observado | Evaluación |
|---|---:|---|
| `PageContainer`, `PageBody`, `PageHeader` | 46–47 archivos cada uno | Base extendida y útil; falta controlar ancho/densidad de contenido para evitar que algunas vistas queden demasiado vacías o anchas |
| `HeaderButton`, `CountBadge`, `StatusBadge` | 25, 22 y 14 archivos | Reutilización correcta para acciones, contadores y estado; revisar que los estados de negocio compartan significado y color |
| `Modal` | 46 instancias, 27 archivos | Estándar común; integra límites de alto, scroll, foco y cierre bloqueado durante operaciones críticas |
| `ConfirmDialog` | 18 instancias, 16 archivos | Buen patrón para confirmación y borrado; basado en `Modal`; no se encontraron `window.confirm/alert/prompt` en el código de módulos |
| `Dropdown` | 85 instancias, 29 archivos | Muy reutilizado; es base para `Select` y `FilterSelect`, pero tiene riesgos de teclado/capas descritos abajo |
| `DataTable` | 19 instancias, 14 archivos | Tabla compartida con carga y paginación; el vacío es genérico y la clave de fila es el índice |
| `ResponsiveList` | 5 instancias, 4 archivos | Buena dirección para móvil, pero implementación más compleja y uso menor que las listas específicas |
| `KebabMenu` | 28 instancias, 21 archivos | Reutilizado para acciones de fila; usa portal y evita recorte por overflow |
| `SearchBar`, `ViewToggle` | 20 y 17 instancias | Patrones recurrentes y valiosos; filtros siguen siendo más divergentes |
| `EmptyState`, `ErrorState` | 23/14 y 22/19 instancias | Disponibles y usadas; algunas páginas implementan su propia versión, por lo que texto, tamaño y CTA varían |
| `LIST_HEADER`, `LIST_PRIMARY`, `LIST_SECONDARY`, `LIST_CELL` | Usados por listados compatibles | Buena regla de consistencia, pero su adopción no es total. Mantenerlos para texto de datos tabulares y de tarjetas |
| `MetaConnectionConfig` | Instagram y Messenger | Ejemplo claro de reutilización por composición con diferencias de requisitos/configuración |

### Riesgos concretos en componentes compartidos

1. `Dropdown`, `KebabMenu` y `Tooltip` usan `zIndex: 9999`; `TopProgressBar` y la capa global de notificaciones también usan valores `9999`. Esto desordena la escala documentada de overlays y puede poner menús por encima de diálogos. Conviene centralizar y definir una regla de capas.
2. `Dropdown` soporta Escape y botón accesible básico, pero el código no implementa navegación completa con flechas ni semántica explícita de lista/ opción. `KebabMenu` no declara `aria-haspopup` ni contiene un manejador Escape. `Tooltip` depende de mouse y no añade semántica `role="tooltip"`; se puede perder con teclado/táctil.
3. `ResponsiveList` usa `Math.random()` como identificador por defecto cuando una fila no trae `id/_id`. Esa identidad cambia en cada render y puede causar saltos de estado. El consumidor debería proveer `getId` o el componente exigir un ID estable.
4. `DataTable` usa el índice como clave de fila y las filas clicables son `<tr>` sin operación de teclado equivalente. Conviene aceptar `getRowId` y documentar cómo asociar botones/menús sin activar el clic de la fila.
5. `DataTable` y `ResponsiveList` tienen estados vacíos/carga integrados; eso facilita el uso, pero dificulta mostrar estados diferentes para “sin datos”, “sin resultados de filtro” y “falló la consulta”. El patrón de estado debería recibir un componente o acción, no solo un string.
6. Los diálogos tienen una base sólida, pero el estilo de `Modal` añade por defecto franja degradada, desenfoques y decoración. Para formularios frecuentes, `decorated={false}` o una variante compacta puede reducir ruido y acelerar lectura.

## Modales, pop-ups y feedback

### Sistema base

- `Modal.tsx`: diálogo estándar con tamaños, encabezado/cierre, cuerpo desplazable, pie opcional, `aria-modal`, `aria-labelledby`, foco inicial, trampa de foco, restauración de foco y bloqueo de cierre durante `loading`.
- `ConfirmDialog.tsx`: envoltorio para confirmar con variantes `danger`, `warning`, `info` y `success`; adecuado para acciones irreversibles o consecuencias importantes.
- `Dropdown.tsx`: selección y menú contextual compartido, renderizado en portal.
- `KebabMenu.tsx`: acciones secundarias de fila en portal.
- `Tooltip.tsx`: ayuda breve contextual; requiere mejoras para teclado/táctil.
- `CustomNotification.tsx` + `NotificationContext`: notificaciones toast de éxito/error/aviso, deduplicación y cierre automático.
- `AnnouncementPopup.tsx`: anuncio de SparkTree, se sirve desde backend, se marca visto por usuario y puede navegar a una CTA. Es una comunicación de producto, no un diálogo transaccional.

### Diálogos específicos que se deben mantener como casos de uso

Alta/edición de clientes, perfil de cliente, conversación desde CRM, importación CSV, envío/redacción de correo, creación de campaña, edición de pipeline/oportunidad, cotizaciones, tareas, recordatorios, reglas de asignación, horarios laborales, bases de conocimiento/documentos, templates de WhatsApp, desconexión de canales, eventos de calendario, pagos/planes y publicación de anuncios/notificaciones.

La recomendación no es eliminar estos modales por su número. Es reducir la variación: alta/edición simple en `Modal`, acción destructiva en `ConfirmDialog`, proceso largo o de varias secciones en una página/drawer con URL si necesita contexto, y mensaje de resultado por toast. Revisar cada flujo para evitar dos confirmaciones seguidas o un diálogo que duplique la página entera.

## Qué parece de más, qué conservar y qué validar

### Conservar como núcleo

Dashboard, Conversaciones, Contactos, Pipeline, Tareas y Ajustes. Son rutas que sostienen el recorrido diario de adquisición, atención y seguimiento. Calendario se conserva como parte de Trabajo si el equipo agenda reuniones.

### Agrupar en navegación secundaria

- Ventas: Cotizaciones, Catálogos, Pedidos, Promociones y Campañas.
- Atención: Horarios, Reglas de asignación, Agentes, SLA, Base de conocimiento y Encuestas.
- Canales: WhatsApp, Instagram, Messenger, Telegram y cualquier canal habilitado.
- Administración avanzada: Planes/Pagos/Uso, Webhooks, Roles, Auditoría y proveedores IA.

“Secundaria” significa que no compite en el primer nivel; no significa borrar el producto. Abrir la sección cuando el plan, rol o configuración del cliente la habilite.

### Consolidar o aclarar

- Leads y Clientes potenciales deben compartir una definición de etapa y una lista canónica. No deben parecer dos bases de prospectos separadas.
- CRM resumen y Pipeline/Contactos deben tener jerarquía explícita: resumen como pestaña/resumen, no una ruta que el usuario deba descubrir.
- `/flows` y `/flow-manager` deben redirigir a una sola ruta canónica.
- `/knowledge-base` y `/knowledge-bases` deben redirigir a una sola ruta.
- Email debe presentarse como redacción asistida con app externa si ese es el alcance previsto; el historial local no es una bandeja sincronizada.
- TikTok debe quedar en preparación hasta que OAuth y mensajería estén disponibles.

### No borrar sin datos

No se puede concluir que pedidos, campañas, SLA, encuestas o facturación “sobran” solo porque parezcan avanzados. Antes de retirarlos, recoger uso por rol/organización, entrevistas cortas con clientes, dependencias desde el inbox y requisitos comerciales/legales. La solución segura es moverlos de la navegación principal, no quitar rutas ni APIs.

## Propuesta para una experiencia menos cargada

### Navegación diaria

1. Inicio
2. Conversaciones
3. Clientes
4. Ventas
5. Trabajo
6. Más herramientas

Dentro de “Ventas” se agrupan Pipeline, Cotizaciones y los módulos opcionales de catálogo/pedidos/promoción/campañas. “Trabajo” agrupa Mi día, Tareas, Calendario y Recordatorios. “Más herramientas” contiene automatización, canales y analítica según permisos y activación.

### Activación gradual

- Mostrar el núcleo a toda organización y guiar el primer valor: importar/contactar clientes, conectar canal, responder y registrar seguimiento.
- Presentar extras mediante una pantalla de configuración por objetivos (“atender conversaciones”, “vender productos”, “gestionar citas”, “hacer campañas”), sin preseleccionar módulos basándose en datos personales.
- Respetar planes y RBAC en cada paso; las preferencias del sidebar solo esconden módulos, no deben conceder permisos.
- Dar acceso a una función avanzada desde el contexto donde tiene sentido: templates desde WhatsApp; base de conocimiento desde bot/agente; pagos desde Ajustes.

## Prioridades recomendadas

| Prioridad | Acción | Motivo |
|---|---|---|
| P0 | Eliminar tendencias aleatorias y cifras tarifarias/fijas de Billing; usar facturas/uso reales o etiquetar la pantalla como estimación configurable | La interfaz puede inducir a error sobre costos |
| P0 | Evitar valores predeterminados inventados en Leads (`85`, `HOT LEAD`, interacción y camino feliz) | Puede alterar prioridades y confianza en vendedores |
| P0 | Sacar los productos mock del flujo del cliente o marcarlos como ejemplo no persistible | Evitar automatizaciones que guardan IDs que no existen |
| P0 | Aclarar que Email abre un cliente externo y que “Enviados” es local; no implicar entrega confirmada | Evitar que el usuario crea que el CRM sincroniza correo |
| P1 | Reducir el primer nivel del menú y fusionar duplicados de rutas/vistas | Bajar costo de descubrimiento sin borrar capacidad |
| P1 | Definir un sistema único de listado, formulario y estados y migrar gradualmente las páginas divergentes | Mejora consistencia y reduce deuda de UI |
| P1 | Arreglar teclado, capas y etiquetas en Dropdown, KebabMenu y Tooltip; cambiar z-index `9999` por tokens | Accesibilidad y posibles conflictos con modales/toasts |
| P1 | Separar páginas monolíticas por responsabilidad (hooks de datos, presentación, formularios, subpaneles) | Facilita cambios, pruebas y revisión de permisos |
| P2 | Adoptar activación por objetivos/rol/plan y medir aperturas/acciones/retención | Saber qué módulos usar antes de decidir retirarlos |
| P2 | Validar escritorio, móvil y estados sin datos/error con 4–6 negocios de perfiles distintos | Asegurar que la organización elegida corresponde al uso real |

## Plan de ejecución sugerido

1. **Confianza:** resolver métricas, datos derivados y límites de Email/automatizaciones.
2. **Mapa de tareas:** acordar con clientes tres recorridos principales y traducirlos a navegación diaria.
3. **Consolidación:** unificar rutas duplicadas y nombres; mover avanzados a “Más herramientas”.
4. **Sistema UI:** corregir overlays y accesibilidad; luego estandarizar listados, formularios y estados.
5. **Piloto:** comparar tiempo para completar tareas, errores, módulos abiertos y módulos escondidos por rol durante 2–4 semanas.
6. **Decisión:** conservar, agrupar, ocultar por defecto o retirar solo con evidencia y revisión de dependencias.

## Referencias de código

- [Rutas](../frontend/src/App.tsx)
- [Menú lateral y grupos](../frontend/src/components/layout/Sidebar.tsx)
- [Catálogo de navegación personalizable](../frontend/src/components/layout/navigationCatalog.ts)
- [Modal](../frontend/src/components/ui/Modal.tsx)
- [ConfirmDialog](../frontend/src/components/ui/ConfirmDialog.tsx)
- [Dropdown](../frontend/src/components/ui/Dropdown.tsx)
- [KebabMenu](../frontend/src/components/ui/KebabMenu.tsx)
- [Tooltip](../frontend/src/components/ui/Tooltip.tsx)
- [Leads y valores derivados](../frontend/src/modules/crm/pages/Leads.tsx)
- [Facturación](../frontend/src/modules/billing/pages/Billing.tsx)
- [Correo](../frontend/src/modules/email/pages/Email.tsx)
- [Constructor de automatizaciones](../frontend/src/modules/automation/components/FlowBuilderContent.tsx)

