# Plan de trabajo del frontend de SparkBots CRM

**Decisión propuesta** · Empezar por lo que el cliente ve al abrir el CRM. Unificar la letra, reducir el color decorativo, eliminar encabezados repetidos y simplificar el paso entre tabla y cuadrícula. La primera entrega compara TikTok y WhatsApp con su versión actual. La segunda comprueba que las mismas reglas sirven para trabajar con clientes.

**Estado** · V0 con referencia de escritorio. V1 y V2 implementadas en las vistas piloto, con validación parcial. V3 y V4 implementadas con validación parcial en escritorio. V5 implementada (menú de 5 accesos + Más, acordeón por grupo activo, preferencias por usuario+empresa, alias /flows y /knowledge-base consolidados) — pendiente validación visual por perfiles en navegador. V6 iniciada: auditoría de carga en Clientes, Conversaciones, Mi día y WhatsApp. Implementado: nuevo endpoint `GET /api/conversations/contacts/paged` (items+total, search y sort en servidor) y Clientes en modo híbrido — la vista por defecto pagina en servidor sin descargar la colección completa; con filtros de canal/agente/estado o en Potenciales se mantiene carga completa + filtrado cliente (detectChannel no es portable a SQL). React Query en Clientes/Dashboard/WhatsAppLines con caché por org. Pendiente: medición comparativa en dispositivo real y extender paginación server-side a Cotizaciones si aplica. Las metas de rendimiento siguen pendientes de medición. V7 iniciada: auditoría de familias cercanas a los pilotos — CRM (Clients, Leads, Pipeline, Cotizaciones, Catalogs, Organizations, CRM) ya usa React Query con estados de carga/error/vacío; FlowManager migrado de fetch manual a `useQuery` con clave `queryKeys.flows.list(orgId)` compartida con ConnectionLayout (staleTime 60s, invalidación tras crear/editar/eliminar/duplicar). TeamManagement revisado: mantiene fetch manual porque su estado `error` se comparte con errores de formulario (invitar/rol); ROI bajo al ser pantalla de ajustes poco visitada. Hallazgo resuelto: `BusinessMetrics` (superadmin) mostraba métricas hardcodeadas (MRR, churn) sin endpoint backend — reemplazado por EmptyState "Métricas en preparación" hasta que exista el endpoint real. Tests: suite completa 119/119 en verde tras corregir tests obsoletos de Modal/ConfirmDialog/Tasks/MyDay (selectores y mocks desactualizados tras V3/V4, no bugs de producto).

[Auditoría de partida](AUDITORIA_PRODUCTO_FRONTEND_CRM.md) · [Antecedentes de coherencia](PLAN_COHERENCIA_FRONTEND.md) · [Convenciones del proyecto](../AGENTS.md)

## 1. Orden de entrega

Cada fila se puede pedir por su código. Las casillas indican el cierre de la validación, no solo la implementación.

| Entrega | Cambio que verá el cliente | Primera aplicación | Evidencia de cierre |
|---|---|---|---|
| [ ] V0 | Referencia de la experiencia actual | TikTok, WhatsApp, Clientes y Tareas | Capturas equivalentes, inventario de estilos y tiempos iniciales |
| [ ] V1 | Una sola tipografía y colores predecibles | Cabecera, menú, formularios y dos canales | Misma fuente efectiva, legibilidad y estados en ambos temas |
| [ ] V2 | Una sola cabecera útil por página | TikTok y líneas de WhatsApp | Ubicación, estado y acción accesibles en móvil y escritorio |
| [ ] V3 | Diálogos y menús previsibles | Desconectar Telegram, editar cliente y crear tarea | Tamaños por tarea, teclado, guardado y capas |
| [ ] V4 | Una barra de herramientas y dos vistas equivalentes | Clientes y Cotizaciones | Mismos registros, filtros y acciones al alternar |
| [ ] V5 | Menos destinos abiertos por defecto | Menú, búsqueda, ruta de navegación y preferencias | Cinco tareas localizables por perfil y enlaces anteriores operativos |
| [ ] V6 | Navegación rápida con varias colecciones | Clientes, Conversaciones, Mi día y WhatsApp | Comparativa por dispositivo, usuario y volumen |
| [ ] V7 | Aplicación al resto del CRM | Migración por familias de pantalla | Registro por ruta y revisión de incidencias |
| [ ] V8 | Decisión sobre extras | Piloto de negocio | Evidencia por módulo y decisión reversible |

V0 y V6 comparten mediciones. Cada entrega intermedia compara sus resultados con V0. Si el coste crece, se corrige en esa entrega. Los problemas de datos que puedan inducir a error se atienden en paralelo cuando se toque cada vista.

## 2. V0 · Registrar la situación de partida

Usar una organización de demostración con datos anónimos. Mantener iguales el zoom, tema, rol, filtros y registros al comparar. Obtener primero una referencia de 1366 × 768 y otra de 390 × 844. Incluir 320, 768, 1024 y 1440 px en la revisión adaptable. Revisar zoom al 200 % y textos largos.

| Pantalla | Tarea de referencia | Qué registrar antes y después |
|---|---|---|
| TikTok | Identificar si se puede conectar y volver a Conexiones | Repeticiones del título, alto anterior al primer contenido útil y claridad del bloqueo |
| WhatsApp | Distinguir la línea conectada de la que falló y abrir su gestión | Ancho usado, número legible, filas visibles y estados repetidos |
| Clientes | Buscar, filtrar, alternar vista, abrir ficha y volver | Clics, registros visibles, filtros perdidos, foco y posición al volver |
| Tareas | Crear una tarea y elegir responsable en el último campo | Scroll, menú recortado, validación y visibilidad de Guardar |
| Conversaciones | Abrir un chat, consultar la ficha y volver al borrador | Tiempo hasta poder escribir, saltos de posición y conservación del texto |

**Inventario visual** · Registrar por elemento la fuente realmente renderizada, tamaño, peso, interlineado, color, fondo, alto, separación y componente de origen. Comparar cabecera, menú, fila, tarjeta, campo, botón y diálogo. Distinguir diferencias intencionales de marca, estados y contenido generado por el usuario. El código permite localizar discrepancias, la captura y los estilos calculados confirman el resultado.

## 3. V1 · Tipografía, paleta y densidad

### Una familia activa para toda la interfaz

[La página inicial](../frontend/index.html) solicita tres familias y aplica `font-sans`. [Tailwind](../frontend/tailwind.config.js) asigna Inter a esa clase. [La hoja global](../frontend/src/index.css) parte de Outfit y [la personalización](../frontend/src/contexts/CustomizationContext.tsx) permite elegir otra familia. Esto puede producir diferencias entre la carga inicial, el contenido y las capas flotantes.

1. Usar `--font-family` como fuente común para Tailwind, raíz, controles nativos, portales y pantalla de carga. Mantener Outfit por defecto y respetar la preferencia guardada en toda la sesión. Revisar también gráficos y editores.
2. Cargar los pesos necesarios de la familia activa. Cargar otra cuando el usuario la elija. Conservar alternativas del sistema para fallos de carga y caracteres especiales. Comparar el primer render con la vista estable.
3. Sustituir tamaños aislados por estilos compartidos. Reservar monoespaciada para identificadores o datos que requieran alinear caracteres. No aplicarla a formularios completos.

| Función | Tamaño / interlineado de referencia en px | Peso | Aplicación |
|---|---|---|---|
| Título de pantalla | 20 / 28 | 700 | Un solo título principal |
| Sección o diálogo | 16 / 24 o 18 / 26 | 600–700 | Una jerarquía inferior al título |
| Texto, control y botón | 14 / 20 | 400–600 | Frases breves, mayúscula inicial |
| Nombre y celda | 14 / 20 | 700 y 400 | `LIST_PRIMARY` y `LIST_CELL` |
| Encabezado y dato secundario | 12 / 16 | 600 y 400 | `LIST_HEADER` y `LIST_SECONDARY` |
| Estado | Variante compartida legible | 600 | Revisar tamaños de `Badge` en la base, sin ajustes por página |

Implementar la escala con unidades relativas y respetar el tamaño elegido por el usuario. En [listStyles](../frontend/src/components/ui/listStyles.ts) ya existen las cuatro constantes. Corregir también las etiquetas internas de tarjetas móviles de `ResponsiveList`. Evitar mayúsculas sostenidas fuera de los encabezados previstos.

### Color y espacio

| Elemento | Regla para la entrega |
|---|---|
| Fondos y superficies | Fondo neutro, superficie principal y separador suave. Usar borde o sombra para separar niveles. Evitar tarjetas dentro de tarjetas para el mismo registro. |
| Acento configurable | Acción principal, selección y foco. Una acción dominante por contexto. Acciones secundarias neutras y destructivas identificadas con texto. |
| Estados | Usar `StatusBadge` o `Badge`. Verde #10B981, ámbar #F59E0B, rojo #F43F5E, azul #0EA5E9 y gris #64748B. Añadir etiqueta y comprobar contraste del texto sobre el fondo. |
| Marca de canal | Mantener el logotipo reconocible. Reservar el color de marca para el icono o autorización externa. Evitar repetirlo en borde, título, fondo y contador. |
| Ritmo | Escala de 4, 8, 12, 16, 24 y 32 px. Margen móvil de 12–16 y escritorio de 16–24. Alinear encabezado, filtros y resultados. Usar el radio del tema. |
| Densidad | Ajustar relleno y altura de fila según preferencia. Mantener la letra. Filas de referencia de 40, 48 y 56 px para una línea de texto. Permitir crecimiento cuando el contenido lo pida. |

**Cierre** · Cambiar la fuente y el acento con un diálogo abierto. Menú, portal, tabla, tarjeta y campos conservan la familia elegida. Los estados mantienen su significado. Objetivos de contraste de 4,5 a 1 para texto normal y 3 a 1 para controles y foco. Revisar tema claro, oscuro y barra lateral clara.

## 4. V2 · Cabecera y banners

[Header](../frontend/src/components/layout/Header.tsx) ya calcula la ruta de navegación y la oculta por debajo de 768 px. [PageHeader](../frontend/src/components/layout/PageHeader.tsx) añade otro bloque con patrón, título, descripción y acciones. Separar esas responsabilidades antes de retirar el bloque visual.

| Contexto | Cabecera propuesta | Primer contenido útil |
|---|---|---|
| TikTok en escritorio | Conexiones › **TikTok** en la barra superior | Estado «Autorización pendiente» y explicación breve junto a requisitos. Omitir el banner de marca y la repetición «Conexión de TikTok». |
| TikTok en móvil | Volver a Conexiones y título TikTok junto al menú | Estado debajo si falta ancho. Conservar búsqueda y acceso a cuenta. |
| WhatsApp | Conexiones › **WhatsApp** | Resumen «1 de 2 líneas conectadas» como ejemplo y Actualizar. Filas con nombre, número, método, estado y gestión. |
| Clientes | **Clientes** y acción Crear según permiso | Búsqueda, filtros y resultados. El contador pertenece a los resultados. |
| Conversaciones | Cabecera de la bandeja o del chat activo | Lista o mensajes. Respetar la vista de pantalla completa existente. |

**Regla de decisión** · Si el título ya identifica la vista, retirar el banner decorativo. Si una descripción enseña una tarea, ponerla junto a su control o en el primer uso. Si existe una incidencia que impide trabajar, mantener un aviso contextual que indique el impacto y el siguiente paso. El éxito temporal va en una notificación.

**Implementación gradual** · Añadir una presentación compacta a la estructura existente. La ruta anterior es un enlace y el destino actual tiene `aria-current`. Conservar un único `h1` en el contenido, visualmente oculto si la barra ya muestra el nombre. Trasladar acciones y metadatos antes de omitir `BannerPattern`. Mantener el diseño anterior en rutas pendientes. Revisar rutas largas y acceso directo desde notificaciones.

**Caso WhatsApp** · Con una línea por método, cada registro ocupa todo el ancho de su grupo. Cuando hay varias, usar filas comparables. Sin líneas, explicar las dos formas de conexión. Si falla una consulta, conservar el otro grupo y ofrecer reintento sin contar el fallo como cero.

**Cierre** · En 1366 × 768 se ve la información operativa sin atravesar dos títulos. En 320 px se identifica la página y se accede a la acción principal sin desplazamiento lateral. La barra superior mantiene su altura prevista o se actualiza el cálculo de espacio disponible para diálogos.

## 5. V3 · Modales, menús y avisos

La consistencia depende de que tareas comparables abran el mismo formato. Usar los tamaños existentes de [Modal](../frontend/src/components/ui/Modal.tsx), limitados por el ancho disponible.

| Tarea | Componente y ancho máximo de referencia | Ejemplo |
|---|---|---|
| Confirmar una consecuencia | `ConfirmDialog` sm · 384 px | Desconectar Telegram o TikTok, eliminar un registro. Variante danger e isLoading. |
| Edición breve | `Modal` md · 448 px | Editar nombre, teléfono y correo |
| Formulario con campos relacionados | lg · 512 px | Crear tarea con responsable y fecha |
| Detalle con secciones | xl · 576 px | Consultar ficha y seguimientos |
| Comparar columnas o previsualizar | full · 896–1024 px | Importar CSV y revisar correspondencias |
| Proceso que debe poder retomarse | Página con URL y retorno | Constructor de bots o edición prolongada de campaña |

- Unificar título, cierre, etiquetas, errores y pie. Cancelar a la izquierda y acción específica a la derecha. Reducir adornos desde la base, incluida la franja que hoy queda fuera de `decorated`. Mantener alto calculado con la cabecera, desplazamiento interno y pie accesible al abrir el teclado móvil.
- Usar `loading` durante guardado crítico. Conservar valores al fallar. Recuperar el foco al cerrar. Evitar que la primera pulsación de Escape cierre el formulario y su selector juntos.
- Aplicar las capas de [index.css](../frontend/src/index.css) a menús, modales y avisos. Resolver primero el portal de un selector dentro de un modal para que pertenezca a su capa y a su recorrido de foco. Un menú externo debe quedar detrás. Revisar los valores 9999 en Dropdown, Tooltip, KebabMenu y App.
- `Dropdown` para opciones, `KebabMenu` para acciones por fila y `Tooltip` para ayuda complementaria. Abrir hacia arriba cuando falte espacio. Añadir nombre accesible, estado expandido, navegación por teclado y alternativa táctil.
- Reservar `AnnouncementPopup` para anuncios relevantes. Evitar interrupciones al escribir. Usar `addNotification` para resultados breves y error junto al campo para correcciones. Mantener deduplicación y limitar el ancho del aviso en móvil.

**Cierre** · Abrir selector al final de un diálogo, recorrer con teclado, cancelar el selector, simular un error de guardado y volver al control de origen. Confirmar que no se pierden datos ni se duplica la acción.

## 6. V4 · Listado, tabla y cuadrícula

**Patrón de escritorio** · Primera línea con nombre, cantidad de resultados y acción principal. Segunda línea con búsqueda, Filtros con cantidad activa, orden y un único selector de vista. Debajo aparecen los filtros aplicados con «Limpiar». Paginación al final. Suprimir la segunda línea si no aporta controles útiles.

**Patrón móvil** · Búsqueda y botón Filtros. Agrupar opciones adicionales dentro del diálogo de filtros. Mostrar nombre, dato de contacto, estado y menú en la tarjeta. Los detalles secundarios se expanden. Conservar las acciones frecuentes a la vista.

| Vista | Cuándo usarla | Información prioritaria |
|---|---|---|
| Tabla | Comparar clientes, importes, responsables o fechas | Columnas alineadas y acciones al final |
| Lista móvil | Consultar, localizar y actuar con poco ancho | Una fila por registro, detalles bajo demanda |
| Cuadrícula | Identificar un producto por imagen o una ficha por contenido | Imagen útil, nombre, dato decisivo y acción. Ajustar columnas al espacio disponible. |
| Tablero | Mover oportunidades o tareas por etapa | Etapa, responsable, vencimiento y siguiente acción |

**Decisión por módulo** · Clientes y Cotizaciones conservan ambas vistas durante el piloto. Catálogos abre en cuadrícula. WhatsApp prioriza lista. Pipeline conserva tablero. Auditoría y registros técnicos priorizan tabla. Si dos vistas muestran exactamente lo mismo, medir el uso antes de retirar una.

### Contrato de reutilización

1. Una consulta y un conjunto de resultados por colección. Compartir búsqueda, filtros, orden, página, selección e identidad entre vistas. El cambio de presentación no debe disparar otra descarga. Reiniciar la página al filtrar y ajustar la página si se queda sin registros.
2. Extender [ViewToggle](../frontend/src/components/ui/ViewToggle.tsx) con nombre accesible, foco y `aria-pressed`. Guardar la preferencia por usuario, organización y módulo. Distinguir la adaptación temporal al ancho de la elección manual.
3. Definir columnas, prioridad móvil, acciones y permisos en un único esquema por módulo. Usar `DataTable`, `ResponsiveList` y `GridCard` como presentaciones. Exigir identificador estable. Reemplazar la clave por índice y el recurso a valores aleatorios. Al volver a escritorio, restaurar la vista elegida.
4. Componer una barra reutilizable con `SearchBar`, `Dropdown`, `CountBadge`, `ViewToggle` y `HeaderButton`. Extraerla cuando Clientes y Cotizaciones compartan el contrato. Evitar dos controles que cambien la misma vista.
5. Distinguir carga inicial, actualización, primera colección vacía, búsqueda sin resultados, fallo y falta de permiso. Usar `EmptyState` con Crear o Limpiar y `ErrorState` con Reintentar. Mantener visibles los datos previos durante la actualización de la misma colección.

**Cierre** · Buscar un cliente, filtrar, seleccionar registros, pasar a cuadrícula, cambiar el ancho, volver a tabla y abrir una ficha. Se conservan resultados, selección y permisos. El menú de fila no abre la ficha por accidente. En móvil se llega a la siguiente página. Comparar con 0, 1, 10 y 100 registros y nombres largos.

## 7. V5 · Reducir el menú y decidir qué añadir

El [menú actual](../frontend/src/components/layout/Sidebar.tsx) define 24 entradas principales de negocio repartidas en seis grupos antes del filtro de permisos, además de submenús. Los grupos empiezan abiertos. Probar cinco accesos de trabajo y un acceso a Más. Abrir solo el grupo activo y respetar las preferencias personales.

| Acceso | Contenido propuesto | Perfil que lo necesita |
|---|---|---|
| Inicio | Mi día para operación y Resumen para dirección | Cada rol empieza en su tarea más frecuente |
| Conversaciones | Bandeja, notas y respuestas rápidas | Atención y ventas |
| Clientes | Contactos, Prospectos y ficha con historial | Atención y ventas |
| Ventas | Embudo y Cotizaciones. Catálogos y Pedidos si se usan | Comercial y comercio |
| Trabajo | Tareas, Calendario y Recordatorios | Equipos con seguimiento |
| Más | Informes, Automatización, Canales, Marketing y Atención avanzada | Según permisos y configuración |

Mantener visibles cuenta, salida, ajustes, ayuda y notificaciones. Durante la configuración inicial ofrecer «Conectar canal» desde Inicio. Después, mostrar Canales desde Más y desde la bandeja. Mantener Super Admin separado.

| Decisión | Módulos | Condición para ejecutarla |
|---|---|---|
| Juntar accesos | Leads y Clientes potenciales bajo Prospectos | Comparar fuentes, permisos, identificadores y recuentos. Mantener vistas separadas si representan poblaciones distintas. |
| Agrupar | Analíticas y Reportes en Informes. Resumen CRM como pestaña contextual | Mantener filtros, exportación y periodo de cada vista |
| Agrupar | Plantillas de mensajes y de WhatsApp | Pestañas «Respuestas internas» y «Plantillas de Meta» con su estado de aprobación |
| Consolidar enlaces | /flows hacia /flow-manager y /knowledge-base hacia /knowledge-bases | Preservar parámetros, historial, enlaces guardados y permisos |
| Ocultar al inicio | SLA, Encuestas, Asignación, Horarios, Campañas y Promociones | Recuperables desde Más por quien tenga acceso. Ofrecer activación por objetivo. |
| Mover a Ajustes | Facturación, Equipo, Roles, Auditoría, Webhooks y proveedores de IA | Separar gestión de empresa y plataforma |
| Mostrar según disponibilidad | TikTok en preparación y correo como redacción externa | Mantener información útil y acceso a cuentas existentes. Evitar prometer conexión o envío confirmado. |

**Aplicación** · Actualizar juntos Sidebar, catálogo de navegación, búsqueda del Header, breadcrumbs y enlaces contextuales. Reutilizar preferencias y permisos actuales. Distinguir «Oculto por mí», «Sin permiso» y «Aún no disponible». Conservar accesos directos autorizados. Validar con agente, vendedor y administrador.

### Candidatos de ampliación

| Propuesta | Primera versión de bajo coste visual | Señal para invertir |
|---|---|---|
| Vistas guardadas | Dentro de Clientes o Tareas, guardar filtros personales | Los usuarios reconstruyen los mismos filtros cada día. Compartir entre dispositivos requiere persistencia. |
| Historial unificado | Ampliar la ficha con notas, tareas y conversaciones existentes | Se cambia de pantalla repetidamente para reconstruir una relación |
| Empresas y contactos B2B | Pestaña Empresas en Clientes | Varios contactos pertenecen a una misma cuenta comercial. Requiere relaciones reales, distintas de las organizaciones de plataforma. |
| Seguimientos pendientes | Filtro en Mi día con próxima acción y fecha | Se pierden oportunidades por falta de seguimiento. Requiere fechas y responsables fiables. |

Priorizar los dos primeros en el piloto. Registrar para cada propuesta problema, frecuencia, equipo afectado y si una vista existente lo resuelve. Una función nueva puede entrar como pestaña o filtro sin aumentar el menú.

## 8. V6 · Velocidad y varias colecciones simultáneas

Se considera colección un conjunto de registros como contactos, conversaciones, tareas o líneas de WhatsApp. Se cubren también varias conexiones de canal y sesiones distintas. La capacidad total de usuarios simultáneos requiere mediciones de servicios e infraestructura además del navegador.

### Objetivos iniciales de rendimiento

Son metas para contrastar con V0. Registrar versión, dispositivo, red, volumen, rol y caché fría o caliente. Repetir cinco veces cada recorrido en laboratorio y comparar mediana y peor caso. Para datos de uso real, evaluar el percentil 75 por dispositivo cuando haya muestra suficiente.

| Medida | Meta propuesta | Cómo observarla |
|---|---|---|
| Contenido principal visible | LCP ≤ 2,5 s | Primera apertura de Clientes y Conversaciones, móvil y escritorio por separado |
| Respuesta a la interacción | INP ≤ 200 ms en uso real | En laboratorio registrar por separado la demora al escribir, filtrar y abrir un menú |
| Estabilidad visual | CLS ≤ 0,1 | Revisar carga de fuentes, imágenes, contadores y sustitución de esqueletos |
| Cambio tabla a cuadrícula | ≤ 200 ms con datos presentes, sin solicitudes nuevas por el cambio | Desde pulsación hasta primer pintado de los mismos registros |
| Retorno a colección reciente | Datos en caché visibles en ≤ 500 ms | Abrir ficha y volver, conservando posición y filtros |
| Separación entre usuarios | Cero registros o preferencias ajenas visibles | Cambiar usuario y empresa con consultas en curso |

### Trabajo técnico por orden de impacto

- **Carga inicial** · Conservar rutas diferidas de App. Medir los paquetes descargados y cargar bajo demanda el editor de flujos, gráficos, importación y simulador donde corresponda. Evitar descargar todas las fuentes o montar decoración fuera de vista.
- **Colecciones grandes** · Clientes actualmente recorta en memoria los resultados cargados. Empezar con paginación y búsqueda en servidor donde exista soporte. Solicitar contrato de total, filtros y orden donde falte. No presentar una página parcial como total. Virtualizar solo listas cuyo coste de pintado lo justifique.
- **Consultas** · Usar [queryKeys](../frontend/src/services/queryKeys.ts) con empresa, colección, parámetros y usuario cuando los datos sean personales. Analíticas y Facturación emplean `analytics.full` con transformaciones diferentes. Compartir la respuesta base y derivar cada vista por separado o asignar claves distintas. Revisar los 30 segundos de vigencia global por tipo de dato.
- **Trabajo concurrente** · Cargar paneles independientes en paralelo. Cancelar búsquedas obsoletas cuando el transporte lo permita. Ignorar respuestas de un contexto anterior. Actualizar solo la colección afectada, pausar sondeos innecesarios y evitar suscripciones duplicadas al volver a una página.
- **Usuarios y canales** · Separar preferencias personales, borradores y filtros por ámbito. Revisar cambio de organización, salida y nueva sesión. Si falla QR, Cloud API sigue visible. Si falla una lista de Mi día, las demás siguen utilizables.

| Escenario de revisión | Resultado esperado |
|---|---|
| 1.000 y 10.000 registros de demostración, una página visible | El navegador mantiene acotadas las filas montadas. Medir memoria, solicitudes, bytes y tiempo hasta uso. |
| Clientes, Tareas y Conversaciones abiertas en pestañas distintas | Volver conserva el contexto. Registrar sondeos y coste de las pestañas inactivas. |
| Dos usuarios de una empresa editan o consultan un registro | Tras actualizar se ve el dato confirmado. Documentar si el servicio carece de sincronización o control de versiones. |
| Cambio de empresa con respuesta lenta y dos canales conectados | Sin mezcla de registros, estados, filtros ni totales. Reintento independiente por canal. |
| Móvil con red limitada, equipo de oficina y escritorio amplio | Acción principal accesible durante la carga parcial. Sin saltos que desplacen el control seleccionado. |

## 9. V7 · Despliegue por familias de pantalla

| Orden | Área | Qué reutilizar y qué corregir |
|---|---|---|
| 1 | Clientes, Prospectos, CRM, Cotizaciones, Pedidos y Promociones | Barra de lista, ficha, estado, menú y diálogo. Retirar puntuaciones y etiquetas inventadas en Leads. |
| 2 | Conversaciones, Correo, notas y notificaciones | Panel de detalle, compositor y avisos. Distinguir redacción externa de envío confirmado y revisar copia oculta. |
| 3 | Mi día, Tareas, Pipeline, Calendario y Recordatorios | Responsable, fecha y próxima acción. Conservar tablero y agenda cuando ayudan a trabajar. |
| 4 | WhatsApp, Instagram, Messenger, Telegram, TikTok y conexiones | Cabecera compacta y estados reales. Separar flujos activos del espacio de los asignados a un canal. |
| 5 | Constructor, plantillas, catálogos, campañas, reglas, horarios, SLA, encuestas y conocimiento | Formularios, pasos largos y previsualización. Impedir que productos de ejemplo se publiquen como reales. |
| 6 | Inicio, Informes, Facturación, Planes, Uso y Pagos | Métricas con fuente y periodo. Retirar tendencias aleatorias y distinguir estimación de cargos reales. |
| 7 | Ajustes, acceso, equipo, roles, ayuda, integraciones técnicas y administración global | Formularios y permisos. Mantener separados los roles de empresa y plataforma. |

Por familia, elegir una ruta de referencia y aplicar el patrón a las demás tras revisar la primera. Registrar en el catálogo cada componente con propósito, variantes, estados, consumidor de referencia y límites. Si una excepción solo cambia color o margen, resolverla en el estilo compartido. Si cambia el trabajo, documentar la variante. Mantener la versión anterior disponible durante la migración y retirar duplicaciones al completar sus consumidores.

## 10. V8 · Piloto y cierre

Propuesta de piloto de dos a cuatro semanas con cuatro a seis negocios. Incluir atención por WhatsApp, ventas con cotizaciones y negocios que trabajan con citas. Comparar las mismas tareas de V0 por perfil, sin explicar previamente dónde están las acciones.

- Registrar tareas completadas sin ayuda, tiempo, errores, retrocesos, uso de búsqueda y módulos recuperados desde Más. Separar ausencia de uso de falta de permiso o de configuración.
- Meta inicial de mejora del 20 % en la mediana de tiempo para localizar la acción principal, sin reducir la tasa de finalización por perfil. Documentar resultados por tarea y tamaño de muestra. Con pocos participantes, usar los resultados como señal cualitativa.
- Si un acceso esencial se vuelve difícil de encontrar, restaurarlo para ese perfil. Si dos accesos llevan al mismo resultado, conservar uno y redirigir el otro. Antes de retirar una función revisar dependencias, estacionalidad y evidencia de uso.
- Para cerrar cada entrega, comprobar tema, teclado, zoom, pantallas pequeñas, carga, error, vacío y permisos aplicables. Si aparecen datos de otra empresa, pérdida de trabajo o una tarea crítica inaccesible, revertir el cambio afectado y registrar la causa.

### Registro de ejecución

| Entrega y ruta | Perfil y pantalla | Antes | Después | Evidencia y decisión |
|---|---|---|---|---|
| V0–V2 · TikTok | Administrador, Chrome 1366 × 768 | Panel exterior desde y≈259, título repetido y estado rojo | Cuenta desde y≈160, título en la barra y autorización pendiente | Se recuperan unos 99 px. El panel de flujos aclara el alcance del canal. |
| V0–V2 · WhatsApp | Mismo entorno | Grupos desde y≈337, conteos y etiquetas repetidos | Grupos desde y≈216, resumen y botón Actualizar | Se recuperan unos 121 px. Visibles una línea con error y otra conectada. |
| V0 · Clientes | Administrador, escritorio | Carga del directorio | Se observó el directorio con 3979 clientes | Pendientes tiempos, filtros, selección y cambio de vista |
| V0 · Tareas | Administrador, escritorio | Breadcrumb Tasks y error al consultar tareas | Breadcrumb Tareas y mismo error | Investigar la carga por separado. No se pudo evaluar el listado. |
| V3 · Clientes y Tareas | Administrador, Chrome de escritorio | Menús sobre el pie y cierres simultáneos | Editor de cliente md, tarea lg y acciones fijas | Se abrió y canceló la edición desde el menú de fila. En Nueva tarea se eligió prioridad por teclado. Escape cierra primero el selector. El listado de Tareas sigue sin cargar. |
| V4 · Clientes | Administrador, 3979 registros | Dos implementaciones con acciones diferentes | Barra, columnas y menú compartidos | Se conservó una selección entre tabla y cuadrícula. Se aplicó el filtro Instagram, se alternó la vista y se limpió el filtro. El directorio volvió a la página 1 de 498. |
| V4 · Cotizaciones | Administrador, sin registros, zoom 100 % y 200 % | Resumen con cinco tarjetas vacías y cuadrícula sin paginación | Estado vacío, filtros y orden compartidos, paginación común | Al 200 % se comprobó el selector con desplazamiento y el pie visible. Falta probar una colección con datos y varias páginas. |

Las posiciones aproximadas provienen de capturas en sesión con la barra del navegador incluida. No se guardaron imágenes de clientes en el repositorio. Quedan pendientes móvil, tableta, zoom, otros roles, cambio de tema y fuente con diálogo abierto, contraste medido, conexión activa de TikTok, errores parciales de consulta, canales vacíos y el recorrido de Conversaciones. No hay mediciones de velocidad en esta entrega.

**Estado de V3 y V4** · Pilotos implementados y comprobados parcialmente. Para cerrar quedan las pruebas de guardado fallido con datos de prueba, permisos de otros perfiles, teléfono físico y cotizaciones con registros. V5 abordará la navegación general.

