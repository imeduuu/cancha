import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { convertRewrites, sourceToRegex } from "@vercel/routing-utils";
import { officialSourcePrefixes } from "@cancha/official-source-proxy";
import { isKnownAppPath } from "../src/presentation/known-routes.ts";

// apps/web/vercel.json (fase 8C, docs/deployment.md): la web en Vercel reenvía a
// la API /graphql y las rutas del proxy de fuentes oficiales (mismo origen para la
// cookie y sin CORS para los importadores), sirve index.html sólo para las rutas que
// la SPA conoce (known-routes.ts) y, para el resto, 404.html con estado 404.
const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
const apiRewrites = config.rewrites.filter(rewrite => rewrite.destination.startsWith("https://"));
const spaRewrites = config.rewrites.filter(rewrite => rewrite.destination === "/index.html");
const apiOrigins = new Set(apiRewrites.map(rewrite => new URL(rewrite.destination).origin));
const [apiOrigin] = apiOrigins;

// Simula el enrutamiento de Vercel: @vercel/routing-utils es la librería con la que
// Vercel compila `rewrites` a expresiones regulares (`src`/`dest` con $1…). Antes de
// los rewrites, Vercel sirve los archivos existentes (index.html en "/"). Gana la
// primera regla que coincide con la ruta (sin la query), y la query original pasa al
// destino: se comprobó en producción (una query nueva llega a la API como "miss").
// Sin coincidencia, `undefined`: Vercel responde 404 con dist/404.html.
const routes = convertRewrites(config.rewrites);
function route(url) {
  const [pathname, query] = url.split(/\?(.*)/s);
  if (pathname === "/") return "/index.html";
  for (const { src, dest } of routes) {
    const match = new RegExp(src).exec(pathname);
    if (!match) continue;
    const destination = dest.replace(/\$(\d+)/g, (_, group) => match[Number(group)] ?? "");
    return query === undefined ? destination : `${destination}?${query}`;
  }
  return undefined;
}

describe("vercel.json", () => {
  it("instala desde la raíz del monorepo sólo el workspace de la web y construye en apps/web", () => {
    expect(config.installCommand).toBe("cd ../.. && npm ci -w @cancha/web");
    expect(config.buildCommand).toBe("npm run build");
    expect(config.outputDirectory).toBe("dist");
  });

  it("reenvía /graphql y cada prefijo del proxy de fuentes oficiales a una sola API https", () => {
    expect(apiRewrites).toHaveLength(1 + officialSourcePrefixes.length);
    expect(apiRewrites.length + spaRewrites.length).toBe(config.rewrites.length);
    expect(apiOrigins.size).toBe(1);
    expect(new URL(apiOrigin).protocol).toBe("https:");
    expect(route("/graphql")).toBe(`${apiOrigin}/graphql`);
    expect(route("/graphql/")).toBe(`${apiOrigin}/graphql`);
  });

  describe.each(officialSourcePrefixes)("%s", prefix => {
    it.each([
      ["/ligas/liga-de-primera-mercado-libre", "subruta sin barra final"],
      ["/ligas/liga-de-primera-mercado-libre/", "subruta con barra final"],
      ["/competition/campeonato-de-ascenso-caixun-2026/", "otra subruta con barra final"],
      ["/assets/php/calendario_ta.php?j=3&x=1", "subruta con query"],
      ["/ligas/a/?j=3", "barra final y query"],
      ["/", "raíz del prefijo con barra"],
      ["", "prefijo sin barra"],
      ["?j=1", "prefijo sin barra con query"],
    ])("%s (%s) llega a la API con la misma ruta y la misma query", path => {
      expect(route(`${prefix}${path}`)).toBe(`${apiOrigin}${prefix}${path}`);
    });

    it("una ruta que sólo empieza como el prefijo no va a la API (responde 404)", () => {
      expect(route(`${prefix}x/ok`)).toBeUndefined();
      expect(route(`${prefix}x`)).toBeUndefined();
    });
  });

  const token = "AbCdEfGhIjKlMnOpQrStUv_-123";
  it.each([
    "/", "/torneos", "/torneos/", "/torneos/nuevo", "/torneos/nuevo/", "/cuenta", "/cuenta/",
    "/torneos/liga-2026-1", "/torneos/liga%202026/", "/torneos/abc/resumen", "/torneos/abc/partidos",
    "/torneos/abc/tabla", "/torneos/abc/estadisticas", "/torneos/abc/plantel", "/torneos/abc/herramientas",
    "/torneos/abc/herramientas/", "/torneos/abc/herramientas/calendario", "/torneos/abc/herramientas/clasificacion-internacional",
    `/share/${token}`, `/share/${token}/`,
  ])("ruta de la SPA %s → index.html (y la SPA la reconoce)", url => {
    expect(isKnownAppPath(url.split("?")[0])).toBe(true);
    expect(route(url)).toBe("/index.html");
  });

  it.each([
    "/robots", "/no-existe", "/index", "/torneosx", "/torneos/abc/otra", "/torneos/abc/tabla/extra",
    "/torneos/abc/herramientas/calendario/extra", "/torneos/abc/herramientas/Calendario", "/cuentas",
    "/share", "/share/", "/graphqlx", "/wp-admin/setup.php",
  ])("ruta desconocida %s → 404 de Vercel (y la SPA muestra «Página no encontrada»)", url => {
    expect(route(url)).toBeUndefined();
    expect(isKnownAppPath(url)).toBe(false);
  });

  it("la query de una ruta de la SPA se conserva", () => {
    expect(route("/torneos/abc/tabla?x=1")).toBe("/index.html?x=1");
  });

  it("un enlace público con token corto llega a la SPA, que lo trata como ruta desconocida", () => {
    // Vercel no admite `{20,}` en `source`; la longitud mínima la exige la SPA.
    expect(route("/share/corto")).toBe("/index.html");
    expect(isKnownAppPath("/share/corto")).toBe(false);
  });

  describe("cabeceras", () => {
    const global = Object.fromEntries(config.headers.find(rule => rule.source === "/(.*)").headers.map(h => [h.key, h.value]));
    const csp = Object.fromEntries(global["Content-Security-Policy"].split(";").map(part => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values];
    }));

    it("aplican a todas las rutas", () => {
      const { src } = sourceToRegex("/(.*)");
      for (const path of ["/", "/torneos/abc/tabla", "/fonts/inter-variable-latin.woff2", "/graphql", "/no-existe"])
        expect(new RegExp(src).test(path)).toBe(true);
    });

    it("impiden incrustar la web, adivinar tipos y filtrar rutas completas a otros sitios", () => {
      expect(global["X-Frame-Options"]).toBe("DENY");
      expect(global["X-Content-Type-Options"]).toBe("nosniff");
      expect(global["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    });

    it("la CSP sólo admite el mismo origen y la API de ESPN (sin scripts ni estilos en línea)", () => {
      expect(csp["default-src"]).toEqual(["'self'"]);
      expect(csp["script-src"]).toEqual(["'self'"]);
      expect(csp["style-src"]).toEqual(["'self'"]);
      expect(csp["font-src"]).toEqual(["'self'"]);
      expect(csp["connect-src"]).toEqual(["'self'", "https://site.api.espn.com"]);
      expect(csp["object-src"]).toEqual(["'none'"]);
      expect(csp["frame-ancestors"]).toEqual(["'none'"]);
      expect(csp["base-uri"]).toEqual(["'self'"]);
      expect(Object.values(csp).flat().join(" ")).not.toMatch(/unsafe|googleapis|gstatic|\*/);
    });

    it("connect-src cubre cada host externo que la web consulta con fetch", async () => {
      const sources = ["espn-south-american-league-source.ts", "espn-continental-cup-source.ts"];
      for (const file of sources) {
        const code = await readFile(new URL(`../src/infrastructure/external-services/${file}`, import.meta.url), "utf8");
        const hosts = [...code.matchAll(/https:\/\/([a-z0-9.-]+)\/apis\//g)].map(match => `https://${match[1]}`);
        expect(hosts.length).toBeGreaterThan(0);
        for (const host of hosts) expect(csp["connect-src"]).toContain(host);
      }
    });

    it("las fuentes del mismo origen se guardan en caché un año (cambia el nombre del archivo si cambias la fuente)", () => {
      const fonts = config.headers.find(rule => rule.source === "/fonts/(.*)");
      expect(fonts.headers).toEqual([{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]);
    });
  });

  it("el marcador de la URL de la API es evidente hasta que se reemplaza", () => {
    // Si ya se reemplazó, debe ser una URL https real (no localhost).
    if (apiOrigin.includes("REEMPLAZAR")) expect(apiOrigin).toBe("https://reemplazar-url-de-la-api.onrender.com");
    else expect(new URL(apiOrigin).hostname).not.toMatch(/^(localhost|127\.0\.0\.1)$/);
  });
});
