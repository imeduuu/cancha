// Capturas de docs/screenshots: inicio, resumen, partidos, tabla y crear torneo,
// en escritorio y móvil, con tema oscuro. Se ejecuta con `npm run screenshots`
// (raíz o apps/web), que compila la web antes.
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { mkdir, readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const webRoot = fileURLToPath(new URL("../", import.meta.url));
const outputDir = path.resolve(webRoot, "../../docs/screenshots");
const port = Number(process.env.CANCHA_SCREENSHOT_PORT ?? 4181);
const baseURL = `http://127.0.0.1:${port}`;
const viewports = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true },
};
const preview = spawn(process.execPath, [
  "../../node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1",
  "--port", String(port), "--strictPort",
], { cwd: webRoot, stdio: "inherit", windowsHide: true });

async function waitForPreview() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (preview.exitCode !== null) throw new Error(`Vite preview terminó con código ${preview.exitCode}`);
    try {
      const response = await fetch(baseURL);
      if (response.ok) return;
    } catch { /* El servidor todavía está iniciando. */ }
    await delay(500);
  }
  throw new Error(`Vite preview no respondió en ${baseURL}`);
}

/** Espera a que la vista termine de cargar y quita el foco y los avisos breves antes de capturar. */
async function capture(page, name, size) {
  await page.locator("main.page-shell[aria-busy='false']").waitFor();
  await page.waitForLoadState("networkidle");
  for (const close of await page.locator(".toast-close").all()) await close.click();
  await page.locator(".toast").first().waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  await page.screenshot({ path: path.join(outputDir, `${name}-${size}.png`), fullPage: true });
  console.log(`docs/screenshots/${name}-${size}.png`);
}

async function openSection(page, name) {
  await page.getByRole("navigation", { name: "Secciones del torneo", exact: true })
    .getByRole("button", { name, exact: true }).click();
}

let browser;
try {
  await mkdir(outputDir, { recursive: true });
  // Las capturas anteriores se reemplazan completas (también las de nombres antiguos).
  for (const file of await readdir(outputDir)) {
    if (file.endsWith(".png")) await rm(path.join(outputDir, file));
  }
  await waitForPreview();
  browser = await chromium.launch();
  for (const [size, options] of Object.entries(viewports)) {
    const context = await browser.newContext({
      ...options, colorScheme: "dark", locale: "es-CL", timezoneId: "America/Santiago",
      reducedMotion: "reduce", serviceWorkers: "block",
    });
    // Resultados reproducibles: la liga de ejemplo se simula con Math.random.
    await context.addInitScript(() => {
      let seed = 42;
      Math.random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
    });
    const page = await context.newPage();
    await page.goto(baseURL);
    await page.getByRole("button", { name: "Probar con un ejemplo", exact: true }).waitFor();
    await capture(page, "inicio", size);

    await page.getByRole("button", { name: "Probar con un ejemplo", exact: true }).click();
    await page.getByRole("region", { name: "Resumen del torneo", exact: true }).waitFor();
    await capture(page, "resumen", size);

    // «Ingresar resultado» lleva a Partidos en la próxima fecha pendiente.
    await page.getByRole("region", { name: "Resumen del torneo", exact: true })
      .getByRole("button", { name: /Ingresar resultado/ }).click();
    await page.getByRole("combobox", { name: "Seleccionar fecha", exact: true }).waitFor();
    for (const close of await page.locator(".fixture-detail-panel:visible").getByRole("button", { name: /^Cerrar detalle de/ }).all())
      await close.click();
    await capture(page, "partidos", size);

    await openSection(page, "Tabla");
    await page.getByRole("region", { name: "Tabla de posiciones", exact: true }).waitFor();
    await capture(page, "tabla", size);

    await page.getByRole("button", { name: "Crear torneo", exact: true }).click();
    await page.getByRole("navigation", { name: "Pasos para crear el torneo" }).waitFor();
    await capture(page, "crear-torneo", size);
    await context.close();
  }
} finally {
  await browser?.close();
  preview.kill();
}
