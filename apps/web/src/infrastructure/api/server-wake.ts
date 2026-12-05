/**
 * Espera a que la API despierte (Render gratis duerme sin uso y tarda ~1 min
 * en arrancar). Lo usan el cliente GraphQL y los importadores que consultan las
 * fuentes oficiales a través de la API (`/official-source`, etc.).
 *
 * Respuestas que indican que el servidor está despertando:
 * - **503 con HTML**: la página de Render mientras arranca. La petición no llegó
 *   a la API (la API nunca responde así), así que reenviarla es seguro siempre.
 * - **502/504 con `x-vercel-error`**: el rewrite de Vercel no obtuvo respuesta de
 *   Render. Si el código habla de conexión o handshake (`…CONNECTION…`,
 *   `…HANDSHAKE…`), la petición no llegó: seguro siempre. Cualquier otro (p. ej.
 *   un timeout esperando la respuesta) pudo haber llegado: sólo se reenvían las
 *   peticiones idempotentes.
 * - Los 502/504 sin `x-vercel-error` (los del proxy de fuentes oficiales) no
 *   cuentan: son errores de la fuente y se informan como siempre.
 *
 * Lentitud (más de `slowAfterMs` sin respuesta):
 * - `idempotent` (consultas GraphQL y GET de fuentes): se aborta y se reintenta,
 *   con un límite por intento que crece, dentro del presupuesto total.
 * - `unsafe` (mutations): nunca se aborta ni se reenvía (pudo haber llegado);
 *   sólo se muestra el aviso mientras se espera la misma respuesta.
 *
 * Al agotar `wakeBudgetMs` se devuelve la última respuesta (los mensajes de error
 * de quien llama no cambian) o, si el último intento idempotente no respondió,
 * se lanza `ServerWakeTimeoutError`. Los errores de red no se reintentan.
 */

export type WakeMode = "idempotent" | "unsafe";

/** Tiempo total máximo esperando que el servidor despierte. */
export const wakeBudgetMs = 90_000;
/** Sin respuesta tras este tiempo se muestra el aviso (y se reintenta si es idempotente). */
export const slowAfterMs = 5_000;
/** Esperas crecientes entre reintentos por respuestas de servidor dormido. */
export const wakeRetryDelaysMs: readonly number[] = [1_000, 2_000, 4_000, 8_000, 15_000];

/** El servidor no respondió a tiempo una petición idempotente tras reintentar. */
export class ServerWakeTimeoutError extends Error {
  constructor() {
    super("El servidor no respondió a tiempo.");
    this.name = "ServerWakeTimeoutError";
  }
}

/**
 * `not-reached`: la petición no llegó a la API (seguro reenviar).
 * `maybe-reached`: el intermediario no obtuvo respuesta; pudo haber llegado.
 */
export type WakeResponseKind = "not-reached" | "maybe-reached" | null;

export function classifyWakeResponse(response: Response): WakeResponseKind {
  if (response.status === 503 && /text\/html/i.test(response.headers.get("content-type") ?? "")) {
    return "not-reached";
  }
  const vercelError = response.headers.get("x-vercel-error");
  if ((response.status === 502 || response.status === 504) && vercelError) {
    return /CONNECTION|HANDSHAKE/i.test(vercelError) ? "not-reached" : "maybe-reached";
  }
  return null;
}

/** ¿La respuesta dice que el servidor está despertando y es seguro reenviar en este modo? */
export function isServerAsleep(response: Response, mode: WakeMode): boolean {
  const kind = classifyWakeResponse(response);
  return kind === "not-reached" || (kind === "maybe-reached" && mode === "idempotent");
}

type Listener = () => void;
let waiting = 0;
const listeners = new Set<Listener>();

function changeWaiting(delta: number): void {
  const before = waiting > 0;
  waiting += delta;
  if (before !== waiting > 0) for (const listener of listeners) listener();
}

/** Estado global del aviso «Despertando el servidor…» (lo lee la presentación). */
export const serverWakeStatus = {
  isWaking: (): boolean => waiting > 0,
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};

function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("The operation was aborted.", "AbortError");
}

function sleep(ms: number, signal: AbortSignal | null | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface WakeOptions {
  readonly mode: WakeMode;
}

export async function fetchWakingServer(
  send: FetchLike,
  url: string,
  init: RequestInit,
  { mode }: WakeOptions,
): Promise<Response> {
  const callerSignal = init.signal ?? null;
  const start = Date.now();
  let waking = false;
  const markWaking = () => {
    if (waking) return;
    waking = true;
    changeWaiting(1);
  };
  try {
    for (let attempt = 0; ; attempt += 1) {
      const elapsed = Date.now() - start;
      const remaining = Math.max(0, wakeBudgetMs - elapsed);
      const controller = new AbortController();
      const forwardAbort = () => controller.abort(callerSignal?.reason);
      if (callerSignal?.aborted) throw abortError(callerSignal);
      callerSignal?.addEventListener("abort", forwardAbort, { once: true });
      let timedOut = false;
      const slowTimer = setTimeout(markWaking, slowAfterMs);
      const attemptTimer = mode === "idempotent"
        ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, Math.max(slowAfterMs, Math.min(slowAfterMs * 2 ** attempt, remaining)))
        : undefined;
      let response: Response;
      try {
        response = await send(url, { ...init, signal: controller.signal });
      } catch (error) {
        if (callerSignal?.aborted) throw error;
        if (!timedOut) throw error;
        markWaking();
        if (Date.now() - start >= wakeBudgetMs) throw new ServerWakeTimeoutError();
        continue;
      } finally {
        clearTimeout(slowTimer);
        if (attemptTimer !== undefined) clearTimeout(attemptTimer);
        callerSignal?.removeEventListener("abort", forwardAbort);
      }
      if (!isServerAsleep(response, mode)) return response;
      markWaking();
      const delay = wakeRetryDelaysMs[Math.min(attempt, wakeRetryDelaysMs.length - 1)];
      if (Date.now() - start + delay >= wakeBudgetMs) return response;
      await sleep(delay, callerSignal);
    }
  } finally {
    if (waking) changeWaiting(-1);
  }
}

/** GET (o petición idempotente) a una ruta servida por la API, con `fetch` global. */
export function fetchFromApi(url: string, init: RequestInit = {}): Promise<Response> {
  return fetchWakingServer((input, options) => fetch(input, options), url, init, { mode: "idempotent" });
}
