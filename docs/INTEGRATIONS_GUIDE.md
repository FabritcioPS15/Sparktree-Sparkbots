# Guía de Integraciones - Plataformas y Conexiones

## Introducción
Este documento describe las integraciones disponibles para conectar SparkBot con plataformas externas, servicios de mensajería y sistemas de terceros. Cubre WhatsApp, Instagram, TikTok, Mercado Libre y otras conexiones.

## Integraciones Principales

### 1. WhatsApp Cloud API
La integración principal para mensajería masiva y gestión profesional.

#### Modalidades de Conexión

| Modalidad | Descripción | Requisitos |
|-----------|-------------|------------|
| **WhatsApp Cloud** | Conexión oficial a través de Meta API | - Cuenta Business Manager verificada<br>- Aplicación Meta configurada<br>- Token de verificación<br>- Token de acceso |
| **WhatsApp QR** | Onboarding mediante código QR | - Teléfono físico con WhatsApp instalado<br>- Cámara del dispositivo<br>- Navegador con acceso a internet |

#### Configuración WhatsApp Cloud

1. **En la Consola de Meta**:
   - Ve a Business Manager > Configuración > Conexiones
   - Crea una nueva aplicación WhatsApp
   - Obtén el `APP SECRET` y `VERIFY TOKEN`
   - Configura los webhooks (URLs de callback)

2. **En SparkBot**:
   - Ve a `Integraciones → WhatsApp`
   - Selecciona "Conexión Cloud"
   - Ingresa el `APP SECRET` del Meta Developer Portal
   - Ingresa el `VERIFY TOKEN` (cualquier cadena secreta)
   - Sube el certificado SSL si es necesario
   - Guarda la configuración

3. **Probar Conexión**:
   - Usa el endpoint `GET /api/system/webhooks/providers/:tenantId/:provider/test`
   - Debería responder: "Conexión exitosa. Modelo responde correctamente."
   - Revisa los logs si hay errores de firma

#### Flujo de Mensajes (Cloud API)

1. **Entrada de Mensaje**:
   - Meta envía webhook con el mensaje entrante
   - SparkBot verifica la firma HMAC (X-Hub-Signature-256)
   - Procesa el mensaje a través del motor de flujos
   - Responde con `200 OK` en 20 segundos (especificación Meta)

2. **Envío de Mensaje**:
   - El bot genera una respuesta a través de LLM o flujo automatizado
   - SparkBot envía a través de la Cloud API de Meta
   - El mensaje llega al usuario en tiempo real

3. **Medios (Imágenes, Videos, Documentos)**:
   - Meta envía un `media ID` (no URL público)
   - SparkBot descarga el media desde graph.facebook.com
   - Sube a Supabase Storage y deja una URL pública
   - El mensaje se muestra con el media completo en el inbox

#### Estado de la Conexión
- **connecting**: Configurándose por primera vez
- **connected**: Conexión activa y operativa
- **disconnected**: Conexión perdida, requiere reconexión
- **error**: Error de configuración o de API

### 2. WhatsApp QR (Onboarding Tradicional)
Alternativa para organizaciones sin cuenta Business Manager o que prefieren configuración manual.

#### Flujo QR

1. **Acceso**:
   - Ve a `Integraciones → WhatsApp → QR Onboarding`
   - Se genera un código QR único para tu organización

2. **Configuración en el Teléfono**:
   - Abre WhatsApp en tu teléfono
   - Ve a Configuración > Dispositivo > Vincular dispositivo
   - Escanea el código QR mostrado en SparkBot
   - Sigue las instrucciones en pantalla

3. **Verificación**:
   - Una vez escaneado, el teléfono se conecta a tu organización en SparkBot
   - El estado cambia a "connected" automáticamente
   - Empiezas a recibir y enviar mensajes inmediatamente

#### Ventajas QR
- ✅ No requiere cuenta Business Manager
- ✅ Configuración rápida (2-3 minutos)
- ✅ Funciona con cualquier teléfono con WhatsApp
- ✅ Ideal para pequeños equipos o pruebas

#### Limitaciones QR
- ❌ No soporta mensajes masivos automáticos
- ❌ No tiene acceso a Analytics avanzados de Meta
- ❌ Dependencia del teléfono conectado (si apagas el teléfono, el bot deja de responder)
- ❌ Límite de características comparado con Cloud API

### 3. Instagram Integration
Integración para mensajes directos de Instagram.

#### Configuración

1. **En Facebook Developer**:
   - Ve a Instagram Basic Display o Graph API
   - Crea una nueva aplicación
   - Obtén el `APP SECRET` y tokens necesarios
   - Configura los webhooks para mensajes directos

2. **En SparkBot**:
   - Ve a `Integraciones → Instagram`
   - Ingresa el `APP SECRET` y `VERIFY TOKEN`
   - Selecciona el modo de conexión (Basic Display o Graph API)
   - Guarda la configuración

3. **Modos Disponibles**:
   - **Basic Display**: Para leer perfiles e información básica
   - **Graph API**: Para enviar y recibir mensajes directos completos

#### Limitaciones
- Requiere cuenta de desarrollador de Meta
- Los mensajes tienen límites diarios según la política de Instagram
- No todos los tipos de contenido están disponibles (solo texto, imágenes básicas)

### 4. TikTok Integration
Para conectar con la plataforma TikTok y recibir mensajes a través de esa red.

#### Configuración Básica
1. Ve a `Integraciones → TikTok`
2. Ingresa las credenciales de tu cuenta de TikTok Business
3. Configura el webhook URL para recibir eventos
4. Verifica la conexión

#### Casos de Uso
- Recibir consultas sobre productos mostrados en videos
- Responder a comentarios con mensajes directos
- Capturar leads desde el perfil de TikTok

### 5. Mercado Libre Integration
Para sincronizar catálogos y pedidos con Mercado Libre.

#### Funcionalidades
- **Sincronización de Catálogo**: Productos de ML sincronizados con el catálogo de SparkBot
- **Órdenes Pedidas**: Nuevos pedidos de Mercado Libre se importan automáticamente
- **Estado de Envío**: Actualización de estatus de despacho y entrega
- **Notificaciones**: Alertas de pagos, envios y entregas

#### Configuración
1. En `Integraciones → Mercado Libre`
2. Ingresa tus credenciales de desarrollador ML (Client ID/Secret)
3. Configura los webhooks de notificaciones
4. Mapea los campos del catálogo
5. Activa la sincronización automática

## Integraciones Adicionales

### 6. Plataformas de Soporte
- **Zendesk**: Sincronización de tickets y clientes
- **Freshdesk**: Integración similar a Zendesk
- **Intercom**: Mensajería proactiva y chat

### 7. Sistemas de Pago
- **Stripe**: Procesamiento de pagos y suscripciones
- **PayPal**: Pagos alternativos
- **Mercado Pago**: Para regiones latinas

### 8. Herramientas de Analítica
- **Google Analytics**: Seguimiento de eventos y conversiones
- **Mixpanel**: Análisis de comportamiento de usuarios
- **Amplitude**: Segmentación y embudos de conversión

## Guía de Webhooks

### Estructura de un Webhook

Los webhooks siguen el formato estándar de Meta:

```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "WABA_ID",
    "changes": [{
      "value": {
        "messaging_product": "whatsapp",
        "metadata": {
          "display_phone_number": "525512345678",
          "phone_number_id": "PN123456789"
        },
        "messages": [{
          "from": "525512345678@c.us",
          "id": "mid.1234567890",
          "timestamp": 1234567890,
          "type": "text",
          "text": {"body": "Hola!"}
        }]
      }
    }]
  }]
}
```

### Verificación de Firma (Security)

Todos los webhooks entrantes deben ser verificados:

1. **Header X-Hub-Signature-256**: Contiene la firma HMAC-SHA256
2. **Body Raw**: El cuerpo raw de la petición (buffer)
3. **Secret**: Tu `APP_SECRET` configurado en el panel

#### Código de Verificación (Resumido)
```typescript
const signature = req.headers['x-hub-signature-256'];
const expected = 'sha256=' + crypto.createHmac('sha256', appSecret)
  .update(rawBody)
  .digest('hex');
return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
```

### Manejo de Events Específicos

#### account_update
- `MM_LITE_TERMS_SIGNED`: ToS firmado por el usuario
- `AD_ACCOUNT_LINKED`: Cuenta linked (legacy)
- Se persiste en `platform_webhook_events` table

#### messages
- Mensajes de texto, imagen, video, audio, documento, ubicación, contacto
- Botones interactivas y listas
- Respuestas rápidas

#### statuses
- `sent`: Mensaje enviado
- `delivered`: Entregado al servidor de Meta
- `read`: Leído por el usuario
- `failed`: Falló el envío

## Guía de Media Handling (Archivos Multimedia)

### Descarga y Subida de Medios

Cuando Meta envía un mensaje con media:

1. **Meta envía**: `media ID` (ej. "1234567890")
2. **SparkBot descarga**: 
   ```typescript
   const metaResponse = await axios.get(
     `https://graph.facebook.com/v21.0/${mediaId}`,
     { headers: { Authorization: `Bearer ${accessToken}` } }
   )
   ```
3. **Obtiene URL temporal**: `metaResponse.data.url`
4. **Descarga el archivo**:
   ```typescript
   const binaryResponse = await axios.get(downloadUrl, {
     responseType: 'arraybuffer',
     timeout: 30000,
     maxContentLength: 25 * 1024 * 1024
   })
   ```
5. **Sube a Supabase Storage**:
   ```typescript
   const publicUrl = await uploadChatMedia({
     organizationId,
     buffer: Buffer.from(binaryResponse.data),
     contentType,
     filename: mediaObject.filename,
     prefix: 'inbound'
   })
   ```
6. **Deja URL pública**: El mensaje ahora muestra la URL en lugar de "Archivo no disponible"

### Tipos de Media Soportados
- **image**: Imágenes (JPEG, PNG)
- **video**: Videos (MP4, MOV)
- **audio**: Audio (OGG, MP3)
- **document**: Documentos (PDF, ZIP, etc.)
- **sticker**: Stickers animados
- **location**: Ubicación geográfica

### Límites de Tamaño
- **Imágenes**: Hasta 5MB
- **Videos**: Hasta 16MB
- **Audio**: Hasta 10MB
- **Documentos**: Hasta 100MB
- **Tamaño total por mensaje**: 25MB (límite de Meta)

## Guía de Multi-WhatsApp

### Múltiples Números por Organización

Puedes tener varios números de WhatsApp conectados a una sola organización:

#### Ventajas
- **Atención segmentada**: Diferentes números para departamentos (ventas, soporte, marketing)
- **Respaldo**: Si un número falla, otros toman el relevo
- **Horarios diferentes**: Números con horarios de atención diferentes
- **Campañas específicas**: Números para campañas específicas

#### Configuración

1. Ve a `Integraciones → WhatsApp → Conexiones`
2. Haz clic en "Añadir Nueva Conexión"
3. Selecciona la modalidad (Cloud o QR)
4. Asigna un nombre/etiqueta al número (ej. "Ventas", "Soporte")
5. Configura el método de conexión
6. Guarda y verifica

#### Gestionar Conexiones Activas

En la página de conexiones verás:
- Nombre de la conexión
- Estado (connected/disconnected)
- Última actividad
- Número de teléfono
- Método (cloud/qr)
- Botón para desconectar/reconectar

#### Enrutamiento de Mensajes

Puedes enrutar mensajes según el número entrante:
- Número de ventas → Flujo de ventas
- Número soporte → Flujo de soporte
- Número marketing → Campañas promocionales

Cada número tiene un `platform_connection_id` que se asocia a las conversaciones y mensajes.

## Guía de Plataforma Multi-Servicio

### multiPlatformService

Servicio que maneja la normalización y envío de mensajes Across multiple platforms.

#### Funciones Principales

```typescript
// Verificar webhook de cualquier plataforma
multiPlatformService.verifyWebhook('telegram', req, res)

// Manejar webhook de cualquier plataforma
multiPlatformService.handleWebhook('telegram', req, res)
```

#### Plataformas Soportadas
- **whatsapp**: Cloud API y QR onboarding
- **instagram**: Direct messages
- **tiktok**: Mensajes y comentarios
- **facebook_messenger**: Mensajes de Facebook

#### Flujo Normalizado

El servicio normaliza los mensajes entrantes para que el motor de flujos pueda procesarlos independientemente de la plataforma de origen:

```typescript
// Ejemplo de normalización
{
  platform: 'whatsapp' | 'instagram' | 'tiktok' | 'facebook_messenger',
  type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'location' | 'contact',
  content: string, // Cuerpo del mensaje
  from: string, // Número/ID del remitente
  metadata: { /* metadatos específicos de la plataforma */ }
}
```

## Migración de Integraciones

### De QR a Cloud API

Si estás usando QR y quieres migrar a Cloud API:

1. **En Meta**:
   - Crea una nueva aplicación WhatsApp Business
   - Genera tokens y secretos nuevos
   - Configura webhooks con la nueva URL

2. **En SparkBot**:
   - Ve a Integraciones → WhatsApp → Configuración
   - Selecciona "Migrar a Cloud"
   - Ingresa los nuevos credentials de Meta
   - Ejecuta la migración de datos históricos
   - Verifica que los mensajes antiguos sigan accesibles

3. **Pasos Post-Migración**
   - Los números QR se desconectan automáticamente
   - Los flujos activos se mantienen
   - Los contactos y conversaciones se conservan
   - Notifica a tus usuarios sobre el cambio (opcional)

### Adding New Platform

Para agregar una plataforma nueva:

1. Crea el servicio en `integrations/platform/`
2. Agrega las rutas en `integrations/.routes.ts`
3. Configura los webhooks en el developer portal de la plataforma
4. Prueba el endpoint `test` correspondiente
5. Agrega al menú de integraciones si es necesario

## Preguntas Frecuentes

### ¿Puedo tener ambos, QR y Cloud API, activos al mismo tiempo?
No recomendado. Los dos modos pueden entrar en conflicto. Se sugiere desconectar el modo QR antes de activar Cloud API.

### ¿Qué pasa si pierdo mi token de verificación?
Puedes generar uno nuevo en el Developer Portal de Meta y actualizarlo en SparkBot. Los mensajes en curso no se verán afectados.

### ¿Tiene costo adicional el usar Cloud API vs QR?
Cloud API tiene tarifas por mensaje según la política de Meta (mensajes de entrada son gratuitos, mensajes de salida tienen costo). QR no tiene costo adicional beyond el plan de WhatsApp normal.

### ¿Puedo cambiar el número de WhatsApp sin perder historial?
Sí, pero el historial nuevo se asociará al nuevo número. Los mensajes históricos del número anterior permanecerán en la base de datos pero no recibirán nuevos mensajes.

### ¿Cómo soluciono el error "Invalid webhook signature"?
1. Verifica que el `APP_SECRET` en SparkBot coincida con el de Meta
2. Asegúrate de que el `rawBody` no haya sido modificado por el proxy
3. Revisa que haya 20 segundos para responder el webhook
4. Revisa los logs del servicio de webhooks para detalles del error