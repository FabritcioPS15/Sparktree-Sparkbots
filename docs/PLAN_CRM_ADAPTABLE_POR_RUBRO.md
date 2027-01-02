# Plan: CRM adaptable por tipo de negocio

## Estado de V1

Ya está implementado el primer flujo: pregunta persona natural/empresa, rubro y descripción; ofrece sugerencia de plantilla con el LLM global (o una plantilla local si no hay provider disponible); permite revisar módulos y guarda la selección por organización. El administrador puede reabrirlo desde Ajustes. El sidebar aplica esta selección como configuración compartida, y las preferencias personales siguen pudiendo ocultar módulos adicionales. La migración `024_organization_business_profiles.sql` debe aplicarse en la base antes de usarlo.

La recomendación usa el LLM para clasificar la descripción contra un catálogo cerrado de módulos y devuelve motivos breves. RAG no es necesario para esa clasificación; se reserva para responder con información propia del negocio en conversaciones. La respuesta del modelo nunca se aplica sin confirmación humana ni concede permisos.

## Objetivo

Que una organización nueva reciba una configuración inicial útil según su tipo de titular, rubro y descripción operativa. El producto debe conservar una base común y agregar módulos, campos y flujos configurables; no crear una versión separada del CRM por cada industria.

## Hallazgos del código actual

- El registro crea la organización con nombre, slug, plan y titular. Todavía no pregunta si el titular es persona natural o empresa, ni solicita rubro o actividad.
- `user_navigation_preferences` guarda módulos ocultos por usuario. Eso sirve para preferencias personales, pero no para definir la configuración inicial compartida por una empresa.
- Ya existen piezas reutilizables para varios verticales: clientes/contactos, CRM, leads, conversaciones, automatizaciones, recordatorios, calendario, tareas, reportes, notas y campos personalizados heredados.
- Los contactos también guardan `custom_attributes`. Es flexible, pero no alcanza para modelar relaciones, historial y validación de entidades como vehículo, cita, paciente o matrícula escolar.
- El calendario ya existe. Una cita de negocio puede empezar como un tipo de evento, pero necesita vínculo con contacto, estado, duración y recordatorios para ser confiable.

## Experiencia de alta

Después de crear la cuenta, mostrar un asistente corto con progreso y opción de completar después:

1. **Tipo de titular:** persona natural o empresa.
2. **Actividad:** elegir un rubro sugerido y permitir “Otro”.
3. **Descripción del negocio:** texto libre del trabajo, servicios y ciclo de atención. Esta respuesta ayuda a recomendar una plantilla y ejemplos, pero no debe activar módulos sin explicarlo.
4. **Plantilla sugerida:** vista previa de módulos y datos que quedarán disponibles. El usuario puede activar o desactivar módulos opcionales.
5. **Finalizar:** crear la configuración; luego permitir editarla desde Configuración del negocio.

La plantilla nunca debe ocultar una función esencial ni conceder permisos. RBAC del backend sigue siendo la barrera de acceso. La plantilla solo organiza la experiencia y propone defaults.

## Modelo configurable

Separar cuatro conceptos para que sean mantenibles:

- **Perfil del negocio:** tipo de titular, rubro, descripción, zona horaria y datos de configuración.
- **Plantilla:** identificador versionado, nombre, descripción, módulos sugeridos, campos y automatizaciones de ejemplo.
- **Configuración de módulos de organización:** módulos habilitados por el administrador de la empresa. Se combina con RBAC y con las preferencias personales de navegación.
- **Esquema de campos personalizados:** definiciones por entidad (`contact`, `appointment`, `vehicle`, `student`, etc.) con tipo, opciones, obligatoriedad y reglas. Los valores se guardan aparte para validar y filtrar correctamente.

No usar `custom_attributes` como almacén único para entidades relacionales ni guardar solamente etiquetas visuales de módulos. Las citas, vehículos y matrículas deben poder consultarse, relacionarse y conservar historial.

## Plantillas iniciales

| Rubro | Módulos sugeridos | Datos o procesos iniciales |
| --- | --- | --- |
| Revisiones técnicas / taller | Clientes, vehículos, calendario, recordatorios, conversaciones, reportes | Placa, marca, modelo, revisión, vencimiento, última visita y próxima llamada |
| Odontología / salud ambulatoria | Pacientes, calendario, recordatorios, conversaciones, notas, reportes | Servicio, profesional, cita, estado, seguimiento y próxima visita. Evitar historiales clínicos sensibles hasta definir controles y requisitos de privacidad |
| Belleza / cosmetología | Clientes, servicios, calendario, recordatorios, campañas, reportes | Servicio realizado, profesional, duración, cita, próxima sesión y frecuencia sugerida |
| Educación / colegios | Contactos, estudiantes, calendario, recordatorios, campañas, reportes | Estudiante, responsable, curso, ciclo y comunicaciones. Permisos reforzados para datos de menores |
| Importación / exportación | Clientes, empresas, leads, pipeline, tareas, conversaciones, reportes | Empresa, contacto, producto, operación, etapa, fecha estimada y responsable |
| Servicios profesionales / negocio general | Clientes, leads, calendario, tareas, automatizaciones, recordatorios, reportes | Servicio, responsable, fecha de seguimiento y ciclo de atención |

La plantilla general debe funcionar cuando el rubro sea “Otro”; el usuario puede describir su actividad y activar campos y módulos opcionales.

## Reglas para módulos

- **Base recomendada:** Conversaciones, Clientes/CRM, Automatizaciones, Recordatorios, Reportes y Configuración.
- **Opcionales por rubro:** Leads, Pipeline, Calendario, Tareas, Campañas, Productos/servicios y futuros módulos verticales.
- Mostrar una breve explicación junto al selector y permitir cambiar la selección más adelante.
- Los módulos que no se usan se ocultan de la navegación de la organización, pero sus rutas y APIs mantienen autorización server-side.
- La preferencia por usuario se aplica encima de la selección de organización. El usuario puede ocultar un módulo habilitado, pero no activar uno que la organización no tenga disponible.
- Los cambios de plantilla posteriores nunca borran datos. Una desactivación solo cambia navegación y acceso funcional; requiere confirmar si el módulo contiene procesos activos.

## Etapas de implementación

### V1 — Perfil y plantillas declarativas

- Añadir perfil de negocio persistido por organización y migración idempotente.
- Incorporar el asistente al alta y una pantalla para editar el perfil.
- Definir registro versionado de plantillas en código, sin lógica de negocio duplicada.
- Guardar la plantilla aplicada y módulos sugeridos/confirmados.
- Criterio de aceptación: un alta puede declarar persona/empresa, rubro y descripción; al iniciar sesión ve la plantilla elegida y puede revisarla.

### V2 — Módulos por organización

- Crear preferencias de módulos por organización, separadas de `user_navigation_preferences`.
- Aplicar el orden: permisos RBAC → disponibilidad del plan → módulos habilitados por organización → ocultos por usuario.
- Añadir pantalla de administración de módulos con estado, descripción y dependencias.
- Criterio de aceptación: dos usuarios de una empresa comparten la misma base de módulos y cada uno conserva sus preferencias personales.

### V3 — Campos por entidad

- [En curso] Crear definiciones y valores tipados por organización para contactos y citas; admitir texto, número, fecha, selección y booleano.
- [En curso] Dar a administradores una pantalla para crear campos y mostrar/editar valores desde el perfil de contacto.
- [Pendiente] Integrar valores de campos personalizados en filtros, búsqueda y exportaciones.
- Migrar gradualmente los datos reutilizables de `custom_attributes` sin romper integraciones actuales.
- [Parcial] Criterio de aceptación: los contactos pueden usar campos añadidos sin crear una copia de la página CRM; queda pendiente hacer lo mismo en la edición de citas y completar filtros/exportaciones.

### V4 — Flujos y recordatorios verticales

- Conectar fecha de próxima atención/vencimiento con tareas y recordatorios.
- Crear automatizaciones de ejemplo por plantilla, siempre como borradores revisables.
- Añadir calendario con tipo de evento, duración, estado, contacto y responsable.
- Criterio de aceptación: un negocio puede configurar un seguimiento por vencimiento o próxima cita y ver su ejecución e historial.

### V5 — PWA y notificaciones

- Añadir manifest e instalación de la aplicación web progresiva.
- Implementar suscripciones Web Push por usuario/dispositivo, gestión de permisos y revocación.
- Solicitar permiso después de que el usuario active notificaciones; nunca al cargar la página.
- Enviar notificaciones para mensajes entrantes, citas próximas y tareas asignadas, respetando preferencias y permisos.
- Criterio de aceptación: la app se instala en navegadores compatibles y el usuario recibe solo los eventos que habilitó.

## Orden recomendado

Construir V1 y V2 primero. Después elegir un vertical piloto con clientes reales —revisiones técnicas o cosmetología— y completar campos, citas y recordatorios en V3/V4. No conviene diseñar seis verticales a la vez antes de validar la estructura con un negocio piloto.

## Riesgos y límites

- Salud y educación pueden manejar información sensible o datos de menores: definir retención, auditoría y permisos antes de almacenar historial clínico o académico.
- La instalación PWA no garantiza notificaciones del sistema en todos los navegadores/dispositivos; la UI debe mostrar disponibilidad y estado de suscripción.
- El texto libre del negocio puede ayudar a sugerir una plantilla, pero la selección final debe ser visible y editable por una persona.
- Agregar un módulo a un plan comercial y habilitarlo para una organización son decisiones distintas; ambas deben verificarse en backend.
