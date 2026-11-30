import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { feedbackCopy } from "../copy";

/**
 * Avisos breves (toasts) para confirmar o informar el resultado de una acción:
 * simular, guardar, importar o eliminar.
 *
 * - La región está siempre montada con `aria-live="polite"`, así los lectores
 *   de pantalla anuncian cada aviso nuevo.
 * - Éxito: `role="status"`, se cierra solo (se pausa con el puntero o el foco).
 *   Un éxito nuevo reemplaza al anterior para no acumular ruido.
 * - Error: `role="alert"`, queda visible hasta que se cierra.
 */
export type ToastTone = "success" | "error";
export type Notify = (message: string, tone?: ToastTone) => void;

interface ToastEntry {
  readonly id: number;
  readonly message: string;
  readonly tone: ToastTone;
}

export const toastDurationMs = 6000;
const maximumToasts = 3;

const ToastContext = createContext<Notify | null>(null);

/** Devuelve `null` fuera de un `ToastProvider` (p. ej. un panel renderizado solo en una prueba). */
export function useToast(): Notify | null {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly ToastEntry[]>([]);
  const nextId = useRef(1);

  const notify = useCallback<Notify>((message, tone = "success") => {
    const text = message.trim();
    if (!text) return;
    const id = nextId.current++;
    setToasts((current) => [
      ...current.filter((toast) => toast.message !== text && (tone === "error" || toast.tone === "error")),
      { id, message: text, tone },
    ].slice(-maximumToasts));
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toast-region" aria-live="polite">
        {toasts.map((toast) => <Toast key={toast.id} toast={toast} onDismiss={dismiss} />)}
      </div>
    </ToastContext.Provider>
  );
}

function Toast({ toast, onDismiss }: { toast: ToastEntry; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const { id, tone, message } = toast;

  useEffect(() => {
    if (tone !== "success" || paused) return;
    const timer = setTimeout(() => onDismiss(id), toastDurationMs);
    return () => clearTimeout(timer);
  }, [id, onDismiss, paused, tone]);

  return (
    <div
      className={`toast toast-${tone}`}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false); }}
      onFocus={() => setPaused(true)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <span className="toast-icon" aria-hidden="true">{tone === "error" ? "!" : "✓"}</span>
      <p className="toast-message" role={tone === "error" ? "alert" : "status"}>{message}</p>
      <button className="toast-close" type="button" aria-label={feedbackCopy.closeNotice} onClick={() => onDismiss(id)}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
