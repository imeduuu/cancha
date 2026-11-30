import type { ReactNode } from "react";
import { scrollCopy } from "../copy";

/**
 * Contenedor con desplazamiento horizontal para tablas anchas.
 * Es enfocable y tiene nombre para que el teclado pueda desplazarlo (WCAG 2.1.1; regla
 * `scrollable-region-focusable` de axe). Usa `role="group"` y no `region` para no sumar
 * puntos de referencia ni competir con las regiones que nombran las tablas.
 */
export function ScrollArea({ className, label, children }: {
  readonly className: "standings-scroll" | "statistics-table-scroll" | "table-scroll";
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className={className} role="group" aria-label={scrollCopy.label(label)} tabIndex={0}>
      {children}
    </div>
  );
}
