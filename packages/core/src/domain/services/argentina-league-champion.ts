import type { Tournament } from "../entities/tournament";
import { calculateStandings, hasUniqueStandingsLeader, type TeamStanding } from "./standings";
import { isValidFixtureResult } from "./match-result-validation";
import { argentinaHalves, getArgentinaHalfFinalWinner } from "./argentina-half-champions";
import { isLigaProfesional, regularPhaseName } from "./argentina-league-format";

/**
 * Liga Profesional as one annual tournament with Apertura and Clausura (with zones in 2026, one table from 2027),
 * recognised by competition and phase, not by year.
 */
export function isArgentinaAnnualLeague(t: Tournament): boolean {
  return isLigaProfesional(t) && Number.isSafeInteger(t.season)
    && t.matchdays.some(day => day.phaseName === regularPhaseName("Apertura"));
}

/**
 * Tabla General de Posiciones (art. 24.1 of the 2026 regulation; provisional base from 2027): only the zone phases of both halves, no playoffs.
 * Art. 24.3 a-b: goal difference, then goals for. Fair Play (c) and the draw (d) are not computed.
 */
export function argentinaGeneralTableTournament(t: Tournament): Tournament {
  return { ...t, competitionRules: undefined, tieBreakers: ["goalDifference", "goalsFor"],
    matchdays: t.matchdays.filter(day => day.phaseName?.endsWith("Fase regular")) };
}

export function getArgentinaGeneralTable(t: Tournament): readonly TeamStanding[] {
  return calculateStandings(argentinaGeneralTableTournament(t));
}

export interface ArgentinaLeagueChampion {
  /** «Campeón de Liga» (art. 24.2 of the 2026 regulation; from 2027, leader of the 30-fecha table). */
  readonly champion?: string;
  readonly pending: readonly string[];
}

/** Requires the whole season played (both halves and their finals) and a unique leader of the Tabla General. */
export function getArgentinaLeagueChampion(t: Tournament): ArgentinaLeagueChampion {
  if (!isArgentinaAnnualLeague(t)) return { pending: ["La temporada no es la Liga Profesional con Apertura y Clausura."] };
  const pending: string[] = [];
  if (t.matchdays.some(day => day.fixtures.length === 0 || day.fixtures.some(fixture => !isValidFixtureResult(t, day, fixture))))
    pending.push("La temporada tiene partidos o fases pendientes.");
  for (const half of argentinaHalves)
    if (!getArgentinaHalfFinalWinner(t, half)) pending.push(`Final del ${half} pendiente.`);
  if (pending.length) return { pending };
  const general = argentinaGeneralTableTournament(t), table = calculateStandings(general);
  if (!hasUniqueStandingsLeader(general, table))
    return { pending: ["Empate en el primer puesto de la Tabla General tras diferencia de gol y goles a favor: se define por Fair Play o sorteo (art. 24.3 c-d), que la app no calcula."] };
  return { champion: table[0].teamId, pending: [] };
}
