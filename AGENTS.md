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

## Overlays: modales, diálogos, menús y toasts (H4.6)

Sistema unificado. Tokens en `frontend/src/index.css` (`:root`).

### Componentes base (usar siempre estos)

- `components/ui/Modal.tsx` — único modal estándar. Prop `size`
  (`sm|md|lg|xl|full`), header fijo con título/subtítulo/cierre, cuerpo con
  scroll propio, footer fijo opcional. `loading` bloquea Escape/backdrop/X
  durante operaciones críticas. Focus trap, restauración de foco y
  `aria-modal`/`aria-labelledby` incluidos.
- `components/ui/ConfirmDialog.tsx` — confirmaciones, construido sobre Modal.
  Variantes: `danger` (destructiva, botón rojo), `warning`, `info`,
  `success`. `isLoading` bloquea el cierre. **No uses `window.confirm`/
  `alert`/`prompt`**: migra a ConfirmDialog.
- `components/ui/Dropdown.tsx`, `KebabMenu.tsx`, `Tooltip.tsx` — menús y
  tooltips vía portal con posición fixed (no los recrees a mano).
- Toasts: `useNotifications().addNotification()` (NotificationContext +
  reapop). No dupliques toasts: el sistema deduplica por firma en 4s.

### Dimensiones y altura

- Altura máxima del diálogo:
  `max-h-[calc(100dvh-var(--app-header-height)-var(--dialog-vertical-spacing))]`
  (ya aplicada en Modal). `--app-header-height` = 3.5rem (Header h-14).
- Nunca hardcodees `z-[100000]` ni `max-h-[90dvh]` en overlays nuevos.

### Escala de z-index

- `--z-dropdown: 80` — menús, dropdowns, selects (portal).
- `--z-modal: 90` — Modal y ConfirmDialog (clase `z-[90]`).
- `--z-toast: 100` — contenedor de toasts (App.tsx, encima de todo).
- Header sticky `z-[70]`, overlays de menú `z-40`, sidebar móvil `z-50`.

### Reglas

- Todo diálogo nuevo usa `Modal` (o `ConfirmDialog` si es confirmación).
- Acciones destructivas siempre con `ConfirmDialog variant="danger"`, nunca
  con un toast ni `confirm()` nativo.
- Elementos esenciales (logout, ajustes, cuenta) no se ocultan ni se cierran
  accidentalmente: usa `loading` en Modal durante submit/borrado.
