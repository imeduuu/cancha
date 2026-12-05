import { createServer, request as httpRequest, type IncomingHttpHeaders, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createOfficialSourceProxy,
  defaultOfficialSourceLimits,
  officialSourceMessages,
  officialSourcePrefixes,
  officialSourceTargets,
  type OfficialSourceProxyOptions,
  type OfficialSourceResponse,
  type OfficialSourceTargets,
} from "./index";

/** Origen falso: registra cada consulta que recibe. */
interface OriginHit { readonly url: string; readonly headers: IncomingHttpHeaders }

let origin: Server;
let originUrl: string;
let targets: OfficialSourceTargets;
const hits: OriginHit[] = [];
const hanging: ServerResponse[] = [];
let counter = 0;

function route(url: string, res: ServerResponse): void {
  const path = url.split("?")[0];
  switch (path) {
    case "/ok":
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "set-cookie": "origen=1" });
      res.end(`<p>${url}</p>`);
      return;
    case "/count":
      counter += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ counter }));
      return;
    case "/slow-count":
      counter += 1;
      setTimeout(() => { res.writeHead(200, { "content-type": "text/plain" }); res.end(`n=${counter}`); }, 50);
      return;
    case "/six":
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(url.padEnd(6, "x").slice(0, 6));
      return;
    case "/redirect-same":
      res.writeHead(302, { location: "/ok?from=redirect" });
      res.end();
      return;
    case "/redirect-foreign":
      res.writeHead(302, { location: "https://evil.example/robar" });
      res.end();
      return;
    case "/redirect-escape":
      res.writeHead(301, { location: "//evil.example/robar" });
      res.end();
      return;
    case "/redirect-loop":
      res.writeHead(307, { location: "/redirect-loop" });
      res.end();
      return;
    case "/big-declared":
      res.writeHead(200, { "content-type": "text/plain", "content-length": "1000" });
      res.end("x".repeat(1000));
      return;
    case "/big-stream":
      res.writeHead(200, { "content-type": "text/plain" });
      for (let index = 0; index < 10; index += 1) res.write("x".repeat(100));
      res.end();
      return;
    case "/slow":
      hanging.push(res);
      return;
    case "/fail":
      res.writeHead(500, { "content-type": "text/plain" });
      res.end("error del origen");
      return;
    default:
      res.writeHead(404);
      res.end();
  }
}

beforeAll(async () => {
  origin = createServer((req, res) => {
    hits.push({ url: req.url ?? "", headers: req.headers });
    route(req.url ?? "/", res);
  });
  await new Promise<void>(resolve => origin.listen(0, "127.0.0.1", resolve));
  originUrl = `http://127.0.0.1:${(origin.address() as AddressInfo).port}`;
  targets = Object.fromEntries(officialSourcePrefixes.map(prefix => [prefix, originUrl])) as unknown as OfficialSourceTargets;
});

afterAll(async () => {
  for (const res of hanging) res.destroy();
  origin.closeAllConnections();
  await new Promise<void>(resolve => origin.close(() => resolve()));
});

beforeEach(() => { hits.length = 0; counter = 0; });

/** Sin reintentos salvo que la prueba los pida: cada consulta llega una vez al origen. */
function proxyWith(options: OfficialSourceProxyOptions = {}) {
  return createOfficialSourceProxy({ targets, rateLimit: 0, retryDelaysMs: [], ...options });
}

function body(response: OfficialSourceResponse): string {
  return new TextDecoder().decode(response.body);
}

const get = (url: string, extra: { headers?: IncomingHttpHeaders; clientKey?: string } = {}) => ({ method: "GET", url, ...extra });

describe("destinos fijos", () => {
  it("son los mismos hosts que usaba el proxy de Vite", () => {
    expect(officialSourceTargets).toEqual({
      "/official-source": "https://www.campeonatochileno.cl",
      "/third-division-source": "https://anfaterceradivision.cl",
      "/argentina-cup-source": "https://www.copaargentina.org",
      "/brazil-cup-source": "https://www.cbf.com.br",
    });
  });

  it.each(officialSourcePrefixes)("reenvía %s a su destino conservando ruta y query", async prefix => {
    const response = await proxyWith().respond(get(`${prefix}/ok?j=3&zona=sur`));
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(body(response)).toBe("<p>/ok?j=3&zona=sur</p>");
    expect(hits.map(hit => hit.url)).toEqual(["/ok?j=3&zona=sur"]);
  });

  it("sólo devuelve Content-Type del origen (ninguna cookie del sitio llega al cliente)", async () => {
    const response = await proxyWith().respond(get("/official-source/ok"));
    expect(response.headers).toEqual({
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-cancha-source-cache": "miss",
    });
  });

  it("reconoce sólo los cuatro prefijos", () => {
    const proxy = proxyWith();
    expect(proxy.matches("/official-source/ligas/")).toBe(true);
    expect(proxy.matches("/brazil-cup-source/x?y=1")).toBe(true);
    expect(proxy.matches("/official-sourcex/ligas/")).toBe(false);
    expect(proxy.matches("/graphql")).toBe(false);
  });

  it("un prefijo desconocido responde 404 sin consultar ningún origen", async () => {
    const response = await proxyWith().respond(get("/official-sourcex/ok"));
    expect(response.status).toBe(404);
    expect(body(response)).toBe(officialSourceMessages.unknownSource);
    expect(hits).toEqual([]);
  });
});

describe("rutas que intentan escapar del sitio", () => {
  it.each([
    "/official-source/../ok",
    "/official-source/a/../../ok",
    "/official-source/./ok",
    "/official-source/%2e%2e/ok",
    "/official-source/%2E%2E/ok",
    "/official-source/.%2e/ok",
    "/official-source/a%2fb",
    "/official-source/a%5cb",
    "/official-source/a%252e%252e/ok",
    "/official-source/a\\..\\ok",
    "/official-source//evil.example/ok",
    "/official-source/a@b",
    "/official-source/@evil.example/ok",
    "/official-source/a%00b",
    "/official-source/a\nb",
    "/official-source/ok#fragmento",
    "/official-source/%E0%A4%A",
    `/official-source/${"a".repeat(2100)}`,
  ])("rechaza %s con 400 sin tocar el origen", async url => {
    const response = await proxyWith().respond(get(url));
    expect(response.status).toBe(400);
    expect(body(response)).toBe(officialSourceMessages.invalidPath);
    expect(hits).toEqual([]);
  });
});

describe("método y cabeceras", () => {
  it.each(["POST", "PUT", "DELETE", "HEAD", "OPTIONS"])("%s responde 405", async method => {
    const response = await proxyWith().respond({ method, url: "/official-source/ok" });
    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe("GET");
    expect(hits).toEqual([]);
  });

  it("no reenvía cookies, Authorization ni otras cabeceras del cliente", async () => {
    await proxyWith().respond(get("/brazil-cup-source/ok", { headers: {
      cookie: "cancha_refresh=secreto",
      authorization: "Bearer token",
      origin: "https://cancha.example",
      referer: "https://cancha.example/",
      "x-forwarded-for": "203.0.113.9",
      "x-custom": "valor",
      host: "evil.example",
    } }));
    const received = hits[0].headers;
    expect(received.cookie).toBeUndefined();
    expect(received.authorization).toBeUndefined();
    expect(received.origin).toBeUndefined();
    expect(received.referer).toBeUndefined();
    expect(received["x-forwarded-for"]).toBeUndefined();
    expect(received["x-custom"]).toBeUndefined();
    expect(received.host).toBe(new URL(originUrl).host);
    expect(received["user-agent"]).toBe("Cancha (importador de fuentes oficiales)");
  });

  it("reenvía RSC: 1 sólo hacia la CBF y la distingue en la caché", async () => {
    const proxy = proxyWith();
    await proxy.respond(get("/brazil-cup-source/ok", { headers: { rsc: "1" } }));
    await proxy.respond(get("/official-source/ok", { headers: { rsc: "1" } }));
    await proxy.respond(get("/brazil-cup-source/ok?otro", { headers: { rsc: "otro" } }));
    expect(hits.map(hit => hit.headers.rsc)).toEqual(["1", undefined, undefined]);
  });

  it("handle responde por un servidor HTTP real", async () => {
    const proxy = proxyWith();
    const server = createServer((req, res) => { void proxy.handle(req, res, { clientKey: req.socket.remoteAddress }); });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    try {
      const { status, headers, text } = await new Promise<{ status: number; headers: IncomingHttpHeaders; text: string }>((resolve, reject) => {
        const call = httpRequest({ host: "127.0.0.1", port, path: "/third-division-source/ok?j=1", headers: { cookie: "a=b" } }, res => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", chunk => { text += chunk; });
          res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
        });
        call.on("error", reject);
        call.end();
      });
      expect(status).toBe(200);
      expect(text).toBe("<p>/ok?j=1</p>");
      expect(headers["set-cookie"]).toBeUndefined();
      expect(headers["x-cancha-source-cache"]).toBe("miss");
      expect(hits[0].headers.cookie).toBeUndefined();
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});

describe("redirecciones", () => {
  it("sigue una redirección dentro del mismo sitio", async () => {
    const response = await proxyWith().respond(get("/official-source/redirect-same"));
    expect(response.status).toBe(200);
    expect(body(response)).toBe("<p>/ok?from=redirect</p>");
  });

  it.each(["/official-source/redirect-foreign", "/official-source/redirect-escape"])("%s hacia otro host responde 502", async url => {
    const response = await proxyWith().respond(get(url));
    expect(response.status).toBe(502);
    expect(body(response)).toBe(officialSourceMessages.foreignRedirect);
    expect(hits).toHaveLength(1);
  });

  it("corta tras tres redirecciones", async () => {
    const response = await proxyWith().respond(get("/official-source/redirect-loop"));
    expect(response.status).toBe(502);
    expect(body(response)).toBe(officialSourceMessages.tooManyRedirects);
    expect(hits).toHaveLength(4);
  });
});

describe("límites", () => {
  it("rechaza una respuesta cuyo Content-Length supera el máximo", async () => {
    const response = await proxyWith({ maxResponseBytes: 500 }).respond(get("/official-source/big-declared"));
    expect(response.status).toBe(502);
    expect(body(response)).toBe(officialSourceMessages.tooLarge);
  });

  it("corta una respuesta sin Content-Length al superar el máximo", async () => {
    const response = await proxyWith({ maxResponseBytes: 500 }).respond(get("/official-source/big-stream"));
    expect(response.status).toBe(502);
    expect(body(response)).toBe(officialSourceMessages.tooLarge);
  });

  it("admite una respuesta justo en el máximo", async () => {
    const response = await proxyWith({ maxResponseBytes: 1000 }).respond(get("/official-source/big-stream"));
    expect(response.status).toBe(200);
    expect(response.body.byteLength).toBe(1000);
  });

  it("responde 504 si el origen no contesta a tiempo", async () => {
    const response = await proxyWith({ timeoutMs: 150 }).respond(get("/official-source/slow"));
    expect(response.status).toBe(504);
    expect(body(response)).toBe(officialSourceMessages.timeout);
  });

  it("un origen inaccesible responde 502", async () => {
    const closed = createServer();
    await new Promise<void>(resolve => closed.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(closed.address() as AddressInfo).port}`;
    await new Promise<void>(resolve => closed.close(() => resolve()));
    const proxy = createOfficialSourceProxy({ targets: { ...targets, "/official-source": url }, rateLimit: 0, retryDelaysMs: [] });
    const response = await proxy.respond(get("/official-source/ok"));
    expect(response.status).toBe(502);
    expect(body(response)).toBe(officialSourceMessages.unreachable);
  });

  it("un error del origen responde 502 en español", async () => {
    const response = await proxyWith().respond(get("/official-source/fail"));
    expect(response.status).toBe(502);
    expect(response.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(body(response)).toBe("La fuente oficial respondió con HTTP 500.");
  });
});

describe("reintentos del origen", () => {
  /** Origen programado: cada intento toma la siguiente respuesta (o lanza, como un error de red). */
  function scripted(steps: readonly (number | "network")[]) {
    const calls: number[] = [];
    const started = Date.now();
    const fetch: typeof globalThis.fetch = async () => {
      calls.push(Date.now() - started);
      const step = steps[Math.min(calls.length - 1, steps.length - 1)];
      if (step === "network") throw new TypeError("fetch failed");
      return step === 200
        ? new Response("recuperado", { status: 200, headers: { "content-type": "text/plain" } })
        : new Response("temporal", { status: step });
    };
    return { fetch, calls };
  }

  it("usa por defecto esperas de 250 ms, 1 s y 3 s", () => {
    expect(defaultOfficialSourceLimits.retryDelaysMs).toEqual([250, 1_000, 3_000]);
  });

  it.each([403, 429, 500, 503, "network"] as const)("reintenta ante %s y se recupera", async step => {
    const origin = scripted([step, step, 200]);
    const response = await proxyWith({ fetch: origin.fetch, retryDelaysMs: [1, 1, 1] }).respond(get("/official-source/transient"));
    expect(response.status).toBe(200);
    expect(body(response)).toBe("recuperado");
    expect(origin.calls).toHaveLength(3);
  });

  it("espera de forma creciente entre intentos", async () => {
    const origin = scripted([403, 403, 403, 200]);
    const response = await proxyWith({ fetch: origin.fetch, retryDelaysMs: [20, 60, 120] }).respond(get("/official-source/backoff"));
    expect(response.status).toBe(200);
    const gaps = origin.calls.slice(1).map((at, index) => at - origin.calls[index]);
    expect(gaps).toHaveLength(3);
    // Holgura de 5 ms por la resolución de los temporizadores.
    expect(gaps[0]).toBeGreaterThanOrEqual(15);
    expect(gaps[1]).toBeGreaterThanOrEqual(55);
    expect(gaps[2]).toBeGreaterThanOrEqual(115);
  });

  it("deja de reintentar al agotar las esperas y responde el último error", async () => {
    const origin = scripted([403]);
    const response = await proxyWith({ fetch: origin.fetch, retryDelaysMs: [1, 1, 1] }).respond(get("/official-source/still-blocked"));
    expect(response.status).toBe(502);
    expect(body(response)).toBe("La fuente oficial respondió con HTTP 403.");
    expect(origin.calls).toHaveLength(4);
  });

  it("un error de red persistente responde 502 tras los reintentos", async () => {
    const origin = scripted(["network"]);
    const response = await proxyWith({ fetch: origin.fetch, retryDelaysMs: [1, 1] }).respond(get("/official-source/down"));
    expect(response.status).toBe(502);
    expect(body(response)).toBe(officialSourceMessages.unreachable);
    expect(origin.calls).toHaveLength(3);
  });

  it.each([404, 400, 401])("no reintenta un HTTP %i", async status => {
    const origin = scripted([status]);
    const response = await proxyWith({ fetch: origin.fetch, retryDelaysMs: [1, 1, 1] }).respond(get("/official-source/missing"));
    expect(response.status).toBe(502);
    expect(origin.calls).toHaveLength(1);
  });

  it("no reintenta una redirección a otro host", async () => {
    const response = await proxyWith({ retryDelaysMs: [1, 1, 1] }).respond(get("/official-source/redirect-foreign"));
    expect(response.status).toBe(502);
    expect(hits).toHaveLength(1);
  });

  it("no hace un reintento cuya espera excede el plazo total", async () => {
    const origin = scripted([403, 403, 200]);
    const started = Date.now();
    const response = await proxyWith({ fetch: origin.fetch, timeoutMs: 1_000, retryDelaysMs: [10, 5_000] }).respond(get("/official-source/deadline"));
    expect(response.status).toBe(502);
    expect(body(response)).toBe("La fuente oficial respondió con HTTP 403.");
    expect(origin.calls).toHaveLength(2);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("el timeout corta los reintentos con 504", async () => {
    const response = await proxyWith({ timeoutMs: 150, retryDelaysMs: [1, 1, 1] }).respond(get("/official-source/slow"));
    expect(response.status).toBe(504);
    expect(hits).toHaveLength(1);
  });
});

describe("stale-if-error", () => {
  /** Origen controlable: responde 200 con un contador o el status de `failWith`. */
  function controllable() {
    let served = 0;
    const state = { failWith: undefined as number | "network" | undefined, calls: 0 };
    const fetch: typeof globalThis.fetch = async () => {
      state.calls += 1;
      if (state.failWith === "network") throw new TypeError("fetch failed");
      if (state.failWith !== undefined) return new Response("bloqueado", { status: state.failWith });
      served += 1;
      return new Response(`v${served}`, { status: 200, headers: { "content-type": "text/plain" } });
    };
    return { fetch, state };
  }

  const hour = 60 * 60_000;

  it("usa por defecto una ventana de 24 h", () => {
    expect(defaultOfficialSourceLimits.staleIfErrorMs).toBe(24 * hour);
  });

  it.each([403, 503, "network"] as const)("si el origen falla (%s), sirve la copia vencida marcada como stale", async failure => {
    let clock = 0;
    const origin = controllable();
    const proxy = proxyWith({ fetch: origin.fetch, cacheTtlMs: 60_000, staleIfErrorMs: 24 * hour, retryDelaysMs: [1, 1, 1], now: () => clock });
    expect(body(await proxy.respond(get("/official-source/stale")))).toBe("v1");

    clock = 60_000 + 23 * hour;
    origin.state.failWith = failure;
    origin.state.calls = 0;
    const stale = await proxy.respond(get("/official-source/stale"));
    expect(stale.status).toBe(200);
    expect(body(stale)).toBe("v1");
    expect(stale.headers["x-cancha-stale"]).toBe("1");
    expect(stale.headers["x-cancha-source-cache"]).toBe("stale");
    expect(stale.headers["content-type"]).toBe("text/plain");
    // Antes de recurrir a la copia agotó los reintentos.
    expect(origin.state.calls).toBe(4);
  });

  it("no sirve una copia vencida hace más que la ventana", async () => {
    let clock = 0;
    const origin = controllable();
    const proxy = proxyWith({ fetch: origin.fetch, cacheTtlMs: 60_000, staleIfErrorMs: hour, now: () => clock });
    await proxy.respond(get("/official-source/old"));
    clock = 60_000 + hour;
    origin.state.failWith = 403;
    const response = await proxy.respond(get("/official-source/old"));
    expect(response.status).toBe(502);
    expect(response.headers["x-cancha-stale"]).toBeUndefined();
  });

  it("con la ventana en 0 no sirve copias vencidas", async () => {
    let clock = 0;
    const origin = controllable();
    const proxy = proxyWith({ fetch: origin.fetch, cacheTtlMs: 60_000, staleIfErrorMs: 0, now: () => clock });
    await proxy.respond(get("/official-source/off"));
    clock = 60_001;
    origin.state.failWith = 500;
    expect((await proxy.respond(get("/official-source/off"))).status).toBe(502);
  });

  it("una copia vencida no se usa si el origen responde: se renueva", async () => {
    let clock = 0;
    const origin = controllable();
    const proxy = proxyWith({ fetch: origin.fetch, cacheTtlMs: 60_000, now: () => clock });
    await proxy.respond(get("/official-source/renew"));
    clock = 60_000;
    const renewed = await proxy.respond(get("/official-source/renew"));
    expect(body(renewed)).toBe("v2");
    expect(renewed.headers["x-cancha-source-cache"]).toBe("miss");
    expect(renewed.headers["x-cancha-stale"]).toBeUndefined();
  });

  it("servir una copia vencida no la renueva ni guarda el error", async () => {
    let clock = 0;
    const origin = controllable();
    const proxy = proxyWith({ fetch: origin.fetch, cacheTtlMs: 60_000, now: () => clock });
    await proxy.respond(get("/official-source/keep"));
    clock = 120_000;
    origin.state.failWith = 403;
    expect((await proxy.respond(get("/official-source/keep"))).headers["x-cancha-stale"]).toBe("1");
    origin.state.calls = 0;
    // La siguiente consulta vuelve a ir al origen (la copia sigue vencida).
    expect((await proxy.respond(get("/official-source/keep"))).headers["x-cancha-stale"]).toBe("1");
    expect(origin.state.calls).toBe(1);
    origin.state.failWith = undefined;
    const fresh = await proxy.respond(get("/official-source/keep"));
    expect(body(fresh)).toBe("v2");
    expect(fresh.headers["x-cancha-source-cache"]).toBe("miss");
  });

  it("sin copia previa el error llega al cliente", async () => {
    const origin = controllable();
    origin.state.failWith = 403;
    const response = await proxyWith({ fetch: origin.fetch }).respond(get("/official-source/none"));
    expect(response.status).toBe(502);
    expect(response.headers["x-cancha-stale"]).toBeUndefined();
  });

  it("no aplica a errores de la petición (ruta inválida)", async () => {
    const proxy = proxyWith();
    await proxy.respond(get("/official-source/ok"));
    expect((await proxy.respond(get("/official-source/../ok"))).status).toBe(400);
  });
});

describe("caché", () => {
  it("guarda una respuesta correcta y la sirve sin consultar el origen", async () => {
    const proxy = proxyWith();
    const first = await proxy.respond(get("/official-source/count"));
    const second = await proxy.respond(get("/official-source/count"));
    expect(first.headers["x-cancha-source-cache"]).toBe("miss");
    expect(second.headers["x-cancha-source-cache"]).toBe("hit");
    expect(body(second)).toBe(body(first));
    expect(hits).toHaveLength(1);
  });

  it("distingue la query", async () => {
    const proxy = proxyWith();
    await proxy.respond(get("/third-division-source/count?j=1"));
    await proxy.respond(get("/third-division-source/count?j=2"));
    expect(hits).toHaveLength(2);
  });

  it("no guarda errores del origen (ni tras agotar los reintentos)", async () => {
    const proxy = proxyWith({ retryDelaysMs: [1] });
    await proxy.respond(get("/official-source/fail"));
    await proxy.respond(get("/official-source/fail"));
    expect(hits).toHaveLength(4);
  });

  it("vence según el TTL", async () => {
    let clock = 1_000;
    const proxy = proxyWith({ cacheTtlMs: 10_000, now: () => clock });
    await proxy.respond(get("/official-source/count"));
    clock += 9_999;
    expect((await proxy.respond(get("/official-source/count"))).headers["x-cancha-source-cache"]).toBe("hit");
    clock += 1;
    expect((await proxy.respond(get("/official-source/count"))).headers["x-cancha-source-cache"]).toBe("miss");
    expect(hits).toHaveLength(2);
  });

  it("con TTL 0 no guarda nada", async () => {
    const proxy = proxyWith({ cacheTtlMs: 0 });
    await proxy.respond(get("/official-source/count"));
    await proxy.respond(get("/official-source/count"));
    expect(hits).toHaveLength(2);
  });

  it("expulsa la entrada menos usada al llegar al límite de entradas", async () => {
    const proxy = proxyWith({ cacheMaxEntries: 2 });
    await proxy.respond(get("/official-source/count?a"));
    await proxy.respond(get("/official-source/count?b"));
    await proxy.respond(get("/official-source/count?a"));
    await proxy.respond(get("/official-source/count?c"));
    expect(hits).toHaveLength(3);
    expect((await proxy.respond(get("/official-source/count?a"))).headers["x-cancha-source-cache"]).toBe("hit");
    expect((await proxy.respond(get("/official-source/count?b"))).headers["x-cancha-source-cache"]).toBe("miss");
  });

  it("expulsa por bytes y no guarda una respuesta mayor que el límite", async () => {
    const proxy = proxyWith({ cacheMaxBytes: 10 });
    await proxy.respond(get("/official-source/six?a"));
    await proxy.respond(get("/official-source/six?b"));
    expect((await proxy.respond(get("/official-source/six?a"))).headers["x-cancha-source-cache"]).toBe("miss");
    const big = proxyWith({ cacheMaxBytes: 5 });
    await big.respond(get("/official-source/six?a"));
    expect((await big.respond(get("/official-source/six?a"))).headers["x-cancha-source-cache"]).toBe("miss");
  });

  it("comparte una sola descarga entre consultas simultáneas", async () => {
    const proxy = proxyWith();
    const [first, second] = await Promise.all([
      proxy.respond(get("/official-source/slow-count")),
      proxy.respond(get("/official-source/slow-count")),
    ]);
    expect(body(first)).toBe("n=1");
    expect(body(second)).toBe("n=1");
    expect(hits).toHaveLength(1);
  });
});

describe("rate limit por cliente", () => {
  it("responde 429 con Retry-After al exceder el límite y no afecta a otro cliente", async () => {
    let clock = 0;
    const proxy = proxyWith({ rateLimit: 2, rateWindowMs: 60_000, now: () => clock });
    const call = (clientKey: string) => proxy.respond(get("/official-source/count", { clientKey }));
    expect((await call("198.51.100.7")).status).toBe(200);
    expect((await call("198.51.100.7")).status).toBe(200);
    const limited = await call("198.51.100.7");
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBe("60");
    expect(body(limited)).toBe(officialSourceMessages.rateLimited);
    expect((await call("198.51.100.8")).status).toBe(200);
    clock += 60_000;
    expect((await call("198.51.100.7")).status).toBe(200);
  });

  it("cuenta también los aciertos de caché", async () => {
    const proxy = proxyWith({ rateLimit: 1 });
    expect((await proxy.respond(get("/official-source/count", { clientKey: "a" }))).status).toBe(200);
    expect((await proxy.respond(get("/official-source/count", { clientKey: "a" }))).status).toBe(429);
    expect(hits).toHaveLength(1);
  });

  it("sin clave de cliente no limita", async () => {
    const proxy = proxyWith({ rateLimit: 1 });
    for (let index = 0; index < 3; index += 1) expect((await proxy.respond(get("/official-source/count"))).status).toBe(200);
  });
});
