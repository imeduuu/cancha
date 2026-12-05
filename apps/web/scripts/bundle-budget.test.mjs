import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { allowedGrowthPercent, evaluateBundleBudget, readBundleBudget, suggestedBudget } from "./bundle-budget.mjs";

const budget = { baselineInitialGzipBytes: 200_000, maxInitialGzipBytes: 220_000, measuredAt: "2026-12-04", reason: "Prueba." };

describe("límite del JS inicial (bundle-budget)", () => {
  it("el archivo versionado es válido y su límite es la línea base + 10 %", async () => {
    const config = readBundleBudget(JSON.parse(await readFile(new URL("../bundle-budget.json", import.meta.url), "utf8")));
    expect(config.maxInitialGzipBytes).toBe(suggestedBudget(config.baselineInitialGzipBytes).maxInitialGzipBytes);
    expect(allowedGrowthPercent).toBe(10);
  });

  it("pasa hasta el límite inclusive", () => {
    expect(evaluateBundleBudget(220_000, budget)).toEqual({ ok: true,
      message: "JS inicial (gzip): 220,00 kB; límite 220,00 kB; línea base 200,00 kB del 2026-12-04 (+10,0 %)." });
    expect(evaluateBundleBudget(190_000, budget).ok).toBe(true);
  });

  it("falla por encima del límite y dice cuánto creció", () => {
    const result = evaluateBundleBudget(231_500, budget);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("El JS inicial (gzip) creció 31,50 kB (+15,8 %) respecto de la línea base de 200,00 kB medida el 2026-12-04");
    expect(result.message).toContain("ahora mide 231,50 kB y supera el límite de 220,00 kB por 11,50 kB.");
    expect(result.message).toContain("baselineInitialGzipBytes: 231500, maxInitialGzipBytes: 254650");
    expect(result.message).toContain("docs/bundle-performance.md");
  });

  it("rechaza una configuración incompleta o incoherente", () => {
    expect(() => readBundleBudget({})).toThrow(/«baselineInitialGzipBytes» debe ser un entero positivo/);
    expect(() => readBundleBudget({ ...budget, reason: " " })).toThrow(/«reason» debe explicar/);
    expect(() => readBundleBudget({ ...budget, maxInitialGzipBytes: 1 })).toThrow(/no puede ser menor que la línea base/);
  });
});
