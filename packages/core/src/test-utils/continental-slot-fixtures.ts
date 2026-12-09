import type { Fixture, Matchday, Tournament } from "../domain/entities/tournament";
import { generateRoundRobinSchedule } from "../domain/services/round-robin-scheduler";

/** Shared ids across tournaments, like the official importers (`official-<slug>`). */
export const clubId = (name: string) => `official-${name.toLocaleLowerCase("es").replace(/[^a-z0-9]+/g, "-")}`;

/** Single round robin where a better-ranked club always wins 1–0: the final table follows `names`. */
export function rankedLeague(id: string, competitionId: string, names: readonly string[], season = 2026): Tournament {
  const teams = names.map(name => ({ id: clubId(name), name }));
  const index = new Map(teams.map((t, i) => [t.id, i]));
  return {
    id, competitionId, name: `${competitionId} ${season}`, season, createdAt: "2026-01-01T00:00:00.000Z",
    teams, legs: 1, tieBreakers: ["goalDifference", "goalsFor"], importCoverage: "complete",
    matchdays: generateRoundRobinSchedule(teams, 1).map(day => ({ ...day, fixtures: day.fixtures.map(f => ({
      ...f, result: index.get(f.homeTeamId)! < index.get(f.awayTeamId)! ? { homeGoals: 1, awayGoals: 0 } : { homeGoals: 0, awayGoals: 1 },
    })) })),
  };
}

/**
 * Four-club single-leg cup: semifinals `[a, d]` and `[b, c]`, final between `a` and `b`; `a` wins everything.
 * Champion `a`, runner-up `b`, semifinal losers `c` and `d`.
 */
export function knockoutCup(id: string, competitionId: string, [a, b, c, d]: readonly [string, string, string, string], season = 2026): Tournament {
  const teams = [a, b, c, d].map(name => ({ id: clubId(name), name }));
  const win = (fixtureId: string, home: string, away: string): Fixture =>
    ({ id: fixtureId, homeTeamId: clubId(home), awayTeamId: clubId(away), result: { homeGoals: 2, awayGoals: 0 } });
  const matchdays: Matchday[] = [
    { number: 1, leg: 1, phaseName: "Semifinal", fixtures: [win(`${id}-sf1`, a, d), win(`${id}-sf2`, b, c)] },
    { number: 2, leg: 1, phaseName: "Final", fixtures: [win(`${id}-final`, a, b)] },
  ];
  return {
    id, competitionId, name: `${competitionId} ${season}`, season, createdAt: "2026-01-01T00:00:00.000Z",
    teams, legs: 1, tieBreakers: [], format: "staged", competitionType: "cup", importCoverage: "complete",
    knockoutStages: [{ name: "Semifinal", legs: 1 }, { name: "Final", legs: 1 }], matchdays,
  };
}

export const clubNames = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}`);

/**
 * Liga Profesional 2026 with zones-free annual halves (Apertura and Clausura, 16 fechas each, plus their finals):
 * the better-ranked club always wins, so the Tabla General follows `names`. `aperturaWinner` and
 * `clausuraWinner` win the two finals (by name).
 */
export function annualLpf(names: readonly string[], aperturaWinner: string, clausuraWinner: string, season = 2026): Tournament {
  const teams = names.map(name => ({ id: clubId(name), name }));
  const index = new Map(teams.map((t, i) => [t.id, i]));
  const regular: Matchday[] = generateRoundRobinSchedule(teams, 2).slice(0, 32).map((day, i) => ({ ...day,
    phaseName: `Torneo ${i < 16 ? "Apertura" : "Clausura"} · Fase regular`,
    fixtures: day.fixtures.map(f => ({ ...f, result: index.get(f.homeTeamId)! < index.get(f.awayTeamId)!
      ? { homeGoals: 2, awayGoals: 0 } : { homeGoals: 0, awayGoals: 2 } })) }));
  const final = (half: string, winner: string, day: number): Matchday => {
    const rival = names.find(name => name !== winner)!;
    return { number: day, leg: 2, phaseName: `Torneo ${half} · Final`, fixtures: [{ id: `final-${half}`,
      homeTeamId: clubId(winner), awayTeamId: clubId(rival), result: { homeGoals: 1, awayGoals: 0 } }] };
  };
  return { id: `arg-liga-profesional-${season}`, competitionId: "arg-liga-profesional", name: `Liga Profesional ${season}`,
    season, format: "staged", teams, legs: 2, tieBreakers: ["goalDifference"], createdAt: "2026-01-01T00:00:00.000Z",
    importCoverage: "complete", matchdays: [...regular, final("Apertura", aperturaWinner, 33), final("Clausura", clausuraWinner, 34)] };
}
