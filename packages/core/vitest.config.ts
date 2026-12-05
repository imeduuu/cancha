import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Sólo con `npm run test:coverage -w @cancha/core` (o --coverage); `npm test` no la mide.
    coverage: {
      provider: "v8",
      reportsDirectory: "coverage",
      reporter: ["text-summary", "json-summary", "html"],
      include: ["src/domain/**/*.ts", "src/application/**/*.ts"],
      exclude: ["**/*.test.ts"],
      // Cobertura medida al agregarla (diciembre de 2026), redondeada hacia abajo:
      // el CI falla si baja. Si sube a conciencia, súbelos (README, «Cobertura de core»).
      thresholds: {
        "src/domain/**": { statements: 89, branches: 82, functions: 93, lines: 92 },
        "src/application/**": { statements: 74, branches: 69, functions: 77, lines: 79 },
      },
    },
  },
});
