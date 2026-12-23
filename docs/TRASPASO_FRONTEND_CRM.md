# Traspaso del trabajo de frontend del CRM

## Encargo para la IA que recibe el proyecto

Continúa la renovación del frontend de SparkBots CRM en este repositorio. Empieza terminando V5. Conserva el estilo visual que el usuario aprobó en las páginas de conexiones y trabaja por entregas verificables. Lee este documento, AGENTS.md y PLAN_TRABAJO_FRONTEND_CRM.md antes de editar.

El objetivo es reducir la saturación de módulos y colores, unificar tipografía, diálogos y listados, reutilizar componentes y facilitar las tareas del cliente. El usuario espera cambios implementados y visibles en su navegador.

No reinicies el proyecto ni reemplaces los cambios existentes. Hay numerosos archivos modificados de esta conversación y de otros trabajos. Revisa el estado de Git y los cambios de cada archivo antes de intervenir. No uses restauraciones masivas, no elimines trabajo ajeno y no publiques ni despliegues sin autorización.

## 1. Entorno y referencias

- Repositorio local en C:/Users/Fabritcio PS/Documents/GitHub/Sparktree-Sparkbots.
- Frontend en frontend/, con React, TypeScript y Vite.
- Backend en backend/. Las preferencias de navegación tienen catálogo y validación en el servidor.
- Aplicación observada en http://localhost:5173.
- Shell de trabajo PowerShell. Usa rutas literales y comandos compatibles con Windows.
- La versión instalada de @tanstack/react-query observada fue 4.44.0. Usa las opciones correspondientes a esa versión, como isLoading en mutaciones y cacheTime. Confirma las dependencias actuales antes de modificar.
- Plan principal en docs/PLAN_TRABAJO_FRONTEND_CRM.md. La numeración vigente es V0–V8, aunque el usuario inicialmente llamó B0–B2 al primer bloque.
- El usuario invocó Taste. Si está disponible, consulta su flujo de diseño y adapta las propuestas a los componentes existentes.

## 2. Estado real al momento del traspaso

### Conexiones aprobadas por el usuario

Se rediseñaron WhatsApp, WhatsApp QR, WhatsApp Cloud API, Telegram, Messenger, Instagram y TikTok. Se eliminaron banners redundantes, compactaron tarjetas y pasos, estandarizaron estados y reutilizaron componentes.

Archivos de referencia dentro de frontend/src/

- modules/inbox/components/ConnectionSetup.tsx contiene la estructura común, ChannelHeading, ChannelGuide y SetupSteps.
- modules/inbox/components/SocialConnectionConfig.tsx comparte la presentación de Instagram, Messenger y TikTok.
- modules/inbox/components/ConnectionLayout.tsx contiene EcosystemStatus.
- modules/inbox/pages/TelegramConfig.tsx.
- modules/inbox/pages/WhatsAppQR.tsx y WhatsAppAPI.tsx.
- components/layout/Header.tsx y breadcrumbs.ts.

El usuario aprobó explícitamente el resultado visual de estas conexiones después de comprobarlo en Chrome. TikTok sigue informando que la autorización no está habilitada. No conviertas esa limitación en un botón que prometa conectar.

En QR se decidió generar el código bajo una acción explícita para evitar reiniciar una sesión después de desconectar. En Telegram, reemplazar una conexión previa exige confirmación porque implica eliminarla. Mantén estas consecuencias claras.

### V3 y V4 implementadas parcialmente

V3 incluye un Modal más sobrio, tamaños por tarea, pie fijo y bloqueo durante guardado. Dropdown y KebabMenu usan un comportamiento común de posicionamiento y teclado. Escape cierra primero el selector y después el diálogo. Los anuncios se difieren mientras se está editando.

V4 incluye una barra común de búsqueda, filtros, orden y vista en Clientes y Cotizaciones. Ambas presentaciones comparten datos, acciones y paginación. La preferencia de vista se guarda localmente por usuario, empresa y módulo.

Archivos principales

- components/ui/Modal.tsx, ConfirmDialog.tsx, Dropdown.tsx, KebabMenu.tsx y Tooltip.tsx.
- components/ui/usePopupMenu.ts, CollectionToolbar.tsx y rowIdentity.ts.
- components/ui/ResponsiveList.tsx, DataTable.tsx y ViewToggle.tsx.
- utils/themePortal.ts.
- modules/crm/pages/Clients.tsx y Cotizaciones.tsx.
- modules/tasks/pages/Tasks.tsx.
- components/AnnouncementPopup.tsx y components/ui/CustomNotification.tsx.

Validación realizada

- Chrome de escritorio con 3979 clientes.
- Selección conservada entre tabla y cuadrícula y al regresar.
- Filtro de Instagram conservado al cambiar de vista y limpieza posterior.
- Apertura y cancelación de edición de cliente desde el menú.
- Formulario de tarea y selección de prioridad por teclado.
- Escape por capas y selector que respeta el pie del formulario.
- Cotizaciones sin registros y filtros al 200 % de zoom. Se restauró el zoom al terminar.

Pendientes de cierre de V3 y V4

- Guardado fallido y recuperación de datos en un entorno de prueba.
- Colección de cotizaciones con registros y varias páginas.
- Teléfono físico, temas y perfiles distintos.
- El listado de Tareas seguía fallando al cargar. No atribuirlo al diseño ni declararlo resuelto sin investigar.
- La última comprobación global de TypeScript registrada dio 339 errores en el proyecto. Los archivos filtrados de esta entrega no mostraron errores en esa comprobación. Esto no equivale a una compilación global satisfactoria. Obtén una línea base nueva.

### V5 está iniciada y NO terminada

Se leyó el plan, se investigó la navegación y se creó frontend/src/components/layout/navigationItems.ts como borrador de catálogo agrupado.

Ese archivo todavía no está conectado al Sidebar. Al verificar el traspaso, Sidebar.tsx seguía definiendo su catálogo anterior y abriendo todos los grupos inicialmente. El hook useNavigationPreferences todavía utilizaba una clave local identificada solo por empresa. No presentar V5 como implementada.

La ejecución de V5 se interrumpió antes de integrar, compilar o validar el borrador. Revísalo por completo, incluidos imports y compatibilidad de tipos. Es un punto de partida editable.

## 3. V5 · Plan de ejecución

### Paso 1. Inventario y línea base

1. Revisa Git, AGENTS.md, los archivos modificados y las instrucciones locales aplicables.
2. Abre las rutas actuales en el navegador autenticado y registra qué menú aparece.
3. Lee Sidebar, Header, breadcrumbs, navigationCatalog, useNavigationPreferences y la pantalla NavigationPreferences.
4. Compara los permisos de ruta, permisos efectivos y catálogo del servidor.
5. Identifica los cambios previos de otros trabajos y conserva su comportamiento.

Archivos adicionales que deben revisarse

- frontend/src/modules/auth/constants.tsx.
- frontend/src/hooks/useNavigationPreferences.ts.
- frontend/src/modules/settings/components/NavigationPreferences.tsx.
- frontend/src/components/layout/navigationCatalog.ts.
- frontend/src/components/layout/sidebarVisibility.ts.
- frontend/src/services/queryKeys.ts.
- frontend/src/services/domains/navigationPreferences.ts.
- backend/src/modules/users/navigationCatalog.ts.
- backend/src/modules/users/navigationPreferences.service.ts y navigationPreferences.routes.ts.
- frontend/src/App.tsx.

### Paso 2. Integrar el menú simplificado

Implementa cinco accesos de trabajo y Más, sujetos a permisos.

| Acceso | Destinos |
|---|---|
| Inicio | Mi día para operación y Resumen para dirección |
| Conversaciones | Bandeja omnicanal |
| Clientes | Contactos, Clientes potenciales y Leads |
| Ventas | Embudo, Cotizaciones, Catálogos y Pedidos |
| Trabajo | Tareas, Calendario y Recordatorios |
| Más | Canales, Informes, Automatización, Marketing y Atención avanzada |

- Usa una fuente de datos compartida en lugar de duplicar etiquetas y rutas.
- Abre inicialmente solo el grupo de la ruta activa.
- Define una interacción consistente al cambiar de grupo y respeta las preferencias personales.
- Comprueba también el menú colapsado y el móvil.
- Mantén Super Admin separado y limitado a sus permisos.
- Mantén accesibles cuenta, cierre de sesión, ajustes, ayuda y notificaciones.
- Los grupos con un único destino pueden funcionar como accesos directos para ahorrar pasos.
- No cambies automáticamente la página de inicio autenticada sin comprobar los roles y las rutas de retorno.

### Paso 3. Resolver agrupaciones y destinos

- Mantén Leads y Clientes potenciales como vistas distintas dentro de Clientes. Se observaron fuentes y poblaciones diferentes. No fusionar datos, contadores ni identificadores.
- Agrupa Analíticas y Reportes bajo Informes manteniendo sus vistas.
- Agrupa respuestas internas y plantillas de Meta manteniendo permisos y estados de aprobación.
- Lleva módulos secundarios a Más sin retirar sus rutas.
- Comprueba que administración de equipo, roles, facturación, auditoría, webhooks y proveedores de IA sean localizables desde Ajustes.
- Describe correo de acuerdo con su capacidad actual de redacción externa.
- Conserva el aviso de preparación de TikTok y el acceso a cuentas existentes.

### Paso 4. Preferencias personales

- Se detectó una clave local de preferencias basada únicamente en organizationId. Debe incluir también el usuario.
- Revisa las claves de React Query del hook y de NavigationPreferences para que lean y actualicen la misma entrada, separada por usuario y empresa.
- Mantén el servidor como fuente de verdad para los módulos ocultos.
- Revisa qué ocurre al cambiar de empresa, cerrar sesión o entrar con otro usuario.
- El catálogo del backend rechaza identificadores desconocidos. No agregues controles para ocultar rutas nuevas sin alinear ese contrato.
- Distingue visualmente Oculto por mí, Sin permiso y En preparación.
- Un módulo oculto por preferencia debe ser recuperable desde búsqueda o personalización si el usuario conserva permiso.
- Las preferencias nunca conceden permisos.

### Paso 5. Búsqueda, rutas y enlaces contextuales

- Sincroniza nombres y destinos del Header con el catálogo.
- La búsqueda debe localizar los destinos secundarios y respetar permisos.
- Revisa las consultas de búsqueda de contactos y conversaciones. Se observaron claves sin empresa ni usuario y enabled sin comprobación del permiso correspondiente.
- Actualiza breadcrumbs sin introducir enlaces a páginas inexistentes.
- Consolida /flows en /flow-manager y /knowledge-base en /knowledge-bases, preservando búsqueda, fragmento, historial esperado y enlaces antiguos.
- Revisa permisos de los alias antes de redirigir. El rol agent incluye la ruta singular de conocimiento, por lo que cambiarla exige comprobar el acceso de destino.
- Ofrece Conectar canal desde Inicio cuando corresponda y Canales desde la bandeja, según permisos.

### Paso 6. Verificar antes de cerrar

Recorre estas cinco tareas para administrador, vendedor o equivalente comercial y agente. Usa cuentas de prueba disponibles o una verificación de permisos con fixtures. No cambies roles reales para probar.

1. Llegar al trabajo del día o al resumen.
2. Abrir una conversación.
3. Encontrar un contacto o prospecto autorizado.
4. Abrir una tarea o una cotización según permiso.
5. Encontrar un canal, plantilla o informe desde Más o la búsqueda.

Además verifica

- Enlace directo a un módulo oculto personalmente.
- Módulo sin permiso ausente de los accesos y sin posibilidad de habilitarlo.
- Recuperación de un módulo oculto desde preferencias.
- Cambio de usuario y empresa sin preferencias mezcladas.
- Menú expandido, colapsado y móvil.
- Teclado, foco, Escape y estado activo de ruta.
- Rutas antiguas con parámetros y fragmentos.
- Ayuda, cuenta, ajustes y salida accesibles.
- Captura visual del resultado real en navegador.

V5 se puede cerrar cuando estos recorridos sean coherentes y quede documentada cualquier validación imposible. No afirmar que se validaron perfiles que no se pudieron usar.

## 4. Entregas posteriores

| Entrega | Trabajo | Evidencia para cerrar |
|---|---|---|
| V6 | Medir y mejorar carga, consultas, caché, renderizado y navegación con varias colecciones | Comparativa antes/después con dispositivo, volumen, usuario y ruta identificados |
| V7 | Extender los patrones aprobados al resto del CRM por familias | Registro de rutas migradas, estados de carga/error/vacío y revisión visual |
| V8 | Evaluar módulos adicionales mediante un piloto de negocio | Decisiones justificadas de añadir, agrupar, ocultar o mantener |

En V6 empieza midiendo Clientes, Conversaciones, Mi día y WhatsApp. Revisa carga de colecciones completas, paginación, consultas repetidas, aislamiento por empresa y renderizado de listas. No prometas una mejora de velocidad sin mediciones. Si hace falta modificar contratos del backend, documenta el cambio y prueba compatibilidad.

En V7 migra primero los módulos cercanos a los pilotos. Separa listados, formularios, páginas de detalle y configuraciones. Verifica permisos y acciones después de cada grupo.

En V8 prioriza vistas guardadas y seguimiento pendiente si el uso real lo justifica. No añadir módulos únicamente para completar el menú.

## 5. Convenciones obligatorias del repositorio

- Respeta AGENTS.md.
- Listados con LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY y LIST_CELL de components/ui/listStyles.ts.
- Acciones de fila mediante KebabMenu.
- Estados con los colores semánticos definidos en index.css, independientes del acento.
- Una tipografía coherente. Evita tamaños arbitrarios y font-mono decorativo.
- Modales mediante Modal. Confirmaciones destructivas mediante ConfirmDialog con variant danger y bloqueo durante operación.
- No uses confirm, alert ni prompt nativos.
- Notificaciones mediante useNotifications().addNotification().
- Usa la escala existente de capas y el contenedor de portal apropiado.
- Mantén datos introducidos cuando una operación falla y comunica el error con claridad.
- No ejecutes operaciones reales de conectar, desconectar, enviar mensajes, crear o borrar registros durante una revisión visual sin que estén dentro de la autorización del usuario.

## 6. Validación y comunicación de cada entrega

Comprueba versiones instaladas y ejecuta las verificaciones pertinentes. Puedes usar la comprobación de TypeScript del frontend para obtener una línea base y distinguir errores previos de los introducidos. El repositorio ya dispone de pruebas de visibilidad del menú y preferencias. Revísalas y adapta las que comprueben comportamientos reales.

No te limites a compilar. El usuario ya reportó cambios que no percibía en pantalla. Abre las rutas del servidor que realmente está usando y comprueba el resultado visual. Si la ventana muestra otra versión, investiga qué proyecto o servidor está sirviendo esa URL.

No guardes capturas con datos de clientes en el repositorio. Cuando documentes una prueba, registra el resultado y anonimiza datos personales.

Al terminar cada entrega, comunica qué ve distinto el cliente, qué se comprobó, qué sigue pendiente y actualiza docs/PLAN_TRABAJO_FRONTEND_CRM.md. No marques casillas de cierre solo por haber editado archivos.

## 7. Primer encargo concreto

Termina V5 a partir del borrador navigationItems.ts, integra menú, búsqueda, preferencias y rutas, y verifica el resultado en Chrome. Corrige los problemas que impidan esos recorridos. Después registra el estado real y continúa con V6 conforme al plan y a la autorización vigente.
