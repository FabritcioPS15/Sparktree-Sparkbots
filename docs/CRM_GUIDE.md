# Guía de CRM - Gestión de Clientes y Oportunidades

## Introducción
Este documento describe el módulo de Gestión de Relación con el Cliente (CRM) y cómo utilizar sus funcionalidades para organizar y hacer seguimiento de tus clientes y oportunidades de venta.

## Módulos Principales

### 1. Gestión de Clientes (Clients)
Accede vía: `/crm/clients`

#### Operaciones Disponibles
- **Listar Clientes**: Ver todos los clientes de tu organización con paginación y búsqueda
- **Crear Cliente**: Agregar un nuevo cliente al sistema
- **Editar Cliente**: Actualizar información del cliente (nombre, email, teléfono, empresa, estatus)
- **Eliminar Cliente**: Remover un cliente del sistema

#### Campos del Cliente
| Campo | Descripción | Ejemplo |
|-------|-------------|---------|
| **Nombre** | Nombre completo o razón social | "Empresa XYZ" |
| **Email** | Corre electrónico de contacto | "contacto@empresa.com" |
| **Teléfono** | Número de teléfono WhatsApp | "+525512345678" |
| **Company** | Nombre de la empresa | "SparkTree" |
| **Status** | Estado del cliente | "lead", "prospect", "customer", "churned" |
| **Source** | Origen del cliente | "manual", "web", "referral" |
| **Assigned To** | Usuario responsable | Nombre del agente |

#### Estatus del Cliente
- **lead**: Cliente potencial que aún no califica
- **prospect**: Cliente que ha mostrado interés
- **customer**: Cliente activo con compras previas
- **churned**: Cliente que canceló su suscripción

### 2. Embudo de Ventas (Deals)
Accede vía: `/crm/deals`

#### Etapas del Embudo
El embudo tiene 6 etapas por defecto:

1. **Prospectación** (Prospecting) - `#6366f1` - Azul
2. **Calificación** (Qualification) - `#8b5cf6` - Violeta
3. **Propuesta** (Proposal) - `#ec4899` - Rosa
4. **Negociación** (Negotiation) - `#f59e0b` - Ámbar
5. **Ganado** (Closed Won) - `#10b981` - Verde
6. **Perdido** (Closed Lost) - `#ef4444` - Rojo

#### Campos del Trato (Deal)
| Campo | Descripción | Valor por Defecto |
|-------|-------------|-------------------|
| **Nombre** | Nombre del producto/servicio | Requerido |
| **Valor** | Monto en USD | 0 |
| **Probabilidad** | % de probabilidad de cerrar | 10% |
| **Fecha Cierre Estimada** | Fecha esperada para cerrar | - |
| **Cliente Asignado** | Usuario responsable | - |
| **Notas** | Observaciones adicionales | - |

#### Métricas del Embudo
- **Total de Oportunidades**: Número total de deals en el sistema
- **Valor Total**: Suma de todos los valores de deals
- **Valor Ganado**: Suma de deals con etapa "Ganado"
- **Tasa de Conversión**: Porcentaje de leads que se convierten en customers

### 3. Cotizaciones (Quotes)
Accede vía: `/crm/quotes`

#### Crear una Cotización
1. Ve a Cotizaciones → Nuevo
2. Llena la información básica:
   - Número de cotización (automático)
   - Nombre del cliente
   - Email y teléfono
   - Fecha y fecha de expiración
   - Impuestos y descuentos
   - Notas
3. Agrega items (productos/servicios):
   - Descripción
   - Cantidad
   - Precio unitario
4. Guarda y genera la cotización

#### Estados de Cotización
- **borrador**: Cotización en construcción
- **enviada**: Cotización enviada al cliente
- **aprobada**: Cliente aprobó la cotización
- **vencida**: Fecha de expiración alcanzada
- **cancelada**: Cotización cancelada

### 4. Panel de Control (Dashboard)
Accede vía: `/crm/dashboard`

#### Métricas Disponibles
- **Total de Clientes**: Número general de clientes en el sistema
- **Total de Oportunidades**: Count de deals activos
- **Clientes Potenciales**: Oportunidades que no están aún registradas como clientes
- **Clientes por Estatus**: Desglose por lead, prospect, customer, churned
- **Oportunidades por Etapa**: Distribución en las 6 etapas del embudo
- **Valor Total de Oportunidades**: Suma monetaria de todos los deals
- **Valor Ganado**: Monto total de deals cerrados exitosamente
- **Tasa de Conversión**: Percentage de leads que se convierten en clientes pagadores

#### Gráficos y Visualizaciones
- **Distribución por Etapa**: Gráfico de barras mostrando deals por cada etapa
- **Evolución Temporal**: Serie temporal de deals creados y cerrados
- **Performance por Agente**: Deals y ventas por usuario asignado

## Guías Prácticas

### Capturar un Nuevo Lead
1. Ve a Clientes → Crear Cliente
2. Llena: Nombre, Email, Teléfono, Company
3. Asigna un vendedor responsable
4. Estatus inicial: "lead"
5. El cliente aparecerá en el panel de control

### Mover un Lead a Oportunidad
1. En la lista de clients, selecciona el cliente
2. Haz clic en "Crear Oportunidad" o deal
3. Llena: Nombre del producto/servicio, Valor estimado
4. Selecciona la etapa inicial: "Prospectación"
5. El deal ahora aparecerá en el embudo de ventas

### Seguimiento de una Oportunidad
1. Ve a Deals en el panel de control
2. Filtra por etapa actual
3. Haz clic en el deal para ver detalles
4. Actualiza la etapa según avance: Prospectación → Calificación → Propuesta → Negociación → Ganado/Perdido
5. Agrega notas en cada etapa para registrar el progreso

### Gestión de Cotizaciones para un Cliente
1. En el perfil del cliente, ve a la pestaña "Cotizaciones"
2. Ver todas las cotizaciones emitidas a ese cliente
3. Crear nueva cotización con los productos/servicios
4. Cambiar el estado según la respuesta del cliente
5. Si el cliente aprueba, convertir la cotización en un deal ganado

## Información Adicional

### Validación de Referencias
El sistema valida que los IDs de clientes y usuarios asignados existan y pertenezcan a tu organización antes de guardar cambios.

### Límites y Capacidad
- Los planes gratuitos tienen límite de X clientes/ deals
- Los planes profesionales ilimitan el número de registros
- Los planes enterprise tienen reportes personalizados y exportación de datos

### Integraciones Disponibles
- Sincronización con Google Sheets
- API REST para sistemas externos
- Webhooks para eventos de cambio de estado