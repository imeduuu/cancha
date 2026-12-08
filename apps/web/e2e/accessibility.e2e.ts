import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import type { Result } from "axe-core";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { generateRoundRobinSchedule } from "@cancha/core/domain/services/round-robin-scheduler";
import { chileContinentalClosureLibrary } from "@cancha/core/test-utils/continental-slot-closure-fixtures";

/**
 * Auditoría automática de accesibilidad con axe-core (WCAG 2.0/2.1, niveles A y AA).
 * Falla con cualquier violación de impacto «serious» o «critical».
 *
 * Cada pantalla se revisa en escritorio (proyectos `*-desktop`, 1440 px) y a 360 px (proyectos `*-mobile`,
 * que achican el viewport a 360 px), en tema oscuro y claro. En los proyectos de notebook y tableta no se repite.
 */
const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const blockingImpacts = new Set(["serious", "critical"]);
const origin = "http://127.0.0.1:4179";

test.beforeEach(async ({ page, context }, info) => {
  test.skip(!/-(desktop|mobile)$/.test(info.project.name), "La auditoría cubre escritorio y 360 px.");
  if (info.project.name.endsWith("-mobile")) await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Sin red externa (igual que en cancha.e2e.ts): las fuentes se sirven desde el mismo origen.
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    return route.abort("blockedbyclient");
  });
  await page.route(`${origin}/__e2e_storage`, route =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>E2E storage preparation</title>" }));
});

function playedLeague(): Tournament {
  const id = "a11y-league";
  const teams = ["Alfa", "Beta", "Gamma", "Delta"].map((name, i) => ({ id: `${id}-${i}`, name }));
  const matchdays = generateRoundRobinSchedule(teams, 2).map((matchday, index) => index < 2
    ? { ...matchday, fixtures: matchday.fixtures.map((fixture, f) => ({ ...fixture, result: { homeGoals: f + 1, awayGoals: index } })) }
    : matchday);
  return { id, name: "Liga accesible", season: 2026, teams, legs: 2, tieBreakers: ["goalDifference", "goalsFor"],
    placementRules: { relegationPlaces: 1 }, createdAt: "2026-01-01T00:00:00.000Z", matchdays };
}

async function seed(page: Page, tournaments: Tournament[], activity: unknown[] = []) {
  await page.goto("/__e2e_storage");
  await page.evaluate(({ items, activity }) => {
    localStorage.clear(); localStorage.setItem("cancha.tournaments", JSON.stringify(items));
    if (activity.length) localStorage.setItem("cancha.activity", JSON.stringify(activity));
  }, { items: tournaments, activity });
}

async function open(page: Page, path: string, ready: Locator) {
  await page.goto(path);
  await expect(page.locator("main.page-shell")).toHaveAttribute("aria-busy", "false");
  await expect(ready).toBeVisible();
  await expect(page.locator("h1:visible")).toHaveCount(1);
}

/** Una línea por violación y elemento: legible en el informe y fácil de comparar. */
function describeViolations(violations: Result[]) {
  return violations.flatMap(v => v.nodes.map(n =>
    `[${v.impact}] ${v.id} · ${n.target.join(" ")} · ${n.html.slice(0, 160)} · ${n.failureSummary?.replace(/\s+/g, " ").trim()}`));
}

async function audit(page: Page, info: TestInfo, label: string) {
  const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
  await info.attach(`axe-${label}`, { body: JSON.stringify(results.violations, null, 2), contentType: "application/json" });
  const blocking = results.violations.filter(v => blockingImpacts.has(v.impact ?? ""));
  // Soft: una misma prueba informa todas las pantallas con problemas, no sólo la primera.
  expect.soft(describeViolations(blocking), `Violaciones WCAG 2.1 AA graves en «${label}»`).toEqual([]);
}

/*
 * Un bloque por tema (el tema «Sistema» sigue a `prefers-color-scheme`). La página se abre ya con el tema:
 * cambiarlo con la página abierta dispara transiciones de color y axe mediría colores a medio camino.
 */
for (const [colorScheme, theme] of [["dark", "tema oscuro"], ["light", "tema claro"]] as const) {
  test.describe(theme, () => {
    test.use({ colorScheme });

    test("accesibilidad: inicio sin torneos", async ({ page }, info) => {
      await seed(page, []);
      await open(page, "/", page.getByRole("heading", { level: 1, name: "Arma tu campeonato y juégalo fecha a fecha" }));
      await audit(page, info, "inicio");
    });

    test("accesibilidad: inicio con torneos y biblioteca", async ({ page }, info) => {
      await seed(page, [playedLeague()]);
      await open(page, "/", page.getByRole("button", { name: "Continuar con Liga accesible", exact: true }));
      await audit(page, info, "inicio-con-torneos");
      await open(page, "/torneos", page.getByRole("region", { name: "Mis torneos", exact: true }));
      await audit(page, info, "biblioteca");
    });

    test("accesibilidad: cada paso de crear torneo", async ({ page }, info) => {
      await seed(page, []);
      const progress = page.getByRole("navigation", { name: "Pasos para crear el torneo" });
      const current = progress.locator("[aria-current='step']");
      await open(page, "/torneos/nuevo", progress);
      await expect(current).toContainText("1");
      await audit(page, info, "crear-paso-1");
      await page.getByRole("group", { name: "País o categoría" }).getByRole("button", { name: "Argentina", exact: true }).click();
      await expect(page.getByRole("region", { name: "Importar campeonatos" })).toBeVisible();
      await audit(page, info, "crear-paso-1-importar");

      await page.getByRole("button", { name: "Crear desde cero", exact: true }).click();
      await expect(page.getByLabel("Nombre del campeonato")).toBeVisible();
      await audit(page, info, "crear-paso-2");
      await page.getByRole("button", { name: "Siguiente", exact: true }).click();
      await expect(page.getByLabel("Puntos por victoria")).toBeVisible();
      await audit(page, info, "crear-paso-3");
      await page.getByRole("button", { name: "Siguiente", exact: true }).click();
      await expect(page.getByRole("button", { name: /Crear campeonato/ })).toBeVisible();
      await audit(page, info, "crear-paso-4");
    });

    test("accesibilidad: secciones del torneo", async ({ page }, info) => {
      const tournament = playedLeague();
      await seed(page, [tournament]);
      const base = `/torneos/${tournament.id}`;
      const sections: [string, string, Locator][] = [
        ["resumen", "resumen", page.getByRole("region", { name: "Resumen del torneo", exact: true })],
        ["partidos", "partidos", page.getByRole("group", { name: / contra / }).first()],
        ["tabla", "tabla", page.getByRole("region", { name: "Tabla de posiciones", exact: true }).first()],
        ["estadisticas", "estadísticas", page.getByRole("region", { name: "Estadísticas del campeonato" })],
        ["herramientas", "herramientas", page.getByRole("region", { name: "Herramientas del torneo", exact: true })],
      ];
      for (const [path, label, ready] of sections) {
        await open(page, `${base}/${path}`, ready);
        await audit(page, info, label);
      }
    });

    test("accesibilidad: cupos de la Libertadores y la Sudamericana en «Cerrar temporada»", async ({ page }, info) => {
      const { tournaments, activity } = chileContinentalClosureLibrary();
      await seed(page, tournaments, activity);
      await open(page, "/torneos/primera-2026/herramientas", page.getByRole("region", { name: "Herramientas del torneo", exact: true }));
      await page.getByRole("article", { name: "Cerrar temporada", exact: true }).getByRole("button", { name: "Abrir", exact: true }).click();
      const center = page.getByRole("region", { name: "Revisar y cerrar temporada", exact: true });
      await center.getByLabel("Competición y temporada para cierre").selectOption("primera-2026");
      const lib = center.getByRole("region", { name: "Cupos de la Copa Libertadores 2027", exact: true });
      const sud = center.getByRole("region", { name: "Cupos de la Copa Sudamericana 2027", exact: true });
      await expect(sud).toBeVisible();
      await audit(page, info, "cupos-continentales");
      await lib.getByRole("button", { name: "Preparar Libertadores 2027", exact: true }).click();
      await expect(lib.getByRole("table", { name: "Cupos revisados de la Copa Libertadores 2027" })).toBeVisible();
      await audit(page, info, "cupos-revision");
      await lib.getByRole("button", { name: "Crear Copa Libertadores 2027", exact: true }).click();
      await sud.getByRole("button", { name: "Preparar Sudamericana 2027", exact: true }).click();
      await sud.getByRole("button", { name: "Crear Copa Sudamericana 2027", exact: true }).click();
      await expect(sud.getByRole("form", { name: "Partido por Chile 4", exact: true })).toBeVisible();
      await expect(lib.getByRole("form", { name: "Asignar un cupo por definir", exact: true })).toBeVisible();
      await audit(page, info, "cupos-ediciones");
    });
  });
}
