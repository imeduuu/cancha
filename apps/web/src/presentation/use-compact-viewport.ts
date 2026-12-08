import { useSyncExternalStore } from "react";

/**
 * Ancho de pantalla en el que la vista del torneo se compacta (mismo quiebre que las pestañas
 * en grilla de 3 × 2 en `styles.css`). Si cambias uno, cambia el otro.
 */
export const compactViewportQuery = "(max-width: 560px)";

function mediaQuery(): MediaQueryList | null {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(compactViewportQuery)
    : null;
}

function subscribe(onChange: () => void) {
  const query = mediaQuery();
  if (!query) return () => {};
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * `true` en pantallas angostas (móvil). Sin `matchMedia` (jsdom) devuelve `false`: las pruebas de
 * componentes ven siempre la versión de escritorio.
 */
export function useCompactViewport(): boolean {
  return useSyncExternalStore(subscribe, () => mediaQuery()?.matches ?? false, () => false);
}
