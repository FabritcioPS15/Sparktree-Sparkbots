# Guía de Billing - Suscripciones y Pagos

## Introducción
Este documento describe el módulo de facturación y gestión de suscripciones. Cubre la creación, administración y seguimiento de planes, suscripciones y pagos para tu organización.

## Planes Disponibles

Accede a la lista de planes vía: `/billing/plans`

### Tipos de Plan
| Tipo | Descripción | Características |
|------|-------------|-----------------|
| **Starter** | Plan básico para pequeñas empresas | Funcionalidades esenciales, límite de contactos |
| **Professional** | Plan profesional para equipos en crecimiento | Funcionalidades completas, límites elevados |
| **Enterprise** | Plan empresarial para organizaciones grandes | Funcionalidades avanzadas, límites ilimitados, soporte prioritario |

### Características por Plan
Cada plan incluye características específicas:

| Característica | Starter | Professional | Enterprise |
|----------------|---------|--------------|------------|
| **Mensajes Mensuales** | 1,000 | 10,000 | Ilimitado |
| **Canales Concurrentes** | 1 | 3 | 5 |
| **Contactos Almacenados** | 100 | 1,000 | Ilimitado |
| **Automatizaciones** | Básicas | Avanzadas | Ilimitadas |
| **Reportes Personalizados** | No | Sí | Sí + Exportación |
| **Soporte** | Comunidad | Email | Prioritario 24/7 |

### Planes Actuales de tu Organización
Para ver qué plan tiene tu organización actual:
1. Ve a `Configuración → Billing`
2. Selecciona tu organización
3. Verá el plan activo, fecha de inicio/fin y características incluidas
4. Podrás ver el uso actual vs. límite

## Gestión de Suscripciones

### 1. Contratar un Nuevo Plan
Accede vía: `/billing/subscriptions` (POST)

#### Pasos para Contratar
1. Selecciona el plan deseado (Starter, Professional, Enterprise)
2. Elige el ciclo de pago: mensual o anual
3. Si es nuevo, especifica días de prueba (0-14 días)
4. Confirma la creación

#### Después de la Contratación
- El sistema crea automáticamente una suscripción
- Se genera el primer ciclo de facturación
- El estado inicial es "active" (activa)
- Recibirás la primera factura inmediatamente

### 2. Cambiar de Plan
Accede vía: `/billing/subscriptions/:id` (PUT)

#### ¿Cuándo Cambiar?
- Necesitas más características del plan actual
- Quieres reducir costos bajando a un plan básico
- El equipo creció y necesita más límites

#### Pasos para Cambiar
1. Ve a tus suscripciones actuales
2. Selecciona la suscripción a modificar
3. Elige el nuevo plan deseado
4. Define si el cambio es:
   - **Inmediato**: Cambia al instante (puede haber差价)
   - **Al final del período**: Cambia cuando termine el ciclo actual

### 3. Cancelar Suscripción
Accede vía: `/billing/subscriptions/:id/cancel` (POST)

#### Opciones de Cancelación
- **Cancelar al final del período**: La suscripción sigue activa hasta que termine el ciclo pagado
- **Cancelar inmediatamente**: Acceso termina de inmediato (reembolsos según política)

#### Qué Ocurre Después
- El acceso al plan premium termina al final del período
- Los datos se conservan por 30 días en modo de solo lectura
- Puedes reactivar en cualquier momento (pueden aplicarse cargos anteriores)
- Se genera un reporte de cancelación con motivo y métricas

## Facturación e Invoices

### 1. Ver Facturas
Accede vía: `/billing/invoices/:tenantId`

#### Información en Cada Factura
- **Número**: Identificador único (formato: INV-YYYYMMDDNNNN)
- **Fecha de Emisión**: Cuándo se generó
- **Fecha de Vencimiento**: Cuándo debe pagarse (7 días después de emisión)
- **Estados**: pending (pendiente), paid (pagada), overdue (vencida), failed (falló)
- **Monto Total**: En USD
- **Elementos**: Desglose de artículos/servicios

#### Filtrar Facturas
- Por fecha de emisión o vencimiento
- Por estado (pendientes, pagadas, vencidas)
- Por período (mes actual, trimestre, año)

### 2. Pagar una Factura
Accede vía: `POST /billing/invoices/:id/pay`

#### Métodos de Pago
- **Tarjeta de Crédito/Débito**: Ingresa el ID del método de pago guardado
- **PayPal u otros**: Según configuración de tu organización

#### Proceso de Pago
1. Selecciona la factura a pagar
2. Ingresa el ID del método de pago (o agrega uno nuevo)
3. Confirma el pago
4. El estado cambia de "pending" a "paid"
5. Se registra la fecha y hora del pago

### 3. Métodos de Pago Guardados
Accede vía: `/billing/payment-methods/:tenantId`

#### Agregar un Nuevo Método
1. Ve a Métodos de Pago → Agregar
2. Selecciona el tipo: "card" (tarjeta) o "manual"
3. Proveedor: Stripe, PayPal, manual, etc.
4. Últos 4 dígitos del número de tarjeta (para tarjetas)
5. Fecha de expiración (mes/año)
5. Marcar como método por defecto si deseas

#### Establecer Predeterminado
- Solo un método puede ser "predeterminado" por organización
- Al pagar una factura, se usa el método predeterminado a menos que especifiques otro
- Puedes cambiar el método predeterminado en cualquier momento
- Los métodos no predeterminados pueden desmarcarse

### 4. Uso y Cuotas
Accede vía: `/billing/usage/:tenantId` y `/billing/limits/:tenantId`

#### Métricas de Uso
- **Mensajes Enviados**: Cantidad de mensajes este período
- **Canales Activos**: Número de canales concurrentes
- **Contactos**: Número de contactos únicos
- **Automatizaciones Ejecutadas**: Count de flujos automáticos

#### Estados de Límite
| Estado | Descripción |
|--------|-------------|
| **within_limit** | Uso dentro del límite permitido |
| **approaching_limit** | Al 80% del límite, próxima alerta |
| **limit_exceeded** | Ha superado el límite (puede incurrir en cargos extra) |
| **unlimited** | Plan con uso ilimitado |

#### Quota Exceeded (Límite Excedido)
Si excedes tu límite:
1. El sistema lanzará un error `QuotaExceededError`
2. Las nuevas operaciones pueden ser rechazadas
3. Recibirás una notificación por email
4. Puedes:
   - Esperar al próximo período de facturación
   - Actualizar a un plan con límites más altos
   - Pagar por uso adicional (planes enterprise)

## Configuración Avanzada

### Plan Features (Features por Plan)
Las características habilitadas por plan se definen en `plan.catalog`:

```typescript
// Ejemplo de características por plan type
PLAN_ENTITLEMENTS = {
  starter: [feature1, feature2],
  professional: [feature1, feature2, feature3, feature4],
  enterprise: [feature1, feature2, feature3, feature4, feature5, feature6]
}
```

### HasFeature Check
Para verificar si una organización tiene una característica:
```typescript
billingService.hasFeature(entitlement, PlanFeature.AUTO_RESPONSES)
```

### Plan Type Normalization
Los planes pueden tener tipos normalizados:
- `starter`, `professional`, ` enterprise`
- O IDs personalizados en la base de datos

### Normalizar Límites
Los límites se normalizan para comparar contra el uso real:
```typescript
normalizePlanLimits(planType, planLimits)
```

## Guías Prácticas

### Migración de Plan
1. **De Starter a Professional**:
   - Verifica que tus necesidades superen los 1,000 contactos
   - Revisa el aumento en límites de mensajes (1,000 → 10,000)
   - Considera las nuevas características (automatizaciones avanzadas, reportes)
   - Programa la migración al final de tu período de facturación actual

2. **De Professional a Enterprise**:
   - Necesitas más de 3 canales concurrentes
   Requis ilimitados de contactos y automatizaciones
   - Requiere soporte prioritario 24/7
   - Considera el costo-beneficio para tu organización

### Cambio de Ciclo de Pago (Mensual ↔ Anual)
1. Ve a tus suscripciones actuales
2. Selecciona "Cambiar ciclo"
3. Elige mensual o anual
4. Si es anual, pueden aplicarse descuentos del 10-20%
5. El cambio afecta la fecha de renovación futura

### Configurar Recordatorios de Pago
1. Los sistemas envían recordatorios automáticos:
   - 3 días antes del vencimiento
   - El día del vencimiento
   - 3 días después del vencimiento (si está pendiente)
2. Puedes personalizar estos recordatorios en la configuración de la organización
3. Configura notificaciones por email o SMS según preferencia

### Reportes de Uso Mensual
1. Ve a `Billing → Usage`
2. Selecciona el período mensual
3. Verás gráficos de:
   - Uso actual vs. límite
   - Tendencia de crecimiento
   - Comparación con períodos anteriores
4. Descarga reportes CSV para análisis externo

## Preguntas Frecuentes

### ¿Puedo cambiar de plan en medio del período?
Sí, los cambios son proporcionales. Se te cobrará la diferencia (o recibirás un crédito) dependiendo de cuántos días faltan en tu período actual.

### ¿Qué sucede con mis datos si cancelo mi suscripción?
Tus datos se conservan por 30 días en modo de solo lectura. Puedes reactivar tu suscripción dentro de ese período para recuperar el acceso completo. Después de 30 días, los datos pueden ser purgados según tu plan y retención de datos.

### ¿Cómo activo mi período de prueba?
Durante el registro o al contratar un plan, especifica los días de prueba (0-14). El sistema te dará acceso completo durante ese período y te notificará 3 días antes de que termine.

### ¿Puedo tener múltiples suscripciones por organización?
Normalmente, cada organización tiene una suscripción activa principal. Para casos especiales (múltiples marcas o divisiones), contacta al equipo de ventas para opciones enterprise.

### ¿Qué pasa si excedo mis límites de forma accidental?
1. Las nuevas operaciones pueden ser bloqueadas temporalmente
2. Recibirás una notificación automática
3. Puedes actualizar tu plan al instante o al final del período
4. No hay penalizaciones por excedentes accidentales en planes enterprise