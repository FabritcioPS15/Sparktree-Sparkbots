# Plan de ejecución del CRM para una persona

## 1. Objetivo y alcance

Convertir el CRM en una herramienta coherente para captar contactos, atender conversaciones, consultar conocimiento del negocio con IA, derivar a personas y dar seguimiento comercial. El trabajo abarca frontend, backend, datos, integraciones y operación.

Este plan se apoya en una revisión estática del código y en las comprobaciones de interfaz realizadas durante el rediseño. No es una certificación de producción. No se enviaron mensajes, no se cargaron documentos nuevos y no se probaron proveedores reales durante esta revisión. Las migraciones instaladas, credenciales, infraestructura, contratos externos y volumen real deben confirmarse en la primera semana.

Responsable propuesto para todas las tareas técnicas: una persona full-stack con experiencia en React, TypeScript, API, SQL y pruebas. El dueño del producto aporta respuestas del negocio, documentos autorizados y aprobación del piloto. Esa colaboración no implica un segundo desarrollador.

Estimación de planificación: 12 semanas, 60 días laborables. Se asignan 46 días a tareas identificadas y 14 a validación, correcciones y contingencias. Un día estimado equivale a unas 6 horas de trabajo concentrado. Reestimar después de la primera semana. Con dedicación de media jornada, tomar aproximadamente el doble de calendario. Las aprobaciones de canales externos pueden extenderlo.

No es necesario implementar todos los módulos para iniciar un piloto. La ruta prioritaria es canal operativo → mensaje persistido → conversación → respuesta asistida con fuentes → revisión humana → seguimiento.

## 2. Hallazgos del código que determinan el orden

Los identificadores H se usan en las tareas. Los enlaces apuntan a evidencia del repositorio.

| ID | Hallazgo y evidencia | Consecuencia | Prioridad |
|---|---|---|---|
| H01 | La ruta montada en api.ts usa [knowledge.routes.ts](../backend/src/modules/knowledge/knowledge.routes.ts). Su creación de documentos registra ready y chunk_count 0. La consulta /rag busca con ilike y asigna similarity 0.9 a todos los resultados. | Un documento puede parecer indexado y una coincidencia parecer fiable sin que exista recuperación vectorial. Es un comportamiento confirmado del código. | P0 |
| H02 | [knowledge.service.ts](../backend/src/knowledge/knowledge.service.ts) usa tenant_id, embeddings y match_documents. La API de pantalla usa organization_id. [schema_reconstructed.sql](../database/schema_reconstructed.sql) documenta la coexistencia de ambos modelos. | La prueba en pantalla y el nodo de automatización no garantizan consultar el mismo recorrido. El efecto exacto depende del esquema instalado. | P0 |
| H03 | El motor [flow-core](../backend/src/modules/bots/engine/flow-core/index.ts) ejecuta knowledge_retrieval, guarda rag_context en atributos del contacto y captura errores continuando el recorrido. | Riesgo de continuar sin contexto actualizado o reutilizar contexto antiguo. Debe probarse con una recuperación fallida posterior a una exitosa. | P0 |
| H04 | [FlowManager](../frontend/src/modules/automation/pages/FlowManager.tsx) reconoce nodos llm. Existe [LLMCompletionNode](../backend/src/automation/nodes/ai/llm-completion.node.ts) con tipo llm_completion. En la cadena de ejecución inspeccionada de flow-core no se encontró esa rama. | Hay que trazar registro, serialización y ejecución antes de ofrecer ese nodo como funcional. Es una incompatibilidad potencial, no una afirmación de ausencia de IA en todo el sistema. | P0 |
| H05 | [aiAssistant.service.ts](../backend/src/modules/chat/aiAssistant.service.ts) ya implementa sugerencias, resúmenes y auto-respuesta. Lee proveedores desde DB y usa conversación e instrucciones del negocio. En las funciones revisadas no incorpora recuperación RAG. | Reutilizar el asistente existente y conectarlo al conocimiento. Evitar crear otro asistente paralelo. | P1 |
| H06 | El mismo servicio inicia un scheduler en proceso. Permite auto-respuesta cuando el bot está en handoff o no hay flujo activo y envía con dedupeKey basada en el mensaje. | La política de derivación humana puede contradecir la expectativa del usuario. La deduplicación existente debe probarse con concurrencia, respuesta humana durante generación y varias instancias. | P0 |
| H07 | knowledge.service procesa documentos mediante promesas en segundo plano y Promise.all por fragmentos. El generador fija text-embedding-3-small aunque existe configuración del modelo. El documento de archivo usa file.text() como implementación provisional. | Reinicios, documentos grandes y archivos no textuales requieren tratamiento explícito. No anunciar soporte PDF solo por permitir elegir el archivo. | P1 |
| H08 | [messageQueueService.ts](../backend/src/shared/services/messageQueueService.ts) contempla BullMQ y alternativa en memoria. [queueService.ts](../backend/src/shared/services/queueService.ts) mantiene colas en Maps. | Identificar cuál usa cada operación y comprobar recuperación tras reinicio. No asumir persistencia de todas las tareas. | P1 |
| H09 | [AIService](../backend/src/ai/ai.service.ts) guarda uso y conversaciones en memoria. El asistente de chats instancia proveedores por otro camino. | No considerar esos contadores como presupuesto global persistente sin trazar todos los puntos de llamada. | P1 |
| H10 | [TikTokService](../backend/src/modules/integrations/platform/tiktokService.ts) contiene operaciones provisionales. La interfaz informa preparación. | Mantener estado honesto hasta completar autorización y ciclo real de mensajes. | P2 |
| H11 | V5 tiene un borrador [navigationItems.ts](../frontend/src/components/layout/navigationItems.ts) aún sin integrar. Las preferencias locales observadas se identifican por empresa, sin usuario. | Terminar navegación y separación de preferencias antes de migrar más pantallas. | P1 |
| H12 | V3/V4 se comprobaron en escritorio, con clientes reales y cotizaciones vacías. Tareas mostró error de carga. La última línea base registrada de TypeScript tenía 339 errores globales. | Reproducir de nuevo y separar fallos previos, migraciones y defectos nuevos. No tratar ese número como resultado actual. | P0 |

La revisión cubrió principalmente rutas montadas, conocimientos, motor de flujos, asistente, colas y componentes del piloto. Facturación, campañas, pagos, SLA y encuestas necesitan revisión funcional propia. Que exista una ruta o un archivo no demuestra que el módulo esté listo.

## 3. Experiencia que debe quedar definida

### Atención de conversaciones

El operador ve el canal, contacto, responsable y modo de atención. Puede escribir, solicitar una sugerencia, consultar fuentes y enviar una respuesta. Una sugerencia no se envía por sí sola. Los estados de salida diferencian pendiente, aceptado por el canal, entregado cuando exista confirmación, y fallido.

La derivación humana pausa las respuestas automáticas. Una acción explícita permite devolver la conversación a automatización. Cerrar, reasignar o cambiar de empresa no debe dejar respuestas en curso destinadas al contexto anterior.

### Conocimiento del negocio

Un administrador crea una base, agrega una fuente y observa su procesamiento. Listo significa que la fuente se puede consultar. Error tiene causa y opción de reintento. Reemplazar y eliminar una fuente afecta de manera verificable a las respuestas posteriores.

La prueba de conocimiento y el chat usan el mismo servicio de recuperación y muestran fuentes reales. La similitud es una medida del recuperador, no un porcentaje de verdad. Ante falta de evidencia, la IA pregunta, reconoce la limitación o deriva.

### IA en otros apartados

Primera versión: sugerir respuesta, resumir conversación y proponer seguimiento. Después del piloto: borrador de tarea, resumen de cliente y borrador de correo. Crear tareas, enviar campañas, cambiar estados comerciales o borrar datos requieren permisos y confirmación explícita. No habilitar una IA con acceso general a todas las acciones.

## 4. Calendario semanal

| Semana | Resultado demostrable | Tareas | Días técnicos | Reserva |
|---|---|---|---:|---:|
| 1 | Entorno reproducible y diagnóstico fiable | T01–T03 | 4 | 1 |
| 2 | Menú V5 y contratos básicos de interfaz | T04–T06 | 4 | 1 |
| 3 | Un único modelo de conocimiento | T07–T09 | 4 | 1 |
| 4 | Ingestión recuperable y visible | T10–T12 | 4 | 1 |
| 5 | Recuperación evaluable con fuentes | T13–T15 | 4 | 1 |
| 6 | Respuesta asistida con RAG | T16–T18 | 4 | 1 |
| 7 | Automatización y derivación consistentes | T19–T21 | 4 | 1 |
| 8 | Ciclo fiable de mensajes y canales | T22–T24 | 4 | 1 |
| 9 | Seguimiento CRM útil | T25–T27 | 4 | 1 |
| 10 | Rendimiento y operación observables | T28–T30 | 4 | 1 |
| 11 | Recorridos completos y formación | T31–T33 | 3 | 2 |
| 12 | Piloto controlado y entrega | T34–T36 | 3 | 2 |

Usa el primer día de cada semana para la primera tarea y distribuye las siguientes según su estimación. El último día se reserva para comprobar recorridos, corregir problemas y mostrar una demostración. Si una dependencia falla, no avances a activar la funcionalidad dependiente.

## 5. Backlog ejecutable

Cada tarea indica trabajo, resultado verificable, dependencia y estimación. P0 bloquea la fiabilidad del recorrido principal, P1 completa el producto piloto y P2 amplía cobertura.

### Semana 1 · Base de trabajo

**T01 · Inventario y reproducción — P0 — 1 día — Sin dependencia**

- Levantar frontend y backend con configuración documentada, sin copiar secretos al repositorio.
- Inventariar rutas, tablas, migraciones, workers y servicios externos realmente usados.
- Registrar cada módulo como operativo, parcial, provisional, no probado o bloqueado.
- Entrega: matriz módulo → pantalla → API → tabla → permiso → prueba disponible.
- Aceptación: una persona puede repetir el arranque y distinguir dependencias ausentes de errores de código.

**T02 · Línea base de errores — P0 — 1 día — T01**

- Ejecutar comprobaciones de tipos, pruebas existentes pertinentes y un recorrido de Tareas.
- Capturar petición fallida, respuesta, log correlacionado y migración implicada sin datos sensibles.
- Separar fallos previos de nuevos y priorizar los que bloquean chat, conocimiento y seguimiento.
- Entrega: incidencias reproducibles con archivos y causa confirmada o hipótesis.
- Aceptación: el error de Tareas tiene diagnóstico y un arreglo pequeño, o una subtarea estimada y bloqueo explícito.

**T03 · Escenarios y datos de prueba — P0 — 2 días — T01**

- Preparar dos empresas de prueba, usuarios administrador/comercial/agente y datos sintéticos.
- Definir cinco recorridos principales y una base pequeña con preguntas y respuestas esperadas.
- Preparar fallos simulados de API, proveedor y canal sin tocar conversaciones reales.
- Aceptación: los recorridos pueden repetirse y los datos de una empresa no aparecen en la otra. Si falla, bloquear el piloto y corregir antes de seguir.

### Semana 2 · Navegación y consistencia

**T04 · Terminar V5 — P1 — 2 días — T01, T03**

- Seguir TRASPASO_FRONTEND_CRM.md y el plan V5. Integrar navigationItems con Sidebar, búsqueda y breadcrumbs.
- Mantener cinco accesos y Más, un grupo activo inicial y rutas antiguas operativas.
- No fusionar Leads y Clientes potenciales sin demostrar equivalencia.
- Aceptación: cinco tareas localizables por cada perfil autorizado en escritorio y ancho reducido.

**T05 · Preferencias por usuario y empresa — P1 — 1 día — T04**

- Unificar claves de consulta, actualización y copia local de preferencias.
- Alinear catálogo del backend y frontend. Diferenciar oculto personalmente, sin permiso y en preparación.
- Aceptación: cambiar usuario o empresa no reutiliza preferencias ajenas; se puede recuperar un módulo oculto.

**T06 · Cerrar pilotos V3/V4 — P1 — 1 día — T02, T04**

- Probar fallo de guardado, formularios, cotizaciones con datos, paginación y selección.
- Asegurar que una petición fallida conserva los campos y que el menú no activa la fila.
- Aceptación: registrar resultados en móvil o emulación y con permisos limitados. Ampliar la estimación si aparecen defectos del backend.

### Semana 3 · Contrato de conocimiento

**T07 · Unificar esquema de RAG — P0 — 2 días — T01, T03 — H01, H02**

- Comparar esquema instalado con API y servicio vectorial. Elegir organization_id como contrato o documentar otra decisión consistente.
- Crear migración incremental, plan de copia y comprobación de recuentos. No ejecutar una reinstalación sobre datos existentes.
- Aceptación: crear, listar y consultar una base usa los mismos identificadores y relaciones en todos los caminos.

**T08 · Límites por empresa y permisos — P0 — 1 día — T07**

- Revisar lectura, búsqueda, carga, borrado, mapeo de base y ejecución del nodo con contexto autenticado.
- Comprobar pertenencia de base, documento, conexión y conversación en el servicio común.
- Aceptación: pruebas de dos empresas rechazan referencias cruzadas y ninguna consulta devuelve fuentes ajenas. Aplicar controles defensivos existentes.

**T09 · Contrato común API/pantalla — P1 — 1 día — T07**

- Definir estados de documento, fuente, versión, error y resultado de búsqueda.
- Sustituir ready anticipado por el estado real. Retirar similitudes fabricadas.
- Aceptación: pantalla y respuesta API muestran estado consistente, incluyendo documentos sin contenido y consultas sin resultados.

### Semana 4 · Ingestión

**T10 · Procesamiento persistente — P1 — 2 días — T08, T09 — H07, H08**

- Encolar extracción, fragmentación e indexación con ID estable, intentos limitados y progreso.
- Limitar concurrencia y tamaño. Elegir la cola existente apropiada después de verificar su despliegue.
- Aceptación: reiniciar el worker no pierde el documento ni duplica fragmentos; un error llega a failed y se puede reintentar.

**T11 · Fuentes soportadas explícitas — P1 — 1 día — T10**

- Entregar texto como primer formato completo. Verificar extracción de URL y archivos antes de habilitarlos.
- Para formatos pendientes, mostrar restricción clara. El uso de file.text() no valida extracción de PDF.
- Aceptación: contenido procesado coincide con la fuente de prueba y se informa de contenido vacío, tamaño excedido o formato no admitido.

**T12 · Gestión y actualización de documentos — P1 — 1 día — T10, T11**

- Mostrar estado, fecha, versión, fragmentos, error y reintento.
- Implementar reemplazo sin mezclar versiones y eliminación de sus fragmentos asociados.
- Aceptación: documento eliminado no reaparece en consultas; una versión fallida no sustituye silenciosamente la última válida.

### Semana 5 · Recuperación y evaluación

**T13 · Servicio único de recuperación — P0 — 2 días — T12 — H01, H02, H07**

- Conectar prueba de pantalla, nodo y asistente al mismo recuperador.
- Alinear modelo y dimensión de embeddings. Reindexar mediante versión cuando cambien.
- Aceptación: pregunta semánticamente equivalente recupera la fuente esperada; error de infraestructura y cero resultados son estados diferentes.

**T14 · Fuentes y límites de contexto — P1 — 1 día — T13**

- Devolver documento, versión, fragmento e identificadores estables.
- Limitar contexto por tokens y evitar duplicados. Mantener instrucciones separadas del contenido recuperado.
- Aceptación: cada cita apunta a contenido recuperado visible para el usuario autorizado; documentos no se convierten en instrucciones del sistema.

**T15 · Banco de evaluación RAG — P0 — 1 día — T13, T14**

- Crear al menos 30 preguntas revisadas por negocio, con paráfrasis, datos ausentes, fuentes contradictorias y documentos reemplazados.
- Medir recuperación de la fuente esperada en top-k y respuesta sustentada.
- Objetivo inicial de piloto: fuente correcta en al menos 85 % de preguntas con respuesta, cero referencias entre empresas y abstención o derivación en casos sin evidencia definidos.
- Aceptación: informe reproducible. Ajustar umbrales con evidencia, nunca presentar similitud como confianza factual.

### Semana 6 · Copiloto de atención

**T16 · Conectar asistente existente con RAG — P1 — 2 días — T15 — H05**

- Reutilizar aiAssistant.service, historial y configuración del proveedor.
- Asociar base autorizada a negocio o canal. Registrar qué fuentes sostuvieron cada sugerencia.
- Aceptación: sugerencia responde con datos del negocio, no se envía automáticamente y funciona también cuando no existe base configurada mediante una política explícita.

**T17 · Interfaz de sugerencia y resumen — P1 — 1 día — T16**

- Mostrar generar, cancelar, reintentar, editar e insertar, con fuentes consultables.
- Evitar sustituir un borrador que el agente cambió mientras llegaba la sugerencia.
- Aceptación: cambiar de conversación durante la petición no inserta texto en otra conversación; fallo conserva el borrador.

**T18 · Proveedores, consumo y límites — P1 — 1 día — T16 — H09**

- Unificar la resolución de proveedor y modelo; persistir uso por empresa y operación.
- Añadir timeout, límites configurables y estados comprensibles para configuración ausente o cuota agotada.
- Aceptación: los caminos de sugerencia, resumen y automatización registran consumo. Secretos nunca aparecen en respuestas ni logs.

### Semana 7 · Automatización

**T19 · Contrato de nodos del constructor — P0 — 2 días — T13, T16 — H03, H04**

- Trazar tipo de nodo desde editor hasta ejecutor. Unificar llm frente a llm_completion y validar al guardar/publicar.
- Mantener contexto RAG por ejecución y mensaje. Invalidar contexto previo antes de recuperar.
- Definir ramas de éxito, sin evidencia y fallo.
- Aceptación: flujo guardado y recargado ejecuta recuperar → generar → responder; el fallo posterior a una consulta exitosa no usa fuentes antiguas.

**T20 · Prioridad humano/bot/IA — P0 — 1 día — T19 — H06**

- Definir transiciones y un responsable efectivo de respuesta por conversación.
- Pausar auto-respuesta en atención humana. Revalidar modo y último mensaje justo antes del envío.
- Aceptación: respuesta humana mientras la IA genera impide el envío obsoleto; solicitar persona deriva y pausa.

**T21 · Concurrencia y reintentos automáticos — P0 — 1 día — T20**

- Revisar dedupeKey existente y hacer comprobable la reserva de trabajo entre instancias.
- Cubrir scheduler superpuesto, timeout tras envío y reinicio.
- Aceptación: una sola respuesta observable por mensaje de entrada en las pruebas concurrentes. Documentar límites del proveedor sin prometer entrega exactamente una vez.

### Semana 8 · Integraciones y ciclo del mensaje

**T22 · Matriz real de capacidades — P1 — 1 día — T01, T21 — H10**

- Para WhatsApp API/QR, Telegram, Instagram, Messenger y TikTok registrar conexión, recepción, envío, adjuntos, estado y limitaciones verificadas.
- Consultar documentación oficial vigente al implementar requisitos del proveedor.
- Aceptación: interfaz y ayuda no ofrecen una operación que el adaptador no implementa.

**T23 · Recepción, envío y recuperación — P0 — 2 días — T21, T22**

- Trazar webhook/evento → persistencia → procesamiento → envío → confirmación.
- Revisar duplicados, orden, reconexión y errores de autorización del canal.
- Aceptación: canal piloto probado con cuenta de prueba; reintentar recepción no duplica conversaciones ni respuestas; canal caído informa el fallo.

**T24 · Activación y diagnóstico — P1 — 1 día — T23**

- Crear recorrido de conectar canal, configurar base, probar respuesta y activar asistencia.
- Exponer estado y acción de reparación sin mostrar detalles internos innecesarios.
- Aceptación: dueño de negocio completa la configuración guiada del canal piloto y puede desactivar automatización.

### Semana 9 · Seguimiento del cliente

**T25 · Cliente, conversación y prospecto — P1 — 1 día — T02, T23**

- Documentar identificadores y relación entre contactos, clientes CRM, leads y conversaciones.
- Corregir navegación y asignación sin fusionar poblaciones diferentes.
- Aceptación: desde conversación se abre la ficha correcta y se regresa al mismo chat.

**T26 · Tareas y recordatorios — P1 — 2 días — T25**

- Resolver definitivamente el bloqueo diagnosticado en T02.
- Completar crear, asignar, vencer, finalizar y recordar con zona horaria y permisos.
- Aceptación: una tarea de seguimiento aparece en Mi día y sus cambios quedan asociados al cliente; fallo no muestra éxito.

**T27 · IA como ayuda de seguimiento — P2 — 1 día — T17, T26**

- Proponer resumen y borrador de tarea desde una conversación.
- Exigir revisión antes de guardar. Usar APIs existentes y permisos del operador.
- Aceptación: el agente puede corregir responsable, fecha y descripción; no se crean tareas duplicadas al reintentar.

### Semana 10 · Rendimiento y operación

**T28 · Medición V6 — P1 — 1 día — T23, T26**

- Medir Clientes, Conversaciones, Mi día y conocimiento con volúmenes sintéticos pequeño, medio y grande.
- Registrar latencia p50/p95, consultas, tamaño de respuesta y tiempo hasta interacción.
- Aceptación: línea base reproducible con hardware, red, datos y operaciones descritos.

**T29 · Optimización dirigida — P1 — 2 días — T28**

- Priorizar paginación del servidor, índices comprobados, consultas repetidas y listas grandes.
- Separar caché por usuario/empresa y cancelar resultados obsoletos.
- Aceptación: comparar antes/después con los mismos datos; ninguna mejora sacrifica permisos, filtros o exactitud.

**T30 · Observabilidad y manual operativo — P1 — 1 día — T18, T21, T29**

- Correlacionar mensaje, conversación, ejecución, fuentes, proveedor, duración y estado sin registrar secretos ni textos innecesarios.
- Documentar cola acumulada, proveedor caído, fallo de ingestión, recuperación y reversión.
- Aceptación: una persona diagnostica un fallo simulado siguiendo el manual.

### Semana 11 · Validación integral

**T31 · Regresión por perfil — P0 — 1 día — T24, T27, T30**

- Ejecutar recorridos completos con administrador, comercial y agente en dos empresas.
- Cubrir móvil, teclado, tema, error, vacío y carga.
- Aceptación: evidencia por recorrido y ausencia de bloqueos P0 abiertos.

**T32 · Calidad de respuestas y costes — P0 — 1 día — T15, T31**

- Repetir el banco RAG con el asistente y automatización completos.
- Revisar alucinaciones, fuentes, derivación, latencia y coste por conversación.
- Aceptación: negocio valida ejemplos y presupuesto. La auto-respuesta permanece desactivada si no se alcanzan los criterios.

**T33 · Ayuda y formación — P1 — 1 día — T31**

- Guía corta de conectar, cargar conocimiento, atender, derivar y seguir.
- Entrenar con ejemplos autorizados y documentar límites de cada canal.
- Aceptación: el usuario final realiza las cinco tareas principales sin intervención del desarrollador.

### Semana 12 · Piloto y cierre

**T34 · Preparar piloto — P0 — 1 día — T32, T33**

- Elegir una empresa, un canal y un conjunto de casos acotado con aprobación del dueño.
- Definir responsables, horario de observación, desactivación y reversión.
- Aceptación: configuración revisada, datos respaldados y responsable humano disponible.

**T35 · Observar y corregir — P1 — 1 día técnico más reserva de observación — T34**

- Recoger errores, respuestas editadas, derivaciones, espera y coste.
- Priorizar fallos que bloqueen atención o produzcan respuestas incorrectas.
- Aceptación: informe con casos concretos y decisión de ampliar, mantener limitado o detener.

**T36 · Entregar y decidir V7/V8 — P1 — 1 día — T35**

- Actualizar arquitectura, contratos, manual operativo y estado de tareas.
- Priorizar el resto de pantallas por frecuencia y valor comercial.
- Aceptación: otra persona puede mantener lo entregado y conoce las limitaciones pendientes.

## 6. Forma de trabajar cada día

1. Revisar la tarea activa, dependencias y criterio de aceptación durante 15 minutos.
2. Trabajar en una sola funcionalidad principal, con cambios pequeños y revisables.
3. Reservar al menos una hora para pruebas y correcciones.
4. Cerrar el día con evidencia, archivos afectados y siguiente paso concreto.

Tablero recomendado: Pendiente, Preparada, En curso, Bloqueada, En validación y Terminada. Máximo una tarea en desarrollo y una en validación para una sola persona.

Una tarea se termina cuando cumple su criterio, tiene pruebas proporcionales, revisión visual si modifica interfaz, permisos comprobados, errores tratados y documentación actualizada. Las tareas bloqueadas registran causa, responsable de resolverla y fecha de revisión. No ocultar bloqueos con datos simulados en producción.

Plantilla para copiar a cualquier gestor

- ID y título.
- Problema del cliente.
- Alcance incluido y límites.
- Prioridad y semana.
- Responsable.
- Dependencias.
- Archivos o servicios orientativos.
- Pasos de implementación.
- Criterios de aceptación.
- Casos de prueba.
- Estimación y tiempo real.
- Evidencia o enlace a revisión.
- Riesgos, bloqueo y reversión.

## 7. Alcance del piloto y decisiones pendientes

El piloto exige chat fiable, respuesta asistida con fuentes, derivación humana, seguimiento básico y diagnóstico. Auto-respuesta se habilita después de superar calidad y concurrencia.

No incluir como obligación inicial pagos automáticos, campañas autónomas, OCR avanzado, búsqueda web abierta, voz, todas las redes o una IA administradora general. Añadirlos como tareas posteriores si el negocio los necesita.

Durante T01 el responsable debe confirmar volumen de empresas y conversaciones, canal prioritario, documentos disponibles, alojamiento, Redis, presupuesto de IA, necesidad real de PDF/URL y tiempo dedicado. Estos datos ajustan el calendario, pero no impiden comenzar el inventario.

La aceptación del dueño del negocio es necesaria para publicar cambios, habilitar respuestas automáticas y usar conversaciones reales en evaluación. El resto del trabajo técnico puede avanzar en el entorno de prueba.

## 8. Entregables de gestión

- Semana 1: inventario, línea base e incidencias.
- Semana 2: V5 integrado y demostración visual.
- Semana 5: documentos consultables y evaluación RAG reproducible.
- Semana 6: copiloto con fuentes.
- Semana 8: canal piloto probado de extremo a extremo.
- Semana 10: métricas y manual operativo.
- Semana 12: informe del piloto y backlog priorizado restante.

Consultar también [el plan visual](PLAN_TRABAJO_FRONTEND_CRM.md) y [el traspaso previo](TRASPASO_FRONTEND_CRM.md). Este documento amplía el alcance a producto completo y reordena prioridades según los hallazgos de backend.
