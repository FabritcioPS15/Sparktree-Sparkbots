// ─────────────────────────────────────────────────────────────────────────────
// Reglas tipográficas para LISTADOS (tablas y tarjetas de datos).
//
// Todo módulo nuevo DEBE usar estas clases para que el tamaño de letra sea
// consistente en todos los listados (evita el uso de tamaños sueltos como
// text-[10px]/text-[11px] para contenido de celda):
//
//   LIST_HEADER    → encabezados de tabla (th) y labels de tarjeta
//   LIST_PRIMARY   → texto principal de la fila/tarjeta (nombre, título…)
//   LIST_SECONDARY → texto secundario/meta (fecha, descripción corta, id…)
//   LIST_CELL      → texto base de una celda de tabla
//
// Tamaños: header/label = 12px (text-xs) · principal/celda = 14px (text-sm)
//          secundario = 12px (text-xs). Los badges/etiquetas de estado usan su
//          propio tamaño sm (10px) vía el componente Badge/StatusBadge.
// ─────────────────────────────────────────────────────────────────────────────

export const LIST_HEADER = 'text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider';
export const LIST_PRIMARY = 'text-sm font-bold text-slate-900 dark:text-white';
export const LIST_SECONDARY = 'text-[13px] text-slate-600 dark:text-slate-300';
export const LIST_CELL = 'text-sm text-slate-700 dark:text-slate-300';
