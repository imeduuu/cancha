import { useEffect, useId, useRef } from "react";
import type { SimulationMode } from "@cancha/core/application/use-cases/simulate-fixtures";

export type MatchSimulationScope = "nextMatchday" | "stage" | "championship" | "argentinaHalf";

interface MatchSimulationDialogProps {
  open: boolean;
  scope: MatchSimulationScope;
  mode: SimulationMode;
  simulationCount: number;
  existingResultCount: number;
  argentinaHalfLabel?: string;
  simulationSummary?: string;
  onScopeChange: (scope: MatchSimulationScope) => void;
  onModeChange: (mode: SimulationMode) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function MatchSimulationDialog({
  open,
  scope,
  mode,
  simulationCount,
  existingResultCount,
  argentinaHalfLabel,
  simulationSummary,
  onScopeChange,
  onModeChange,
  onConfirm,
  onCancel,
}: MatchSimulationDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scopeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      scopeRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      aria-labelledby={`${id}-title`}
      className="match-simulation-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      ref={dialogRef}
    >
      <form
        className="match-simulation-content"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm();
        }}
      >
        <span className="eyebrow">SIMULAR PARTIDOS</span>
        <h2 id={`${id}-title`}>Prepara la simulación</h2>
        <fieldset className="match-simulation-options">
          <legend>¿Hasta dónde?</legend>
          <label>
            <input
              checked={scope === "nextMatchday"}
              onChange={() => onScopeChange("nextMatchday")}
              ref={scope === "nextMatchday" ? scopeRef : undefined}
              type="radio"
              name={`${id}-scope`}
            />
            <span>Siguiente fecha</span>
          </label>
          <label>
            <input
              checked={scope === "stage"}
              onChange={() => onScopeChange("stage")}
              ref={scope === "stage" ? scopeRef : undefined}
              type="radio"
              name={`${id}-scope`}
            />
            <span>Esta etapa</span>
          </label>
          <label>
            <input
              checked={scope === "championship"}
              onChange={() => onScopeChange("championship")}
              ref={scope === "championship" ? scopeRef : undefined}
              type="radio"
              name={`${id}-scope`}
            />
            <span>Todo el campeonato</span>
          </label>
          {argentinaHalfLabel && (
            <label>
              <input
                checked={scope === "argentinaHalf"}
                onChange={() => onScopeChange("argentinaHalf")}
                type="radio"
                name={`${id}-scope`}
              />
              <span>{argentinaHalfLabel}</span>
            </label>
          )}
        </fieldset>
        <fieldset className="match-simulation-options">
          <legend>¿Y los partidos que ya tienen resultado?</legend>
          <label>
            <input
              checked={mode === "pendingOnly"}
              onChange={() => onModeChange("pendingOnly")}
              type="radio"
              name={`${id}-results`}
            />
            <span>Conservarlos</span>
          </label>
          <label>
            <input
              checked={mode === "overwrite"}
              onChange={() => onModeChange("overwrite")}
              type="radio"
              name={`${id}-results`}
            />
            <span>Volver a simularlos</span>
          </label>
        </fieldset>
        {mode === "overwrite" && existingResultCount > 0 && (
          <p className="match-simulation-warning" role="alert">
            Se reemplazarán los resultados de {existingResultCount}{" "}
            {existingResultCount === 1 ? "partido" : "partidos"}.
          </p>
        )}
        <p className="match-simulation-summary" aria-live="polite">
          {simulationSummary ?? (simulationCount > 0
            ? `Se simularán ${simulationCount} ${simulationCount === 1 ? "partido" : "partidos"}.`
            : "No hay partidos para simular con estas opciones.")}
        </p>
        <div className="match-simulation-actions">
          <button className="match-simulation-cancel" onClick={onCancel} type="button">
            Cancelar
          </button>
          <button className="match-simulation-confirm" type="submit">
            Confirmar simulación
          </button>
        </div>
      </form>
    </dialog>
  );
}
