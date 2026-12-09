import type * as PlanSeason from "@cancha/core/application/use-cases/plan-season";

/**
 * The season planning use cases load with the planning panel, not at startup: they pull the closure and the
 * continental slot sheets into the bundle. `SeasonPlanningAccess` loads this module together with its panel,
 * so the panel's synchronous callbacks always find it.
 */
let loaded: typeof PlanSeason | undefined;

export function loadPlanSeason(): Promise<typeof PlanSeason> {
  return import("@cancha/core/application/use-cases/plan-season").then(module => (loaded = module));
}

export function planSeason(): typeof PlanSeason {
  if (!loaded) throw new Error("La planificación todavía se está cargando. Vuelve a intentarlo.");
  return loaded;
}
