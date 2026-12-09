import { describe, expect, it } from "vitest";
import type { Tournament, TournamentPlacementRules } from "../entities/tournament";
import { generateRoundRobinSchedule } from "./round-robin-scheduler";
import { calculateStandings } from "./standings";
import { describeDecisions, scopeUnresolvedTies } from "./standings-tie-scope";

/** Six clubs, one round: the better-ranked club wins 1–0, except the pairs in `draws` (1–1, never separated: no criteria). */
function league(draws: readonly [number, number][]): Tournament {
  const teams = Array.from({ length: 6 }, (_, i) => ({ id: `t${i + 1}`, name: `Club ${i + 1}` }));
  const rank = (id: string) => Number(id.slice(1));
  const drawn = (a: string, b: string) => draws.some(([x, y]) => [x, y].sort().join() === [rank(a), rank(b)].sort().join());
  return {
    id: "liga", name: "Liga", season: 2026, createdAt: "2026-01-01T00:00:00.000Z", teams, legs: 1, tieBreakers: [],
    matchdays: generateRoundRobinSchedule(teams, 1).map(day => ({ ...day, fixtures: day.fixtures.map(f => ({ ...f,
      result: drawn(f.homeTeamId, f.awayTeamId) ? { homeGoals: 1, awayGoals: 1 }
        : rank(f.homeTeamId) < rank(f.awayTeamId) ? { homeGoals: 1, awayGoals: 0 } : { homeGoals: 0, awayGoals: 1 } })) })),
  };
}
const rules: TournamentPlacementRules = { championPlaces: 1, libertadoresPlaces: { from: 1, to: 2 }, sudamericanaPlaces: { from: 3, to: 3 }, relegationPlaces: 2 };
const scope = (t: Tournament, r: TournamentPlacementRules | null = rules) => scopeUnresolvedTies(t, calculateStandings(t), r ?? undefined);

describe("scopeUnresolvedTies", () => {
  it("a tie inside one zone only leaves the order provisional", () => {
    // Club 2 and Club 3 draw: each ends with three wins and that draw (10 points).
    const [tie] = scope(league([[2, 3]]), { ...rules, libertadoresPlaces: { from: 1, to: 3 }, sudamericanaPlaces: undefined });
    expect(tie.positions).toEqual([2, 3]);
    expect(tie.decisions).toEqual([]);
  });

  it("a tie across a slot boundary blocks that decision", () => {
    const [tie] = scope(league([[2, 3]]));
    expect(tie.teams.map(row => row.teamName)).toEqual(["Club 2", "Club 3"]);
    expect(tie.decisions).toEqual(["libertadores", "sudamericana"]);
  });

  it("a tie on top decides the title; one across the cut decides relegation", () => {
    expect(scope(league([[1, 2]]))[0].decisions).toEqual(["title"]);
    expect(scope(league([[4, 5]]))[0].decisions).toEqual(["relegation"]);
    expect(scope(league([[5, 6]]))[0].decisions).toEqual([]);
  });

  it("without placement rules only the title is decided by the table", () => {
    expect(scope(league([[1, 2]]), null)[0].decisions).toEqual(["title"]);
    expect(scope(league([[4, 5]]), null)[0].decisions).toEqual([]);
  });

  it("names the decisions in plain Spanish", () => {
    expect(describeDecisions(["libertadores", "sudamericana"])).toBe("los cupos a la Copa Libertadores y los cupos a la Copa Sudamericana");
    expect(describeDecisions(["relegation"])).toBe("el descenso");
  });
});
