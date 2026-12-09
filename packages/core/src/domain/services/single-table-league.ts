import type { Matchday, Tournament } from "../entities/tournament";
import { isBrazilianSerieA, SERIE_A_CLUBS, SERIE_A_REGULAR_PHASE, SERIE_A_ROUNDS } from "./second-division-rules";

function withoutPhase(day: Matchday): Matchday {
  const { phaseName, ...rest } = day;
  void phaseName;
  return rest;
}

/**
 * Série A from 2026 (REC art. 14): one table of 20 clubs over 38 rounds. The import keeps ESPN's
 * single phase («Brasileirão Série A») and a staged format; for champion, completion and final
 * table it reads as the double round robin it is. Any other tournament is returned unchanged.
 */
export function singleTableLeague(tournament: Tournament): Tournament {
  if (!isBrazilianSerieA(tournament) || tournament.competitionType === "cup"
    || tournament.teams.length !== SERIE_A_CLUBS || tournament.teams.some(team => team.groupName)
    || !tournament.matchdays.length
    || tournament.matchdays.some(day => day.phaseName !== undefined && day.phaseName !== SERIE_A_REGULAR_PHASE)
    || (tournament.format !== "staged" && tournament.matchdays.every(day => day.phaseName === undefined))) return tournament;
  return { ...tournament, format: "round-robin", legs: SERIE_A_ROUNDS / (SERIE_A_CLUBS - 1), matchdays: tournament.matchdays.map(withoutPhase) };
}
