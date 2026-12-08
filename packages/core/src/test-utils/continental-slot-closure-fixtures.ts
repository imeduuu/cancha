import type { ActivityEvent } from "../domain/entities/activity-event";
import type { Tournament } from "../domain/entities/tournament";
import { InMemoryTournamentRepository } from "../application/services/in-memory-library";
import { confirmSeasonClosure, reviewSeasonClosure } from "../application/use-cases/confirm-season-closure";
import { clubNames, knockoutCup, rankedLeague } from "./continental-slot-fixtures";

/**
 * Chile 2026 with the Liga de Primera closure confirmed and both national cups: the base for preparing the
 * Libertadores and the Sudamericana 2027. Andino 3 (by the table) and Andino 8 (Copa Chile) play for Chile 4.
 * Returns the stored shape, ready to seed `cancha.tournaments` and `cancha.activity`.
 */
export function chileContinentalClosureLibrary(): { tournaments: Tournament[]; activity: ActivityEvent[] } {
  const primera: Tournament = { ...rankedLeague("primera-2026", "anfp-liga-primera", clubNames("Andino", 16)), name: "Liga de Primera 2026",
    format: "round-robin", competitionType: "league", competitionRules: { season: 2026, verification: { standings: "verified", placements: "verified" } } };
  const tournaments = [
    knockoutCup("liga-2026", "anfp-copa-de-la-liga", ["Andino 7", "Andino 9", "Andino 12", "Andino 13"]),
    knockoutCup("copa-chile-2026", "anfp-copa-chile", ["Andino 8", "Andino 10", "Andino 14", "Andino 15"]),
    primera,
  ];
  const repository = new InMemoryTournamentRepository({ tournaments, activeTournamentId: primera.id, activity: [{ id: "sim-primera",
    action: "matches-simulated", tournamentId: primera.id, tournamentName: primera.name, summary: "Simulación de prueba", occurredAt: primera.createdAt }] });
  confirmSeasonClosure(reviewSeasonClosure(primera.id, null, repository), null, repository, true);
  return { tournaments: [...repository.findAll()], activity: [...repository.findActivity()] };
}
