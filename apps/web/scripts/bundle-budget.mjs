// Lógica pura del chequeo de tamaño (sin Vite): la prueban bundle-budget.test.mjs.
// Ver docs/bundle-performance.md («Límite del JS inicial»).

// Margen sobre la línea base, en porcentaje entero (aritmética exacta al redondear).
export const allowedGrowthPercent = 10;

const kilobytes = bytes => `${(bytes / 1000).toLocaleString("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kB`;
const percent = ratio => `${ratio >= 0 ? "+" : ""}${(ratio * 100).toLocaleString("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

export function readBundleBudget(config) {
  const issues = [];
  for (const field of ["baselineInitialGzipBytes", "maxInitialGzipBytes"]) {
    if (!Number.isInteger(config?.[field]) || config[field] <= 0) issues.push(`«${field}» debe ser un entero positivo de bytes.`);
  }
  if (typeof config?.measuredAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(config.measuredAt)) issues.push("«measuredAt» debe ser una fecha AAAA-MM-DD.");
  if (typeof config?.reason !== "string" || config.reason.trim() === "") issues.push("«reason» debe explicar por qué se fijó este límite.");
  if (issues.length === 0 && config.maxInitialGzipBytes < config.baselineInitialGzipBytes) issues.push("«maxInitialGzipBytes» no puede ser menor que la línea base.");
  if (issues.length > 0) throw new Error(`bundle-budget.json no es válido:\n- ${issues.join("\n- ")}`);
  return config;
}

// Valores sugeridos para fijar una nueva línea base a partir de una medición.
export function suggestedBudget(initialGzip) {
  return { baselineInitialGzipBytes: initialGzip, maxInitialGzipBytes: Math.ceil((initialGzip * (100 + allowedGrowthPercent)) / 100) };
}

export function evaluateBundleBudget(initialGzip, budget) {
  const { baselineInitialGzipBytes: baseline, maxInitialGzipBytes: limit, measuredAt } = budget;
  const growth = initialGzip - baseline;
  const summary = `JS inicial (gzip): ${kilobytes(initialGzip)}; límite ${kilobytes(limit)}; `
    + `línea base ${kilobytes(baseline)} del ${measuredAt} (${percent(growth / baseline)}).`;
  if (initialGzip <= limit) return { ok: true, message: summary };
  const suggestion = suggestedBudget(initialGzip);
  return {
    ok: false,
    message: [
      `El JS inicial (gzip) creció ${kilobytes(growth)} (${percent(growth / baseline)}) respecto de la línea base `
        + `de ${kilobytes(baseline)} medida el ${measuredAt}: ahora mide ${kilobytes(initialGzip)} y supera el límite `
        + `de ${kilobytes(limit)} por ${kilobytes(initialGzip - limit)}.`,
      "Revisa qué entró en la carga inicial con «npm run analyze:bundle» (chunks con initial: true y largestModules);"
        + " lo que no se necesita al abrir la app puede cargarse con import().",
      "Si el crecimiento es intencional, sube el límite a conciencia en apps/web/bundle-budget.json"
        + ` (baselineInitialGzipBytes: ${suggestion.baselineInitialGzipBytes}, maxInitialGzipBytes: ${suggestion.maxInitialGzipBytes},`
        + " measuredAt y reason) y sigue docs/bundle-performance.md («Límite del JS inicial»).",
    ].join("\n"),
  };
}
