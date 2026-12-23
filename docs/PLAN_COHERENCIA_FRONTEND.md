# Plan de coherencia del frontend

## Objetivo

Reducir la sensación de que cada sección pertenece a un sistema distinto. El trabajo se enfoca en estructura, navegación, lenguaje visual y comportamiento consistente del frontend. Las pantallas conservarán las funciones actuales y las presentarán con patrones compartidos y predecibles.

## Problemas que atenderemos

- Encabezados, acciones, espacios, colores y densidad cambian entre pantallas similares.
- La navegación mezcla áreas relacionadas y no siempre indica con claridad dónde está el usuario.
- Tablas y tarjetas resuelven búsqueda, filtros, acciones y estados vacíos de distintas maneras.
- Formularios y modales varían en estructura, validación y feedback.
- Algunas pantallas presentan botones o filtros que no ejecutan una acción útil.
- La experiencia móvil depende demasiado de cada módulo y puede ocultar acciones o forzar desplazamiento horizontal.

## Principios del diseño

- Mantener una sola tipografía y los tokens de color, estado, espacio y foco existentes.
- Reutilizar componentes del proyecto antes de crear variantes nuevas.
- Mostrar acciones de acuerdo con los permisos y llevar cada acción a un destino real.
- Asegurar que carga, error, vacío, éxito y falta de permiso se entiendan por separado.
- Mantener etiquetas, estados y términos iguales cuando una acción significa lo mismo.
- Diseñar con contenido realista y comprobar escritorio, tablet y móvil.

## Referencias de producto

Estas referencias sirven para identificar patrones de interacción. Se adaptarán al modelo, la marca y las convenciones del proyecto. No son especificaciones para reproducir pantallas de terceros.

| Producto | Patrón observado en documentación oficial | Aplicación propuesta |
|---|---|---|
| HubSpot | Las páginas de objetos combinan registros, filtros, vistas guardadas, cambio entre tabla y tablero y acciones sobre los resultados. | En contactos, leads y cotizaciones, consolidar filtros y opciones de vista en una barra estable. Priorizar filtros compartibles y vistas guardadas después de confirmar permisos y modelo de persistencia. |
| Pipedrive | El pipeline hace visible cada etapa, actividad siguiente y oportunidad detenida, y relaciona tareas con oportunidades y contactos. | En pipeline y ficha, mostrar responsable, fecha y siguiente acción con jerarquía común. Mantener las alertas accionables desde el lugar donde aparecen. |
| Zoho CRM | Sus vistas de lista agrupan registros por criterios, admiten vistas propias y compartidas y permiten ordenar columnas y acciones en lote. | Empezar con filtros consistentes y selección por lote donde ya exista soporte. Diseñar vistas guardadas con alcance personal o de equipo explícito antes de añadir persistencia. |

Fuentes oficiales consultadas:

- [HubSpot — View and filter records](https://knowledge.hubspot.com/records/view-and-filter-records)
- [Pipedrive — Sales pipeline management](https://www.pipedrive.com/en/features/pipeline-management)
- [Pipedrive — Activities and goals management](https://www.pipedrive.com/en/features/activities-goals)
- [Zoho CRM — Managing List Views](https://help.zoho.com/portal/en/kb/crm/customize-crm-account/managing-module-views/articles/list-view)

## Módulos que podemos preparar para el futuro

Otros CRM incluyen módulos de previsión comercial, productos y listas de precios, pedidos y facturas, casos de soporte, agenda, gestión de cuentas, puntuación de leads y documentos. La presencia de estas funciones en otros productos sirve como referencia para evaluar la hoja de ruta, no como obligación de incorporar todas.

| Módulo | Valor para la empresa | Preparación frontend | Dependencias funcionales |
|---|---|---|---|
| Cuentas y empresas | Agrupar contactos, conversaciones y oportunidades de una misma empresa. | Página de cuentas con búsqueda y vista vacía informativa. | Modelo de cuenta, relaciones con contactos y permisos. |
| Pronóstico de ventas | Comparar oportunidades abiertas y ganadas por periodo, responsable y etapa. | Panel con filtros de periodo y equipo, aclarando el periodo seleccionado. | Fechas, moneda, reglas de probabilidad y agregaciones fiables. |
| Productos y servicios | Reutilizar artículos en oportunidades y cotizaciones. | Catálogo con nombre, código, precio y estado. | CRUD, precios por empresa, impuestos y relaciones con cotizaciones. |
| Tarifas y descuentos | Mantener precios distintos por cliente o acuerdo. | Sección de listas de precios y reglas visibles. | Vigencia, permisos de aprobación, moneda e historial de cambios. |
| Pedidos y facturas | Seguir la operación después de aceptar una cotización. | Vistas de pedidos y facturas con estado y vínculo a cliente/cotización. | Numeración, pagos, impuestos, integración contable y reglas locales. |
| Casos de soporte | Registrar problemas y solicitudes después de la venta. | Bandeja de casos con prioridad, responsable, estado y vencimiento. | SLA, asignación, canales de entrada y auditoría. |
| Agenda comercial | Reunir llamadas, reuniones y seguimientos vinculados al cliente. | Calendario y agenda con vistas de día y semana. | Zonas horarias, disponibilidad, recordatorios e integración de calendario. |
| Puntuación de leads | Ayudar a priorizar prospectos según señales observables. | Panel de criterios y explicación de cada puntuación. | Eventos de origen, modelo revisable, permisos y control de cambios. |
| Documentos y propuestas | Reutilizar plantillas y entender el estado de revisión de una propuesta. | Biblioteca, plantillas y estado de documentos relacionados. | Almacenamiento, acceso seguro, versiones, firma e historial. |
| Centro de actividad | Registrar llamadas, reuniones, tareas y mensajes alrededor de cada relación. | Timeline uniforme con filtros por tipo de actividad. | Eventos normalizados, autor, fecha y políticas de visibilidad. |

### Secuencia sugerida para módulos

1. **Cuentas y empresas**, para organizar mejor los contactos y oportunidades actuales.
2. **Agenda comercial y centro de actividad**, para completar el seguimiento desde la ficha del cliente.
3. **Productos y servicios**, para relacionar catálogo y cotizaciones existentes.
4. **Pronóstico y reportes**, después de acordar definiciones de etapa, probabilidad, moneda y periodo.
5. **Pedidos y facturas**, después de definir integración financiera y requisitos de cada mercado.
6. **Casos de soporte, puntuación y documentos**, cuando las empresas piloto confirmen sus flujos y permisos.

### Regla para apartados visibles antes de que tengan backend

- Mostrar el módulo como **Vista previa** o **Próximamente**, fuera de las rutas de trabajo activas.
- Explicar en una frase qué permitirá hacer y a qué parte del proceso pertenecerá.
- No mostrar cifras, filas, filtros, botones ni datos de ejemplo que aparenten ser reales.
- Mantenerlo oculto si el usuario no tiene permiso de acceso a esa área.
- No incluirlo en el progreso de configuración ni en el conteo de trabajo pendiente.
- Habilitar la entrada y sus controles solo cuando el módulo tenga datos, permisos, carga, error, estado vacío y acciones conectadas.

Referencias para la evaluación de módulos:

- [Salesforce Sales Cloud — módulos y ciclo comercial](https://www.salesforce.com/sales/cloud/guide/)
- [Zoho CRM — módulos estándar y procesos relacionados](https://help.zoho.com/portal/en/kb/crm/crm-reference/introduction-to-zoho-crm/articles/understand-crm-account)
- [Zoho CRM — inventario, productos y pedidos](https://help.zoho.com/portal/en/kb/crm/manage-inventory/overview/articles/inventory)
- [Pipedrive — productos y funciones CRM](https://www.pipedrive.com/en/products)

## Etapas

### 1. Inventario y mapa de inconsistencias

**Alcance:** dashboard, CRM, contactos, clientes potenciales, pipeline, cotizaciones, tareas, conversaciones y configuración.

**Trabajo:** capturar rutas y tamaños de pantalla; comparar encabezados, menús, botones, tablas, filtros, formularios y estados; registrar acciones rotas o duplicadas; ordenar hallazgos por impacto en tarea, frecuencia y esfuerzo.

**Entregable:** matriz pantalla / patrón actual / inconsistencia / componente a reutilizar / prioridad.

**Aceptación:** cada cambio propuesto se conecta con una pantalla concreta y una diferencia comprobable.

### 2. Lenguaje visual común

**Trabajo:** definir ejemplos y reglas para jerarquía de página, ancho de contenido, espaciado, densidad, tarjetas, tipografía, estados, bordes, foco y acciones principales. Identificar componentes compartidos adecuados y reducir variantes visuales duplicadas.

**Entregable:** referencia de componentes existentes más una guía breve de uso, con ejemplos en light y dark.

**Aceptación:** una pantalla nueva puede componerse con patrones existentes sin inventar tamaños o colores particulares.

### 3. Navegación y orientación

**Trabajo:** ordenar navegación por tareas y áreas; alinear nombres del menú, títulos y enlaces; marcar sección activa; respetar permisos; revisar breadcrumbs, retorno y enlaces desde notificaciones.

**Entregable:** árbol de navegación y navegación contextual en áreas con varias subsecciones.

**Aceptación:** desde cada área principal el usuario identifica dónde está y llega a sus secciones relacionadas sin buscar en grupos no relacionados.

### 4. Patrones de listados y búsqueda

**Trabajo:** unificar encabezados, búsqueda, filtros, contador, orden, paginación, selección por lote, acciones por fila, vista móvil y exportación; sincronizar filtros importantes con la URL cuando sea útil compartir el enlace; retirar controles que no realizan una acción.

**Entregable:** patrones probados en contactos, clientes, leads, cotizaciones y tareas.

**Aceptación:** las mismas acciones se encuentran y se comportan igual entre módulos; en móvil el usuario puede encontrar y abrir un registro sin desplazamiento lateral inesperado.

### 5. Formularios, diálogos y feedback

**Trabajo:** reutilizar `Modal`, `ConfirmDialog`, `Dropdown` y notificaciones; igualar etiquetas, campos requeridos, errores junto al campo, estados de guardado y protección contra doble envío; revisar foco y teclado.

**Entregable:** patrones aplicados a crear, editar, eliminar, importar y asignar.

**Aceptación:** cada operación informa su resultado, bloquea envíos repetidos y ofrece una forma visible de corregir errores.

### 6. Aplicación por áreas

Orden recomendado para reducir riesgo y entregar valor continuo:

1. CRM y clientes, incluidos contactos, leads, ficha y pipeline.
2. Cotizaciones, tareas y trabajo diario.
3. Inbox y conversaciones.
4. Automatizaciones, conexiones y configuración.
5. Dashboard, reportes y secciones restantes.

Cada área se actualiza como una unidad, retirando patrones anteriores solo después de que sus usos estén cubiertos por el patrón compartido.

### 7. Validación y cierre

**Trabajo:** recorrer tareas frecuentes con roles de lectura y gestión; verificar escritorio, tablet y móvil; revisar teclado, contraste, etiquetas y mensajes; probar sin datos, con muchos datos, con error de red y con permisos limitados; corregir hallazgos antes de marcar un área como lista.

**Entregable:** lista de rutas y tareas verificadas, capturas de referencia y pendientes conocidos.

**Aceptación:** todas las áreas principales usan el mismo lenguaje visual, los controles visibles funcionan y cada estado tiene una respuesta comprensible.

## Forma de trabajo

- Hacer cambios pequeños por área y comprobar cada uno en la interfaz antes de continuar.
- Revisar los componentes existentes y sus usos antes de alterarlos para evitar regresiones en módulos ajenos.
- No duplicar componentes solo para cambiar color, espacio o tamaño cuando una variante del patrón compartido cubre la diferencia.
- Registrar en este documento qué rutas cambiaron, qué se verificó y qué falta.

## Prioridad inicial

1. Desactivar o implementar controles de filtro que hoy no hacen nada.
2. Completar el mapeo visual y de rutas de todas las áreas.
3. Corregir los patrones compartidos que generan diferencias visibles.
4. Aplicarlos a CRM y clientes, área por área.
5. Validar los recorridos en navegador con distintos permisos y tamaños.

## Registro de avance

### Etapa 1 — inventario inicial

| Área / ruta | Hallazgo reproducible | Impacto | Prioridad | Patrón para revisar |
|---|---|---:|---:|---|
| CRM `/crm` | Mantiene encabezados de tabla y escala tipográfica propios. El conteo del encabezado refleja los datos cargados, no necesariamente todos los clientes si el límite del endpoint se alcanza. | Alto | P1 | `DataTable`, estilos de listado y paginación/total explícito. |
| Contactos `/clients` | Comparte una página entre contactos y potenciales, pero acumula filtros y acciones distintas. Ya sincroniza búsqueda y estado en URL, falta alinear sus dos vistas de listado. | Alto | P1 | Barra de filtros, selección y acciones por lote. |
| Leads `/leads` | El botón «Nuevo Lead» tiene un `onClick` vacío, aunque parece una acción disponible. | Alto | P0 | Acción primaria conectada o retirada según permisos y flujo existente. |
| Pipeline `/pipeline` | Tiene vista horizontal, vertical y lista, más formulario propio. Revisar consistencia de las etapas agrupadas y legibilidad del tablero en móvil. | Alto | P1 | Selector de vista, tarjetas de oportunidad, estados de etapa y fechas. |
| Cotizaciones `/cotizaciones` | Usa tabla y vista de tarjetas. Hay estados vacíos y filtros, pero sus herramientas deben compararse con clientes y tareas. | Medio | P2 | Filtros, tabla responsiva y acciones contextuales. |
| Tareas `/tasks` y «Mi día» | Comparten conceptos, pero ofrecen recorridos y acciones diferentes. «Mi día» debe presentar funciones según permisos y dar continuidad a tareas. | Alto | P1 | Estado, responsable, vencimiento, finalización y enlaces a contexto. |
| Conversaciones `/conversations` | Es una superficie de trabajo densa distinta de los listados CRM. Comprobar consistencia de encabezado, paneles y vuelta a la ficha. | Alto | P1 | Encabezado, navegación contextual y estados de carga/error. |
| Automatizaciones | Constructor visual y listados conviven con patrones de página generales. Auditar primero lectura, configuración, prueba y errores. | Medio | P2 | Encabezados, formularios, feedback y navegación de subárea. |
| Configuración | Concentra formularios y opciones de equipo, marca y preferencias. Revisar consistencia de etiquetas, orden y guardado. | Medio | P2 | Secciones, formularios, confirmación y estado guardado. |
| Dashboard y analíticas | Métricas, gráficos y checklist usan composiciones distintas a los listados operativos. Revisar nombres, origen y periodo de cada dato. | Medio | P2 | Jerarquía de métricas, filtros de periodo y estados de datos. |

**Hallazgo inmediato P0:** el CTA «Nuevo Lead» de `/leads` no realiza ninguna acción. La inspección de código no encuentra un modal de creación equivalente en esa página. Antes de conectarlo hay que reutilizar el flujo actual de alta de contactos/leads o quitar el CTA hasta que exista una ruta real. Se continuará la auditoría con las pantallas y controles de P0/P1 antes de cambiar el sistema visual compartido.

### Base CRM

### Correcciones del inventario

- Retirado el botón «Nuevo Lead» cuyo manejador estaba vacío.
- Contactos reutiliza KebabMenu para las acciones de fila, con los permisos existentes.
- CRM y leads muestran error con reintento cuando falla la consulta.
- El formulario CRM bloquea cierre y envío repetido durante el guardado.
- Encabezados y texto principal del listado CRM utilizan las constantes compartidas.
- El listado CRM explica la ausencia de registros y las búsquedas sin coincidencias.
- El formulario CRM usa el botón compartido, etiquetas asociadas a los campos y bloqueo durante el guardado.
- El listado CRM usa `ResponsiveList`, `SearchBar`, `Badge` y `KebabMenu` para mantener el mismo patrón que Contactos.
- Cotizaciones reutiliza el botón base para guardar la cotización y mantiene el mismo lenguaje de acción principal.
- Tareas usa estados `aria-pressed`, foco visible y acento compartido para sus vistas Lista/Kanban y filtros apilables en pantallas estrechas.
- Conversaciones muestra un error de carga accionable con reintento y sus acciones principales del encabezado tienen etiqueta accesible y foco visible.
- Plantillas y flujos de automatización apilan búsqueda, categorías y selector de vista en pantallas estrechas, y el CTA de crear plantilla tiene foco visible y semántica de botón explícita.
- Plantillas y flujos diferencian una búsqueda sin coincidencias de una cuenta vacía. El gestor de flujos ofrece reintento cuando la carga falla.
- Configuración usa `LIST_HEADER` para las etiquetas de campos y expone la sección activa con `aria-pressed` y foco visible en navegación de escritorio y móvil.
- Dashboard y analíticas usan el estado de error compartido con reintento. El dashboard ya no usa un saludo decorativo con emoji como parte del título.
- Flow Manager reorganiza el panel lateral del editor con encabezado de contexto, pestañas accesibles y ancho adaptable hasta el viewport móvil.
- Las propiedades generales del flujo usan campos con etiquetas legibles, bordes y foco compartidos para facilitar la creación y edición.
- El formulario «Crear flujo» reutiliza botones base, deshabilita la creación sin nombre y vincula sus etiquetas con los campos.
- El panel de propiedades del nodo seleccionado alinea su encabezado con el nuevo ancho del sidebar, muestra nombres de tipo legibles y ofrece acciones de guardar/eliminar con etiquetas accesibles.
- La marca de «cliente potencial» se presenta como un switch con estado explícito, y las estrategias de activación del disparador incorporan estados `aria-pressed` y foco visible.
- El mapa del Flow Manager aplica una apariencia común a los nodos (radio, elevación, hover y selección) y refuerza visualmente los puertos de conexión.
- Las conexiones muestran una línea de arrastre más clara, flechas redondeadas y etiquetas automáticas «Sí/No» para las bifurcaciones, incluyendo la reconexión de un edge existente.
- Las opciones de los nodos interactivos dejaron de verse como etiquetas planas: ahora tienen numeración, icono de continuidad, estados hover y mayor contraste.
- Las opciones Sí/No del nodo de confirmación usan iconos y colores semánticos diferenciados para que cada salida se entienda de inmediato.
- El panel de propiedades del nodo «Transferir a un agente» usa una tarjeta de contexto, campos con foco visible y tarjetas separadas para aceptar/rechazar.
- La opción «Notificar al equipo» ahora funciona visualmente como un control de activación claro, con icono, estado `aria-pressed` y switch accesible.
- El panel de propiedades completo incorpora una capa visual compartida para todos los tipos de nodo: campos redondeados, foco consistente, tarjetas menos planas y hover diferenciado para botones de selección.
- El mapa de nodos adopta un acabado premium con cabeceras en gradiente, acentos de color por tipo, elevación, brillo sutil y una separación más cuidada entre cabecera y contenido.

La revisión de sintaxis de las páginas modificadas, el chequeo de tipos del frontend y el chequeo de diferencias fueron correctos. Falta comprobar estos cambios en navegador y completar la migración del resto de áreas.

- Se incorporó navegación contextual en Resumen CRM, Contactos, Leads, Pipeline y Cotizaciones.
- La navegación respeta permisos y conserva visible la sección seleccionada en pantallas estrechas.
- Contactos sincroniza búsqueda y estado con la URL.
- Queda pendiente aplicar el inventario y resolver componentes repetidos con un recorrido completo de todas las áreas.
