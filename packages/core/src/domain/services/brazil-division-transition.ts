import type { Tournament } from "../entities/tournament";
import { calculateStandings } from "./standings";
import { isValidFixtureResult } from "./match-result-validation";
import { getDivisionOutcome } from "./second-division-progression";
import {
  isBrazilianSerieA, secondDivisionKind, SERIE_A_CLUBS, SERIE_A_RELEGATION_PLACES, SERIE_A_ROUNDS, SERIE_A_TIE_BREAKERS,
} from "./second-division-rules";
import { tieCrossesCut } from "./chilean-division-outcome";
import type { DivisionTransition } from "./division-season-transition";

export interface SerieARelegations {
  /** REC art. 8: the last four of the final classification. */
  readonly relegated: readonly string[];
  readonly pending: readonly string[];
}

/** Série A relegations (REC 2026 art. 8 and 15), for 2026 and, as a provisional base, the following seasons. */
export function getSerieARelegations(upper: Tournament): SerieARelegations {
  const none = (message: string): SerieARelegations => ({ relegated: [], pending: [message] });
  if (!isBrazilianSerieA(upper)) return none("Selecciona la Série A de Brasil.");
  if (!upper.matchdays.length || upper.matchdays.some(day => day.fixtures.some(fixture =>
    !isValidFixtureResult(upper, day, fixture)))) return none("La Primera División tiene partidos o fases pendientes.");
  const table = calculateStandings(upper);
  if (table.length !== SERIE_A_CLUBS || table.some(row => row.played !== SERIE_A_ROUNDS))
    return none("El calendario de Primera no acredita toda la fase regular.");
  // The REC order applies to this transition only; the stored tournament keeps its own settings.
  const verified: Tournament = { ...upper, competitionRules: undefined, tieBreakers: [...SERIE_A_TIE_BREAKERS] };
  const standings = calculateStandings(verified);
  const cut = standings.length - SERIE_A_RELEGATION_PLACES;
  if (tieCrossesCut(verified, standings, cut)) return none("Desempate de descenso de Série A pendiente.");
  return { relegated: standings.slice(cut).map(row => row.teamId), pending: [] };
}

/** Série A ↔ Série B of the same season: four go down (REC Série A art. 8) and four come up (REC Série B). */
export function getBrazilDivisionTransition(upper: Tournament, lower: Tournament): DivisionTransition {
  const outcome = getDivisionOutcome(lower);
  const pending = [...outcome.pending];
  const result = (upperRelegated: readonly string[] = []): DivisionTransition => ({
    promoted: outcome.promoted, upperRelegated,
    lowerRelegated: outcome.relegated.map(row => row.teamId), pending: [...new Set(pending)],
  });
  if (!isBrazilianSerieA(upper) || secondDivisionKind(lower) !== "brasil" || upper.season !== lower.season) {
    pending.push(`Selecciona Primera y Segunda del mismo país y temporada ${lower.season ?? ""}.`.replace(" .", "."));
    return result();
  }
  const relegations = getSerieARelegations(upper);
  pending.push(...relegations.pending);
  return result(relegations.relegated);
}

/** Série A without its Série B: the four clubs that come up are written by the user (like Segunda in Chile). */
export function getBrazilUpperOnlyTransition(upper: Tournament): DivisionTransition {
  const relegations = getSerieARelegations(upper);
  return { promoted: [], upperRelegated: relegations.relegated, lowerRelegated: [], pending: [...relegations.pending] };
}
