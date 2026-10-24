# AGENTS.md

Convenciones del frontend (`frontend/`) para módulos nuevos.

## Listados (tablas y tarjetas de datos)

Usa SIEMPRE las constantes de `frontend/src/components/ui/listStyles.ts`.
Así el tamaño de letra es consistente y cualquier cambio se propaga a todos
los módulos que las importan (DataTable, ResponsiveList, GridCard + páginas).

```ts
import { LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY, LIST_CELL } from '.../components/ui/listStyles';
```

- `LIST_HEADER` → encabezados de tabla (th) y labels de tarjeta (12px, mayúsculas).
- `LIST_PRIMARY` → texto principal de la fila/tarjeta (nombre, título) (14px bold).
- `LIST_SECONDARY` → meta secundaria (fecha, descripción corta, id) (12px).
- `LIST_CELL` → texto base de una celda de tabla (14px).

No uses tamaños sueltos (`text-[10px]`, `text-[11px]`, etc.) para contenido de
celda en listados; usa las constantes.

## KebabMenu (tres puntos)

Para acciones de fila en listados usa `components/ui/KebabMenu.tsx`
(portal + `fixed`, no lo recorta ningún `overflow`). En `ResponsiveList`
pásalo vía `element: <KebabMenu actions={...} />`; en `DataTable` vía una
columna con `render`.

## Colores de estado

Los badges de estado son fijos (NO siguen el acento del tema). Definidos en
`frontend/src/index.css` (`--badge-success/warning/danger/info`) y mapeados en
`Badge.tsx` / `StatusBadge.tsx`:

- verde `#10B981` → Activo / Disponible / Conectado / Pagado / Entregado / Éxito
- ámbar `#F59E0B` → Ocupado / Conectando / Pendiente / Advertencia / Vencido
- rojo `#F43F5E`  → Desconectado / Cancelado / Fallido / Error / Rechazado
- azul `#0EA5E9`  → Enviado / Info
- gris `#64748B`  → Inactivo / Offline / Borrador

No enganches estas clases a `--accent-*`.

## Fuente

Tipografía única. Evita `font-mono` salvo donde ayude (IDs, costos, inputs del
form de Templates de WhatsApp ya no lo usan).
