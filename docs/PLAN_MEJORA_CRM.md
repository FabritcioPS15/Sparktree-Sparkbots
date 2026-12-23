# Plan de mejora del CRM

## Objetivo

Mejorar primero la experiencia visual y de uso, y después cerrar brechas funcionales para que el CRM sea fácil de adoptar y configurar por empresas distintas. El plan parte de módulos que ya existen: clientes, leads, organizaciones, pipeline, cotizaciones, “Mi día”, preferencias de navegación, marca del espacio de trabajo y permisos.

## Principios de trabajo

- Entregar cambios pequeños que puedan revisarse y usarse por separado.
- Reutilizar componentes UI y convenciones existentes del frontend.
- Mantener aislamiento por organización y validar permisos en cliente y servidor.
- Antes de crear una función, comprobar si ya existe parcialmente y completar esa experiencia.
- Cada etapa debe cerrar con criterios de aceptación observables y verificación de los flujos afectados.

## Etapa 0 — Auditoría de experiencia y base visual

**Prioridad: inmediata.** Establecer una línea base antes de rediseñar más pantallas.

**Trabajo**

- Recorrer dashboard, clientes, perfil del cliente, pipeline, conversaciones, cotizaciones y configuración en escritorio y móvil.
- Registrar problemas por impacto: comprensión, navegación, consistencia visual, accesibilidad y errores de estado.
- Identificar componentes duplicados y pantallas que no usan los componentes compartidos.
- Validar textos, etiquetas y métricas con el comportamiento real (incluidos loading, error, vacío y permisos insuficientes).

**Entregable:** inventario priorizado de hallazgos con captura o ruta, impacto, esfuerzo y módulo responsable.

**Aceptación:** cada recomendación se vincula a una pantalla y a un problema reproducible; no se proponen métricas o datos que el producto no obtiene.

## Etapa 1 — Diseño y navegación coherentes

**Prioridad: alta.** Mejorar la percepción del producto en el uso diario.

**Trabajo**

- Unificar jerarquía de títulos, descripciones, acciones, espaciado y estados de página.
- Revisar contraste, densidad y adaptación móvil de tablas, tarjetas, filtros y navegación.
- Mejorar estados vacíos para explicar el siguiente paso y ofrecer una acción útil.
- Revisar acciones primarias y nombres de navegación para reducir dudas y destinos inesperados.
- Aplicar patrones accesibles de teclado, foco, etiquetas y feedback.

**Entregable:** sistema visual aplicado primero al dashboard y a clientes, y después extendido al resto de módulos.

**Aceptación:** los flujos principales tienen comportamiento coherente en móvil/escritorio, y loading, error y vacío son distinguibles y accionables.

## Etapa 2 — Activación de una empresa nueva

**Prioridad: alta.** Ayudar a cada empresa a obtener valor en su primera sesión.

**Trabajo**

- Diseñar checklist de configuración: datos de empresa, equipo, permisos, canal y primer cliente.
- Mostrar progreso y enlaces a cada paso; permitir retomar el proceso.
- Hacer más claro el estado de canales y orientar para resolver fallos de conexión.
- Evaluar importación de CSV: plantilla descargable, mapeo, vista previa, validación y reporte de duplicados/errores.
- Ofrecer datos de demostración solo si se pueden identificar y eliminar con seguridad.

**Entregable:** flujo de activación que lleve desde espacio vacío hasta primer cliente y primera conversación o seguimiento.

**Aceptación:** una persona administradora puede completar la configuración sin asistencia técnica y entiende qué falta para empezar.

## Etapa 3 — Contexto completo del cliente y seguimiento

**Prioridad: alta.** Reducir el cambio entre pantallas y evitar seguimientos perdidos.

**Trabajo**

- Revisar la ficha actual y consolidar datos, conversaciones, notas, tareas, cotizaciones, oportunidades y actividad.
- Hacer visibles responsable, último contacto y siguiente acción.
- Permitir crear una tarea o seguimiento desde la ficha y desde una conversación.
- Incorporar filtros guardados/etiquetas si los modelos actuales los soportan; definir primero su alcance y permisos.
- Asegurar que historial y notas muestran quién hizo un cambio y cuándo.

**Entregable:** ficha de cliente como punto principal para entender y continuar la relación.

**Aceptación:** el equipo puede ver el contexto y registrar el siguiente paso sin reconstruirlo manualmente desde varios módulos.

## Etapa 4 — Pipeline configurable y predecible

**Prioridad: media-alta.** Adaptar ventas a procesos distintos y exponer oportunidades en riesgo.

**Trabajo**

- Revisar si etapas, probabilidades y reglas pueden configurarse por organización.
- Mejorar la edición/movimiento de oportunidades y la vista móvil.
- Añadir responsable, fecha estimada y actividad reciente como datos fáciles de escanear.
- Definir alertas para oportunidades sin actividad, vencidas o próximas al cierre.
- Alinear métricas de dashboard con definiciones explícitas: periodo, moneda, pipeline abierto y valor ganado.

**Entregable:** pipeline entendible y adaptable, con seguimiento de oportunidades estancadas.

**Aceptación:** una empresa puede explicar qué significa cada etapa y cada métrica, y detectar qué oportunidad requiere atención.

## Etapa 5 — Trabajo diario y automatizaciones confiables

**Prioridad: media.** Hacer “Mi día” el centro operativo de agentes y supervisores.

**Trabajo**

- Integrar tareas, conversaciones por responder, SLA y próximos seguimientos en una prioridad ordenada.
- Permitir asignación y transferencia con contexto visible.
- Añadir reglas configurables de asignación/seguimiento solo después de acordar disparadores y límites.
- Incorporar vista previa, prueba, historial y explicación del resultado de cada automatización.

**Entregable:** cola de trabajo accionable y automatizaciones que el administrador puede entender y diagnosticar.

**Aceptación:** cada elemento pendiente tiene responsable, estado y acción siguiente; una automatización puede probarse y auditarse.

## Etapa 6 — Preparación SaaS y confianza

**Prioridad: continua; reforzar antes de ampliar clientes.**

**Trabajo**

- Revisar aislamiento entre organizaciones en endpoints, consultas, almacenamiento y exportaciones.
- Completar roles y permisos con una matriz de capacidades entendible.
- Revisar branding por espacio de trabajo, zona horaria, moneda y formatos regionales.
- Definir exportación, retención, auditoría y recuperación de datos por plan y política.
- Mejorar reportes con definiciones, filtros y permisos explícitos.

**Entregable:** lista de controles multiempresa y operativos con evidencias por flujo crítico.

**Aceptación:** pruebas de acceso confirman que un usuario no puede consultar ni modificar datos de otra organización; branding y preferencias no alteran datos compartidos.

## Secuencia sugerida de entregas

### Estado de la implementación

| Área | Cambio disponible | Validación o decisión pendiente |
|---|---|---|
| Activación | La guía muestra los pasos de canal y ventas según los permisos efectivos. El alta comercial abre el CRM. | Recorrer el alta con una cuenta piloto nueva. |
| Directorio | La búsqueda y el filtro de estado quedan en la URL. El CSV reutiliza ambos criterios y comprueba la organización de cada página. | Probar una exportación autenticada que abarque varias páginas. |
| Pipeline | El cierre distingue ganadas y perdidas. La alerta permite listar solo vencidas. El valor abierto excluye el grupo Cerrado. | Configurar etapas por empresa y probar transiciones contra la base del piloto. |
| Mi día | La vista reserva la acción de completar para quienes gestionan tareas y ajusta los indicadores al permiso de lectura o asignación. | Verificar con perfiles reales y recorrer la vista previa y el historial de automatizaciones. |
| Datos locales | Las oportunidades nuevas guardadas en el navegador tienen un espacio por organización y usuario. Los registros antiguos sin procedencia se conservan fuera de la vista. | Para recuperarlos hace falta identificar a su propietario. |
| Recuperación | Las empresas piloto aún no han acordado plazos de retención ni restauración. | Acordar alcance, responsables, plazo y procedimiento de restauración antes de ofrecer garantías. |

1. **Sprint 1:** auditoría de experiencia; cerrar detalles visuales prioritarios en dashboard y clientes.
2. **Sprint 2:** estados vacíos, búsqueda/filtros y ficha de cliente; documentar brechas de importación.
3. **Sprint 3:** activación inicial y mejoras de conexión de canales.
4. **Sprint 4:** pipeline, definiciones de métricas y alertas de seguimiento.
5. **Sprint 5+:** automatizaciones, reportes y endurecimiento SaaS según hallazgos y feedback de empresas piloto.

La duración real se estima después de la auditoría inicial, ya que el repositorio contiene funciones existentes y trabajo local en curso que hay que preservar.

## Cómo priorizar cada pendiente

Puntuar de 1 a 5: impacto para el cliente, frecuencia, riesgo de error y esfuerzo. Atender primero lo que tenga alto impacto/frecuencia o reduzca riesgo de pérdida de datos y conversaciones. En cada entrega registrar: problema, solución, archivos/módulos afectados, verificación realizada y limitaciones conocidas.

## Siguiente paso

Completar la Etapa 0 con un recorrido visual del frontend y convertir sus hallazgos en tickets pequeños. La primera tanda de implementación debe centrarse en dashboard, listado de clientes y ficha de cliente, que forman el primer recorrido de uso del CRM.

## Registro de avance — Etapa 1

### Primera revisión y entrega

**Recorrido revisado:** dashboard, directorio de clientes y ficha de cliente (revisión estática del frontend).

**Hallazgos atendidos**

- El dashboard afirmaba que todo funcionaba correctamente sin derivarlo del estado real. Ahora describe el resumen y muestra clientes, oportunidades y canales conectados con datos existentes.
- El KPI “Total Gastado” etiquetaba el valor del pipeline como gasto. Se renombró y se retiraron variaciones de 0 % que no eran una comparación real.
- El directorio tenía una descripción genérica y un total redundante junto a la acción principal. El encabezado ahora resume el propósito y muestra conteos de clientes y potenciales.
- Las pestañas del directorio y de la ficha podían comprimirse en pantallas estrechas. Ahora conservan su tamaño y permiten desplazamiento horizontal; se añadió estado `aria-pressed` a los botones de selección.

**Siguiente revisión:** ejecutar el recorrido en viewport móvil y escritorio, y observar carga, error, búsqueda sin resultados y lista vacía. Después revisar consistencia de acciones y filtros del directorio, y validar las secciones de conversaciones y notas de la ficha.

**Pendiente de verificación visual:** la revisión de esta entrega fue estática; falta abrir la aplicación y comprobar el resultado en navegador con datos representativos.

### Segunda entrega

- El directorio ahora diferencia una falla de carga de una lista realmente vacía y ofrece reintentar.
- Los estados vacíos del directorio aclaran si no hay datos o si los filtros no encuentran coincidencias; desde la vista de tarjetas se puede limpiar filtros o crear el primer cliente según permisos.
- El pipeline presenta un error con reintento si no puede recuperar sus datos, en vez de parecer vacío.
- La vista de potenciales también explica si faltan registros o si la búsqueda no coincide.

**Verificación realizada:** revisión estática y `git diff --check` sobre los archivos de la entrega. No se ejecutó la aplicación ni pruebas; falta validar el comportamiento real en navegador.

### Tercera entrega

- Cotizaciones usa el loader de página compartido en su carga inicial, en lugar de mostrar el contenido con métricas en cero mientras espera.
- Si falla la consulta de cotizaciones, muestra un estado de error con reintento.
- El estado vacío de la vista de tarjetas distingue entre una cuenta sin cotizaciones y una búsqueda/filtro sin coincidencias; ofrece crear o limpiar filtros cuando corresponde.
- La tabla también explica si está vacía por falta de registros o por los criterios de búsqueda.

**Verificación realizada:** revisión estática y `git diff --check`. Sigue pendiente abrir la aplicación en navegador para revisar el comportamiento visual real y responsive.

### Cuarta entrega

- El pipeline vacío ahora tiene un único estado útil en las tres vistas, con acción para crear una oportunidad cuando el usuario tiene permiso.
- El resumen del pipeline usa el término “oportunidades” y el selector de vista identifica la vista tabular como “Lista”.
- Cotizaciones comparte el loader y el estado de error del CRM; el contenido vacío ofrece una acción contextual y su tabla diferencia falta de datos de falta de coincidencias.

**Verificación realizada:** revisión estática y `git diff --check`; persiste la validación visual en navegador como pendiente.

### Quinta entrega

- El encabezado compartido permite que las acciones pasen a una segunda línea en pantallas estrechas y los botones de encabezado muestran foco visible al navegar con teclado.
- Los formularios de cotización y oportunidad apilan campos en móvil; los renglones de productos permiten acomodar sus controles sin forzar una sola fila estrecha.
- La ficha del cliente apila sus datos en móvil y expande a dos y tres columnas en viewports mayores.

**Cierre de implementación de Etapa 1:** dashboard, directorio, ficha, pipeline y cotizaciones recibieron ajustes de jerarquía, navegación o estados. Falta una revisión visual interactiva en navegador con tamaños y datos representativos; no se considera validado visualmente hasta completar ese recorrido.

### Sexta entrega

- Las vistas de resumen CRM, contactos, leads, pipeline y cotizaciones comparten una navegación contextual con indicador claro de sección activa.
- La barra se desplaza horizontalmente en móvil y muestra solo las secciones para las que el usuario tiene permiso de lectura.

**Verificación realizada:** `npm run type-check` del frontend. Falta la comprobación visual en navegador, incluyendo roles con distintos permisos y pantallas estrechas.

## Registro de avance — Etapa 2

### Primera entrega

- Se añadió al dashboard una guía de activación: conectar un canal, añadir el primer cliente y crear la primera oportunidad; los administradores también ven invitar al equipo.
- El progreso se calcula desde los estados reales disponibles en conexiones y métricas CRM; las acciones llevan a las pantallas existentes y la guía se oculta cuando los pasos están completos.
- Para administradores, el paso del equipo se calcula con miembros e invitaciones pendientes del espacio, y se omite para roles sin permiso de gestión.
- La primera revisión no encontró importación CSV; la segunda entrega la añadió usando los campos y endpoints CRM actuales.

### Segunda entrega

- Se añadió importación CSV de clientes CRM desde el directorio, con plantilla descargable y mapeo automático de encabezados comunes o selección manual.
- La vista previa valida nombre, correo y estado; compara teléfono/correo con registros CRM existentes (paginando la consulta) y detecta duplicados dentro del archivo.
- El flujo limita tamaño y filas, permite revisar hasta 100 filas, importa en grupos pequeños y muestra fallos por número de fila sin revertir los registros creados correctamente.
- Al finalizar, hay acceso directo a los registros del CRM.

**Pendiente de Etapa 2:** validar visualmente importaciones reales, formatos regionales de Excel y el comportamiento con datasets grandes; confirmar que la plantilla y los encabezados coincidan con los archivos de empresas piloto.

## Registro de avance — Etapa 3

### Primera entrega

- La ficha del cliente ahora incluye seguimientos relacionados al contacto, muestra sus tareas y permite crear una tarea con fecha límite opcional.
- Las tareas pendientes se pueden completar desde la ficha; los cambios invalidan las consultas del dominio para mantener sincronizado el módulo de tareas.
- La acción respeta el permiso `tasks.manage` y tiene estados de carga, error, vacío y confirmación.
- La ficha incorpora también la línea de tiempo de actividad existente, reutilizada para mostrar eventos vinculados al contacto.

**Pendiente de Etapa 3:** revisar en navegador y validar que los datos de responsable/fecha se presenten como espera el equipo; después completar el historial unificado de actividad y los filtros guardados.

## Registro de avance — Etapa 4

### Primera entrega

- El endpoint de métricas conserva `totalValue` por compatibilidad y añade `pipelineValue` (solo oportunidades abiertas) y `lostValue`.
- Dashboard, CRM legado y pipeline muestran el valor abierto con una etiqueta explícita; así no mezclan oportunidades activas con ganadas o perdidas.
- Las etapas siguen siendo fijas en el modelo actual, con una restricción de base de datos; configurarlas por organización requiere migrar esquema, validación y reglas de transición. Queda como pendiente de diseño para una siguiente entrega.
- El pipeline muestra un aviso cuando hay oportunidades abiertas con fecha de cierre anterior a hoy y permite abrir la vista de lista para revisarlas.

**Pendiente de Etapa 4:** verificar métricas y alertas con datos representativos y definir diseño de etapas configurables antes de modificar el esquema compartido.

## Registro de avance — Etapa 5

### Primera entrega

- “Mi día” ya reúne conversaciones, SLA, tareas y conversaciones sin asignar de acuerdo con permisos.
- Se encontró que la cola consultaba la tabla legacy `tasks`, mientras el módulo actual persiste en `organization_tasks`. Se corrigió la consulta para mostrar las tareas actuales y excluir las eliminadas lógicamente.
- En “Mi día”, la tarjeta “SLA por vencer” sumaba estados activos que todavía no estaban en advertencia. Ahora muestra únicamente los SLAs en estado de advertencia, alineándose con el umbral configurado.

**Pendiente de Etapa 5:** validar la cola con tareas reales asignadas/creadas, y revisar historial y prueba de automatizaciones en flujos de mensajería.

## Registro de avance — Etapa 6

### Auditoría inicial

- En los endpoints CRM revisados, las lecturas y mutaciones usan la organización activa; las referencias a cliente y miembro asignado se validan contra esa organización.
- El servicio de tareas también filtra por `organization_id`; el cambio a la cola de trabajo mantiene ese filtro y excluye borrados lógicos.
- Las query keys incluyen tenant y `AuthContext` limpia la caché al cambiar de organización.
- Hay branding por espacio de trabajo y componentes de permisos/roles existentes.
- No se encontró exportación específica del CRM ni configuración de retención/recuperación para el cliente. La infraestructura contiene un helper de backup, pero no una experiencia o política SaaS visible desde el CRM.

### Segunda entrega

- La vista CRM permite exportar clientes a CSV, incluyendo contacto, estado, origen, responsable, notas y fechas.
- La exportación consulta todas las páginas disponibles y aplica el término de búsqueda actual; el archivo incluye BOM para compatibilidad con hojas de cálculo.
- Los valores que podrían interpretarse como fórmulas en Excel/Calc se neutralizan antes de escribir el CSV.
- La consulta usa el endpoint CRM existente, que filtra por la organización activa.

**Verificación realizada:** `npm run type-check` del frontend y `git diff --check`, ambos correctos. Falta validar la descarga real y probar exportación con datos de varias organizaciones.

**Pendiente de Etapa 6:** comprobar aislamiento con pruebas entre dos organizaciones, revisar todas las rutas y almacenamiento más allá del CRM, documentar política de exportación/retención y definir zona horaria/moneda por empresa.
