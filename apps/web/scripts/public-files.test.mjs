import { describe, expect, it } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { isKnownAppPath } from "../src/presentation/known-routes.ts";

// apps/web/public: archivos que Vercel sirve tal cual antes de los rewrites. Sin ellos,
// /robots.txt, /sitemap.xml y /favicon.ico recibían el index.html de la SPA.
const read = (path, encoding = "utf8") => readFile(new URL(`../${path}`, import.meta.url), encoding);

describe("archivos públicos", () => {
  it("robots.txt permite todo y apunta al sitemap", async () => {
    const robots = await read("public/robots.txt");
    expect(robots).toMatch(/^User-agent: \*$/m);
    expect(robots).toMatch(/^Allow: \/$/m);
    expect(robots).not.toMatch(/^Disallow: \/\S/m);
    expect(robots).toMatch(/^Sitemap: https:\/\/[^/\s]+\/sitemap\.xml$/m);
  });

  it("sitemap.xml lista rutas públicas que la SPA conoce, en el origen que anuncia robots.txt", async () => {
    const [robots, sitemap] = await Promise.all([read("public/robots.txt"), read("public/sitemap.xml")]);
    const origin = new URL(/^Sitemap: (\S+)$/m.exec(robots)[1]).origin;
    expect(sitemap).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]));
    expect(locs.map(url => url.pathname)).toEqual(["/", "/torneos", "/torneos/nuevo"]);
    for (const url of locs) {
      expect(url.origin).toBe(origin);
      expect(isKnownAppPath(url.pathname)).toBe(true);
    }
  });

  it("los íconos existen y tienen el formato que declaran", async () => {
    const ico = await read("public/favicon.ico", null);
    expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    const png = await read("public/apple-touch-icon.png", null);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(await read("public/favicon.svg")).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  });

  it("cada fuente de fonts.css existe en public/fonts, con font-display: swap, y las precargas apuntan a ellas", async () => {
    const [css, html, files] = await Promise.all([read("src/styles/fonts.css"), read("index.html"),
      readdir(new URL("../public/fonts", import.meta.url))]);
    const faces = [...css.matchAll(/@font-face \{([^}]*)\}/g)].map(match => match[1]);
    expect(faces.length).toBeGreaterThan(0);
    const referenced = faces.map(face => {
      expect(face).toContain("font-display: swap;");
      return /url\("\/fonts\/([^"]+)"\)/.exec(face)[1];
    });
    for (const file of referenced) expect(files).toContain(file);
    const preloads = [...html.matchAll(/<link rel="preload" href="\/fonts\/([^"]+)" as="font" type="font\/woff2" crossorigin \/>/g)].map(m => m[1]);
    expect(preloads.length).toBeGreaterThan(0);
    for (const file of preloads) expect(referenced).toContain(file);
    expect(await read("src/styles.css")).not.toMatch(/googleapis|gstatic/);
  });
});
