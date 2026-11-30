import type { ReactNode } from "react";

/** Estado vacío: qué falta y una acción sugerida para seguir. */
export function EmptyState({ title, description, action, className, announce = false }: {
  title?: string;
  /** Anuncia el texto (`role="status"`) cuando aparece por un cambio de filtros. */
  announce?: boolean;
  description: ReactNode;
  action?: { label: string; onClick: () => void };
  className?: string;
}) {
  return (
    <div className={className ? `empty-state ${className}` : "empty-state"}>
      {title && <h3 className="empty-state-title">{title}</h3>}
      <p className="empty-state-description" role={announce ? "status" : undefined}>{description}</p>
      {action && (
        <button className="small-action btn-secondary" type="button" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
