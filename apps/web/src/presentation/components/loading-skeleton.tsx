/**
 * Estado de carga con esqueleto para tablas y listas. El texto queda visible
 * (y en `role="status"`) para que los lectores de pantalla lo anuncien; las
 * barras son decorativas.
 */
export function LoadingSkeleton({ label, variant = "list", rows = 4 }: {
  label: string;
  variant?: "table" | "list";
  rows?: number;
}) {
  return (
    <div className={`loading-skeleton loading-skeleton-${variant}`} aria-busy="true">
      <p className="loading-skeleton-label" role="status">{label}</p>
      <div className="loading-skeleton-rows" aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => (
          <span className="skeleton-row" key={index}>
            {variant === "table"
              ? <><span className="skeleton-bar skeleton-bar-short" /><span className="skeleton-bar" /><span className="skeleton-bar skeleton-bar-short" /></>
              : <span className="skeleton-bar" />}
          </span>
        ))}
      </div>
    </div>
  );
}
