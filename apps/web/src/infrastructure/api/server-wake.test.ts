import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  classifyWakeResponse,
  fetchWakingServer,
  isServerAsleep,
  serverWakeStatus,
  ServerWakeTimeoutError,
  slowAfterMs,
  wakeBudgetMs,
  type FetchLike,
} from "./server-wake";

const renderAsleep = () => new Response("<html>Service waking up</html>", {
  status: 503,
  headers: { "Content-Type": "text/html; charset=utf-8" },
});
const vercelError = (status: number, code: string) => new Response(`An error occurred: ${code}`, {
  status,
  headers: { "Content-Type": "text/plain", "x-vercel-error": code },
});
const ok = () => new Response("ok", { status: 200 });

/** fetch que nunca responde salvo que se aborte. */
const hanging: FetchLike = (_url, init) => new Promise((_resolve, reject) => {
  init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
});

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("classifyWakeResponse / isServerAsleep", () => {
  it("503 con HTML (Render despertando) no llegó a la API: seguro en ambos modos", () => {
    expect(classifyWakeResponse(renderAsleep())).toBe("not-reached");
    expect(isServerAsleep(renderAsleep(), "unsafe")).toBe(true);
  });

  it("errores de Vercel: conexión o handshake no llegaron; un timeout pudo haber llegado", () => {
    for (const code of ["ROUTER_EXTERNAL_TARGET_CONNECTION_ERROR", "ROUTER_EXTERNAL_TARGET_HANDSHAKE_ERROR"]) {
      expect(isServerAsleep(vercelError(502, code), "unsafe")).toBe(true);
    }
    for (const response of [vercelError(504, "ROUTER_EXTERNAL_TARGET_TIMEOUT"), vercelError(502, "ROUTER_EXTERNAL_TARGET_ERROR")]) {
      expect(classifyWakeResponse(response)).toBe("maybe-reached");
      expect(isServerAsleep(response, "idempotent")).toBe(true);
      expect(isServerAsleep(response, "unsafe")).toBe(false);
    }
  });

  it("503 que no es HTML y 502/504 sin x-vercel-error (proxy de fuentes) no cuentan", () => {
    const cases = [
      new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } }),
      new Response("No se pudo conectar con la fuente oficial.", { status: 502, headers: { "Content-Type": "text/plain" } }),
      new Response("<html>502</html>", { status: 502, headers: { "Content-Type": "text/html" } }),
      new Response("timeout", { status: 504 }),
    ];
    for (const response of cases) {
      expect(classifyWakeResponse(response)).toBeNull();
      expect(isServerAsleep(response, "idempotent")).toBe(false);
    }
  });
});

describe("fetchWakingServer", () => {
  it("reintenta un 503 HTML con espera creciente, también una mutation, y avisa mientras tanto", async () => {
    const send = vi.fn<FetchLike>()
      .mockResolvedValueOnce(renderAsleep())
      .mockResolvedValueOnce(renderAsleep())
      .mockResolvedValueOnce(ok());
    const seen: boolean[] = [];
    const unsubscribe = serverWakeStatus.subscribe(() => seen.push(serverWakeStatus.isWaking()));

    const pending = fetchWakingServer(send, "/graphql", { method: "POST", body: "{}" }, { mode: "unsafe" });
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(serverWakeStatus.isWaking()).toBe(true);
    await vi.advanceTimersByTimeAsync(999);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toMatchObject({ status: 200 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[2][1]).toMatchObject({ method: "POST", body: "{}" });
    expect(seen).toEqual([true, false]);
    unsubscribe();
  });

  it("sin señales de servidor dormido devuelve la respuesta tal cual, sin reintentar ni avisar", async () => {
    const send = vi.fn<FetchLike>(async () => new Response("x", { status: 502 }));
    await expect(fetchWakingServer(send, "/official-source/x", {}, { mode: "idempotent" }))
      .resolves.toMatchObject({ status: 502 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(serverWakeStatus.isWaking()).toBe(false);
  });

  it("un error de red no se reintenta", async () => {
    const send = vi.fn<FetchLike>(async () => { throw new TypeError("Failed to fetch"); });
    await expect(fetchWakingServer(send, "/graphql", {}, { mode: "idempotent" })).rejects.toThrow("Failed to fetch");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("tras 90 s devuelve la última respuesta para que quien llama informe su error de siempre", async () => {
    const send = vi.fn<FetchLike>(async () => renderAsleep());
    const pending = fetchWakingServer(send, "/graphql", {}, { mode: "unsafe" });
    await vi.advanceTimersByTimeAsync(wakeBudgetMs);
    await expect(pending).resolves.toMatchObject({ status: 503 });
    // 1 + 1 + 2 + 4 + 8 + 15 + 15 + 15 + 15 = 76 s; la siguiente espera superaría los 90 s.
    expect(send).toHaveBeenCalledTimes(9);
    expect(serverWakeStatus.isWaking()).toBe(false);
  });

  it("Vercel sin conexión con Render: reintenta la mutation", async () => {
    const send = vi.fn<FetchLike>()
      .mockResolvedValueOnce(vercelError(502, "ROUTER_EXTERNAL_TARGET_CONNECTION_ERROR"))
      .mockResolvedValueOnce(ok());
    const pending = fetchWakingServer(send, "/graphql", {}, { mode: "unsafe" });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(pending).resolves.toMatchObject({ status: 200 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("Vercel con timeout esperando la respuesta: reintenta la consulta pero no reenvía la mutation", async () => {
    const timeout = () => vercelError(504, "ROUTER_EXTERNAL_TARGET_TIMEOUT");
    const query = vi.fn<FetchLike>().mockResolvedValueOnce(timeout()).mockResolvedValueOnce(ok());
    const pendingQuery = fetchWakingServer(query, "/graphql", {}, { mode: "idempotent" });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(pendingQuery).resolves.toMatchObject({ status: 200 });
    expect(query).toHaveBeenCalledTimes(2);

    const mutation = vi.fn<FetchLike>(async () => timeout());
    await expect(fetchWakingServer(mutation, "/graphql", {}, { mode: "unsafe" })).resolves.toMatchObject({ status: 504 });
    expect(mutation).toHaveBeenCalledTimes(1);
  });

  it("una consulta lenta se aborta a los 5 s y se reintenta con un límite mayor", async () => {
    let calls = 0;
    const send = vi.fn<FetchLike>((url, init) => (++calls < 3 ? hanging(url, init) : Promise.resolve(ok())));
    const pending = fetchWakingServer(send, "/graphql", {}, { mode: "idempotent" });
    await vi.advanceTimersByTimeAsync(slowAfterMs - 1);
    expect(serverWakeStatus.isWaking()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(serverWakeStatus.isWaking()).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({ status: 200 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(serverWakeStatus.isWaking()).toBe(false);
  });

  it("una consulta que nunca responde falla a los 90 s con ServerWakeTimeoutError", async () => {
    const send = vi.fn<FetchLike>(hanging);
    const pending = fetchWakingServer(send, "/graphql", {}, { mode: "idempotent" });
    const settled = expect(pending).rejects.toBeInstanceOf(ServerWakeTimeoutError);
    await vi.advanceTimersByTimeAsync(wakeBudgetMs + slowAfterMs);
    await settled;
    expect(serverWakeStatus.isWaking()).toBe(false);
  });

  it("una mutation lenta no se aborta ni se reenvía: sólo avisa mientras espera", async () => {
    let resolve: (response: Response) => void = () => undefined;
    const send = vi.fn<FetchLike>(() => new Promise((done) => { resolve = done; }));
    const pending = fetchWakingServer(send, "/graphql", {}, { mode: "unsafe" });
    await vi.advanceTimersByTimeAsync(slowAfterMs);
    expect(serverWakeStatus.isWaking()).toBe(true);
    await vi.advanceTimersByTimeAsync(wakeBudgetMs);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1].signal?.aborted).toBe(false);
    resolve(ok());
    await expect(pending).resolves.toMatchObject({ status: 200 });
    expect(serverWakeStatus.isWaking()).toBe(false);
  });

  it("respeta la cancelación de quien llama, también durante la espera", async () => {
    const controller = new AbortController();
    const send = vi.fn<FetchLike>(async () => renderAsleep());
    const pending = fetchWakingServer(send, "/graphql", { signal: controller.signal }, { mode: "idempotent" });
    const settled = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(500);
    controller.abort();
    await settled;
    expect(send).toHaveBeenCalledTimes(1);
    expect(serverWakeStatus.isWaking()).toBe(false);
  });
});
