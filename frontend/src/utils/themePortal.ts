/**
 * Devuelve el contenedor DOM adecuado para un portal, de modo que el panel
 * herede el tema (clase .dark) del scope donde se originó (sidebar o contenido).
 * Los paneles usan position:fixed, por lo que montar dentro del scope no
 * afecta su posicionamiento.
 */
export const getPortalContainer = (anchor?: HTMLElement | null): HTMLElement => {
  const scope = anchor?.closest?.('[role="dialog"][aria-modal="true"], [data-theme-scope]');
  if (scope instanceof HTMLElement) return scope;
  return document.querySelector<HTMLElement>('[data-theme-scope="content"]') || document.body;
};
