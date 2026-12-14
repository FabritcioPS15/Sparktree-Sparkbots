// Bloquea el scroll de la página mientras hay un modal abierto.
// body.overflow='hidden' no alcanza porque la app scrollea dentro de
// contenedores internos (main, panels con overflow-y-auto). Aquí se
// desactiva temporalmente el overflow de TODOS los contenedores
// scrollables visibles, excepto los que están dentro del modal.

let lockCount = 0;
let savedBodyOverflow = '';
let saved: { el: HTMLElement; overflow: string }[] = [];

const SCROLLABLE_SELECTOR = 'main, aside, nav, [class*="overflow"]';

export function acquireScrollLock(excludeRoot?: HTMLElement | null) {
  lockCount += 1;
  if (lockCount > 1) return;

  savedBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  document.querySelectorAll<HTMLElement>(SCROLLABLE_SELECTOR).forEach((el) => {
    if (excludeRoot?.contains(el)) return;
    const overflowY = getComputedStyle(el).overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
      saved.push({ el, overflow: el.style.overflow });
      el.style.overflow = 'hidden';
    }
  });
}

export function releaseScrollLock() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount > 0) return;

  document.body.style.overflow = savedBodyOverflow;
  saved.forEach(({ el, overflow }) => { el.style.overflow = overflow; });
  saved = [];
}
