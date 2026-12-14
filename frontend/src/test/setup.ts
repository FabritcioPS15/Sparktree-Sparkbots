// Setup de Vitest para el frontend (jsdom).

// jsdom no implementa ResizeObserver; componentes de layout lo usan.
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === 'undefined') {
  (globalThis as any).ResizeObserver = ResizeObserverMock;
}
