import { describe, expect, it } from "vitest";
import type { Tournament } from "../entities/tournament";
import { generateRoundRobinSchedule } from "./round-robin-scheduler";
import { SERIE_A_REGULAR_PHASE } from "./second-division-rules";
import { singleTableLeague } from "./single-table-league";
import { calculateTournamentStatistics } from "./tournament-statistics";
import { getFinalStandings, getTournamentCompletionStatus } from "./tournament-history";

/** Série A as ESPN publishes it: staged, one phase, 38 rounds; the lower id always wins. */
function importedSerieA(): Tournament {
  const teams = Array.from({ length: 20 }, (_, i) => ({ id: `c${String(i + 1).padStart(2, "0")}`, name: `Clube ${i + 1}` }));
  return {
    id: "brasileirao-serie-a-2026", competitionId: "brasileirao-serie-a", name: "Série A", season: 2026,
    createdAt: "2026-01-01T00:00:00.000Z", teams, legs: 1, format: "staged", competitionType: "league",
    tieBreakers: ["wins", "goalDifference", "goalsFor"],
    competitionRules: { season: 2026, verification: { standings: "verified", placements: "verified" } },
    matchdays: generateRoundRobinSchedule(teams, 2).map(day => ({ ...day, phaseName: SERIE_A_REGULAR_PHASE,
      fixtures: day.fixtures.map(f => ({ ...f, result: f.homeTeamId < f.awayTeamId ? { homeGoals: 2, awayGoals: 0 } : { homeGoals: 0, awayGoals: 2 } })) })),
  };
}

describe("singleTableLeague", () => {
  it("reads the imported Série A (one phase, staged) as a double round robin: champion and final table", () => {
    const t = importedSerieA();
    expect(singleTableLeague(t)).toMatchObject({ format: "round-robin", legs: 2 });
    expect(calculateTournamentStatistics(t).sportingChampionTeamId).toBe("c01");
    expect(getTournamentCompletionStatus(t)).toBe("Finalizado");
    expect(getFinalStandings(t)?.map(row => row.teamId).slice(-4)).toEqual(["c17", "c18", "c19", "c20"]);
  });

  it("leaves other tournaments and other phases untouched", () => {
    const t = importedSerieA();
    const other = { ...t, id: "arg-liga-profesional-2026", competitionId: "arg-liga-profesional" };
    expect(singleTableLeague(other)).toBe(other);
    const playoffs = { ...t, matchdays: [...t.matchdays, { number: 1, leg: 1, phaseName: "Final", fixtures: [] }] };
    expect(singleTableLeague(playoffs)).toBe(playoffs);
    expect(calculateTournamentStatistics({ ...t, season: 2025 }).sportingChampionTeamId).toBeUndefined();
  });
});
