import type { Tournament } from "../../domain/entities/tournament";
import type { TournamentRepository } from "../ports/tournament-repository";
import { createTournament, type CreateTournamentInput } from "./create-tournament";
import { simulateTournamentMatchday } from "./simulate-tournament-selection";

/** Liga ficticia que se ofrece en la primera visita para probar la aplicación. */
export const sampleTournamentInput: CreateTournamentInput = {
  name: "Liga de ejemplo",
  teamNames: [
    "Deportivo Cordillera",
    "Unión Pacífico",
    "Atlético Altiplano",
    "Club Río Bravo",
    "Sporting Austral",
    "Real Pampa",
    "Estrella del Norte",
    "Racing Costero",
  ],
  legs: 2,
  tieBreakers: ["goalDifference", "goalsFor", "wins"],
  pointsSystem: { win: 3, draw: 1, loss: 0 },
};

/** Fechas que se juegan al crear el ejemplo, para que la tabla ya tenga datos. */
export const samplePlayedMatchdays = 4;

/**
 * Crea la liga de ejemplo con las mismas reglas que un torneo personalizado y
 * simula sus primeras fechas. Cada paso queda en el historial de actividad.
 */
export function createSampleTournament(
  repository: TournamentRepository,
  random: () => number = Math.random,
  now: () => Date = () => new Date(),
): Tournament {
  let tournament = createTournament(sampleTournamentInput, repository, now);
  const played = Math.min(samplePlayedMatchdays, tournament.matchdays.length);
  for (let index = 0; index < played; index += 1) {
    tournament = simulateTournamentMatchday(tournament, index, "pendingOnly", repository, random).tournament;
  }
  return tournament;
}
