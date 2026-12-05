import { readFile } from "node:fs/promises";
import { measureBundle } from "./bundle-size.mjs";
import { evaluateBundleBudget, readBundleBudget } from "./bundle-budget.mjs";

// npm run check:bundle: falla si el JS inicial (gzip) supera apps/web/bundle-budget.json.
// Misma medición que analyze:bundle. Ver docs/bundle-performance.md («Límite del JS inicial»).
const budget = readBundleBudget(JSON.parse(await readFile(new URL("../bundle-budget.json", import.meta.url), "utf8")));
const { initialGzip } = await measureBundle();
const { ok, message } = evaluateBundleBudget(initialGzip, budget);
if (ok) {
  console.log(message);
} else {
  console.error(message);
  process.exitCode = 1;
}
