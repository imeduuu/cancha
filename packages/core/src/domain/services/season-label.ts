import type { Tournament } from "../entities/tournament";

/**
 * Etiqueta de la temporada de un torneo: «2026/27» si la temporada cruza el año
 * (`seasonEndYear`, siempre `season + 1`), «2026» si es de un solo año y
 * `missing` si el torneo no registra año.
 */
export function formatSeasonLabel(
  tournament: Pick<Tournament, "season" | "seasonEndYear">,
  missing = "Sin año",
): string {
  const { season, seasonEndYear } = tournament;
  if (season === undefined) return missing;
  if (seasonEndYear === undefined) return String(season);
  return `${season}/${String(seasonEndYear % 100).padStart(2, "0")}`;
}

/** Problema del año de cierre de una temporada que cruza el año, o undefined. */
export function seasonEndYearIssue(
  tournament: Pick<Tournament, "season" | "seasonEndYear">,
): string | undefined {
  if (tournament.seasonEndYear === undefined) return undefined;
  if (tournament.season === undefined) {
    return "Temporada: el año de cierre exige el año de inicio.";
  }
  if (!Number.isSafeInteger(tournament.seasonEndYear)
    || tournament.seasonEndYear !== tournament.season + 1) {
    return "Temporada: el año de cierre debe ser el siguiente al de inicio.";
  }
  return undefined;
}
