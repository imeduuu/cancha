import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startFakeOfficialSource, type FakeOfficialSource } from "../test-utils/fake-official-source.js";
import { startGraphqlApp, type GraphqlTestApp } from "../test-utils/graphql-app.js";
import { OFFICIAL_SOURCE_TARGETS } from "./official-sources.tokens.js";

// Caché de 1 s para vencerla sin esperar 10 minutos. Una app por archivo porque
// ConfigModule lee process.env al importar.
let origin: FakeOfficialSource;
let api: GraphqlTestApp;
const http = () => request(api.app.getHttpServer());

beforeAll(async () => {
  origin = await startFakeOfficialSource();
  api = await startGraphqlApp("official_sources_stale", { OFFICIAL_SOURCE_CACHE_TTL_SECONDS: "1" }, [
    { provide: OFFICIAL_SOURCE_TARGETS, useValue: origin.targets },
  ]);
});

afterAll(async () => {
  await api?.stop();
  await origin?.stop();
});

it("si el origen responde 403 tras vencer la caché, sirve la copia anterior con X-Cancha-Stale: 1", async () => {
  const first = await http().get("/official-source/counter");
  expect(first.status).toBe(200);
  expect(first.text).toBe("consulta 1");
  expect(first.headers["x-cancha-stale"]).toBeUndefined();

  await new Promise(resolve => setTimeout(resolve, 1_100));
  origin.failWith(403);
  origin.hits.length = 0;
  const stale = await http().get("/official-source/counter");
  expect(stale.status).toBe(200);
  expect(stale.text).toBe("consulta 1");
  expect(stale.headers["x-cancha-stale"]).toBe("1");
  expect(stale.headers["x-cancha-source-cache"]).toBe("stale");
  expect(origin.hits).toHaveLength(4);

  // Sin copia previa, el error llega al cliente.
  const missing = await http().get("/official-source/ok?nueva");
  expect(missing.status).toBe(502);
  expect(missing.text).toBe("La fuente oficial respondió con HTTP 403.");

  origin.failWith(undefined);
  const fresh = await http().get("/official-source/counter");
  expect(fresh.text).toBe("consulta 2");
  expect(fresh.headers["x-cancha-stale"]).toBeUndefined();
});
