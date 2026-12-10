import type { LeaguePhase } from "../domain/entities/league-phase";
import type { Fixture, Matchday, Tournament } from "../domain/entities/tournament";

/**
 * Fase liga de la UEFA Champions League 2026/27 para pruebas: 36 equipos ficticios,
 * 8 fechas de 18 partidos (144), 4 de local y 4 de visita por equipo, sin cruces repetidos.
 *
 * El calendario no es el del sorteo real: el equipo i recibe a i + d (módulo 36) para
 * d = 1, 2, 3 y 6, y cada distancia se reparte en dos fechas de 18 partidos.
 */
export const uefaLeaguePhaseName = "Champions League · Fase liga";
export const uefaLeaguePhaseTeamCount = 36;

export const uefaLeaguePhase: LeaguePhase = {
  schemaVersion: 1,
  phaseName: uefaLeaguePhaseName,
  matchesPerTeam: 8,
  homeMatchesPerTeam: 4,
  bands: [
    { from: 1, to: 8, outcome: "next-round" },
    { from: 9, to: 24, outcome: "playoff" },
    { from: 25, outcome: "eliminated" },
  ],
};

export function uefaTeamId(index: number): string {
  return `ucl-${String(index + 1).padStart(2, "0")}`;
}

/** Distancias del calendario circular y el período con que cada una se parte en dos fechas. */
const distances = [1, 2, 3, 6] as const;

function leaguePhaseMatchdays(): Matchday[] {
  const n = uefaLeaguePhaseTeamCount;
  return distances.flatMap((distance, distanceIndex) => [0, 1].map((half): Matchday => {
    // Con i mod 2d < d, los locales i y los visitantes i + d cubren a los 36 equipos una vez.
    const homes = Array.from({ length: n }, (_, i) => i)
      .filter((i) => (Math.floor((i % (2 * distance)) / distance)) === half);
    const number = distanceIndex * 2 + half + 1;
    return {
      number,
      leg: 1,
      phaseName: uefaLeaguePhaseName,
      fixtures: homes.map((i): Fixture => ({
        id: `ucl-f${number}-${uefaTeamId(i)}`,
        homeTeamId: uefaTeamId(i),
        awayTeamId: uefaTeamId((i + distance) % n),
        calendarProvenance: "official-import",
      })),
    };
  }));
}

/** Marcador determinista: el local de menor índice gana por la diferencia de índices acotada. */
function fixtureResult(fixture: Fixture): Fixture {
  const home = Number(fixture.homeTeamId.slice(4));
  const away = Number(fixture.awayTeamId.slice(4));
  const seed = (home * 7 + away * 3) % 5;
  return { ...fixture, result: { homeGoals: seed % 3, awayGoals: (seed + home) % 2 } };
}

export interface UefaLeaguePhaseOptions {
  /** Fechas jugadas, desde la 1 (0 a 8). Por defecto ninguna. */
  readonly playedMatchdays?: number;
  /** Fechas del calendario publicadas (1 a 8). Por defecto las 8. */
  readonly publishedMatchdays?: number;
}

/** Torneo con la fase liga completa (144 partidos) de una Champions 2026/27 ficticia. */
export function uefaLeaguePhaseTournament(options: UefaLeaguePhaseOptions = {}): Tournament {
  const played = options.playedMatchdays ?? 0;
  const published = options.publishedMatchdays ?? 8;
  return {
    id: "uefa-champions-league-2026-27",
    competitionId: "uefa-champions-league",
    name: "UEFA Champions League 2026/27",
    season: 2026,
    seasonEndYear: 2027,
    format: "staged",
    competitionType: "cup",
    legs: 1,
    tieBreakers: ["goalDifference", "goalsFor"],
    createdAt: "2026-12-04T12:00:00.000Z",
    calendarProvenance: "official-import",
    importCoverage: published === 8 ? "complete" : "partial",
    teams: Array.from({ length: uefaLeaguePhaseTeamCount }, (_, index) => ({
      id: uefaTeamId(index),
      name: `Club europeo ${String(index + 1).padStart(2, "0")}`,
    })),
    leaguePhase: uefaLeaguePhase,
    matchdays: leaguePhaseMatchdays()
      .slice(0, published)
      .map((matchday) => matchday.number <= played
        ? { ...matchday, fixtures: matchday.fixtures.map(fixtureResult) }
        : matchday),
  };
}
