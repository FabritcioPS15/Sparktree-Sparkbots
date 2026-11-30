# Guía de Automatización - Flujos de Trabajo

## Introducción
Esta guía te ayudará a crear y gestionar flujos de trabajo automatizados para tu bot de WhatsApp. Los flujos te permiten diseñar experiencias conversacionales sin necesidad de programar.

## Estructura de un Flujo

Cada flujo consiste en nodos conectados que representan diferentes acciones o decisiones. Los nodos se organizan por categorías:

### Categorías de Flujos

| Categoría | Icono | Caso de Uso |
|-----------|-------|-------------|
| **Ventas** | 💰 | Ofrecer productos, cotizaciones y procesos de venta |
| **Soporte** | 🆘 | Atender preguntas frecuentes y problemas comunes |
| **Marketing** | 📢 | Campañas promocionales y contenido de marca |
| **Inducción** | 🧭 | Onboarding de nuevos clientes y bienvenida |
| **Otro** | ℹ️ | Casos de uso generales |

### Nodos Disponibles

#### 🔸 Nodos de Disparo (Trigger)
- **Palabras Clave**: Inicia el flujo cuando el usuario envía un mensaje que coincide con palabras clave específicas
  - *Ejemplo*: Palabras: "precio", "cotización", "cuanto cuesta"
- **Mensaje Simple**: Cuando el usuario envía cualquier mensaje de texto

#### 🔸 Nodos de Mensajería
- **Texto Simple**: Envía un mensaje de texto al usuario
  - *Ayuda*: "Envía un mensaje de texto simple al usuario."
- **Botones**: Envía un mensaje con botones interactivos para que el usuario elija una opción
  - *Ayuda*: "Envía un mensaje con botones interactivos para que el usuario elija una opción."
- **Confirmación**: Pide al usuario confirmar Sí o No y bifurca el flujo según la respuesta
  - *Ayuda*: "Pide al usuario confirmar Sí o No y bifurca el flujo según la respuesta."
- **Media**: Envía una imagen, video o documento adjunto
  - *Ayuda*: "Envía una imagen, video o documento adjunto."

#### 🔸 Nodos de Captura de Información
- **Pedir Dato**: Hace una pregunta y guarda la respuesta del usuario en una variable (ej. @nombre)
  - *Ayuda*: "Hace una pregunta y guarda la respuesta del usuario en una variable (ej. @nombre)."
- **Capturar Celular**: Pide al usuario su número de celular. Se valida y guarda automáticamente en el contacto
  - *Ayuda*: "Pide al usuario su número de celular. Se valida y guarda automáticamente en el contacto."

#### 🔸 Nodos de Lógica
- **Condición**: Evalúa una condición (ej. variable existe, valor es igual) y bifurca el flujo según el resultado
  - *Ayuda*: "Evalúa una condición (ej. variable existe, valor es igual) y bifurca el flujo según el resultado."
- **Espera**: Pausa el flujo temporalmente simulando que el bot está escribiendo o esperando
  - *Ayuda*: "Pausa el flujo temporalmente simulando que el bot está escribiendo o esperando."

#### 🔸 Nodos de Integración
- **Webhook**: Envía datos a un sistema externo o API de tu empresa
  - *Ayuda*: "Envía datos a un sistema externo o API de tu empresa."
- **Transferir**: Detiene el bot y transfiere la conversación a un agente humano
  - *Ayuda*: "Detiene el bot y transfiere la conversación a un agente humano."
- **Enviar Email**: Compone y envía un correo electrónico directamente desde el flujo a la dirección indicada
  - *Ayuda*: "Compone y envía un correo electrónico directamente desde el flujo a la dirección indicada."

#### 🔸 Nodos de IA
- **Chat LLM**: Genera una respuesta usando un modelo de lenguaje (LLM) con contexto de la conversación
  - *Ayuda*: "Genera una respuesta usando un modelo de lenguaje (LLM) con contexto de la conversación."
- **Base de Conocimiento**: Busca información relevante en una base de conocimiento y la usa como contexto
  - *Ayuda*: "Busca información relevante en una base de conocimiento y la usa como contexto."

### Mejores Prácticas

1. **Flujos Cortos**: Mantén los flujos de 5-7 nodos máximo para evitar confundir al usuario
2. **Opciones Claras**: Los botones y respuestas deben ser concisos y descriptivos
3. **Validación**: Usa nodos de captura para obtener información necesaria (nombre, número, etc.)
4. **Rutas de Error**: Siempre incluye una ruta de fallback si el usuario no responde o da una respuesta inesperada
5. **Pruebas**: Prueba cada flujo con diferentes escenarios antes de ponerlo en producción

### Ejemplos Comunes

#### Bienvenida al Cliente
```
1. Mensaje Simple: "¡Hola! Bienvenido a SparkBot. ¿En qué puedo ayudarte hoy?"
2. Botones: 
   - "Ver Catálogo"
   - "Hacer una Pregunta"
   - "Hablar con un Agente"
```

#### Solicitud de Presupuesto
```
1. Palabras Clave: "presupuesto", "cotización", "precio"
2. Capturar Celular: "¿Puedo tener tu número de contacto?"
3. Texto Simple: "Gracias. Te enviaremos un presupuesto detallado a breve."
4. Transferir: Si el usuario solicita hablar con un agente
```

#### Preguntas Frecuentes
```
1. Condición: ¿La pregunta está en la base de conocimiento?
   - Sí: Base de Conocimiento → Mostrar respuesta
   - No: Texto Simple: "No tengo esa información. ¿Puedo ayudarte con algo más?"
```

## Guía Rápida de Componentes

### Iconos Disponibles en el Constructor
Los siguientes íconos están disponibles al crear nodos:
- `Bot`, `Plus`, `Edit`, `Trash2`, `Copy`, `Sparkles`
- `UserCheck`, `Tag`, `X`, `Activity`, `DollarSign`
- `LifeBuoy`, `Megaphone`, `Compass`, `HelpCircle`
- `Key`, `MessageSquare`, `LayoutGrid`, `ListFilter`
- `HiMiniBolt`, `HiMiniChatBubbleBottomCenterText`, `HiMiniSquare3Stack3D`
- `GitBranch`

### Consejos de Uso
- Arrastra los nodos desde el panel lateral al área central
- Conecta los nodos arrastrando desde el punto de salida de un nodo hasta el punto de entrada del siguiente
- Haz doble clic en cualquier nodo para editar sus propiedades
- Usa el panel de propiedades a la derecha para configurar cada nodo específico