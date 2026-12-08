import type { Tournament } from "../entities/tournament";
import { divisionCycleOfLower } from "./division-cycles";

export { getArgentinaRelegations, type ArgentinaRelegations } from "./argentina-division-transition";

export interface DivisionTransition {
  readonly promoted: readonly string[];
  readonly upperRelegated: readonly string[];
  readonly lowerRelegated: readonly string[];
  readonly pending: readonly string[];
}

/** Movements between Primera and its second division, by the country profile of the lower division. */
export function getDivisionTransition(upper: Tournament, lower: Tournament,
  history: readonly Tournament[]): DivisionTransition {
  const profile = divisionCycleOfLower(lower);
  if (!profile) return { promoted: [], upperRelegated: [], lowerRelegated: [],
    pending: ["Selecciona Primera y Segunda del mismo país y temporada."] };
  return profile.transition(upper, lower, history);
}
