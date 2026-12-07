import { describe, expect, it } from "vitest";
import type { Tournament } from "../../domain/entities/tournament";
import { InMemoryTournamentRepository } from "../services/in-memory-library";
import { brazilUpper } from "../../test-utils/journey-competition-fixtures";
import { divisionFixture } from "../../domain/services/second-division-test-fixtures";
import { advanceSecondDivision } from "../../domain/services/second-division-progression";
import { getCompetitionRulesConfiguration } from "../../domain/services/competition-rules";
import { getBrazilUpperOnlyTransition, getSerieARelegations } from "../../domain/services/brazil-division-transition";
import { divisionCycleOfLower, divisionCycleOfUpper } from "../../domain/services/division-cycles";
import { isChileanAscenso } from "../../domain/services/chilean-ascenso-playoff-progression";
import { SERIE_A_RULES_URL, SERIE_A_TIE_BREAKERS } from "../../domain/services/second-division-rules";
import { projectSeasonPlanning, type SeasonPlanningInput } from "../services/season-planning";
import { createLinkedDivisionSeasons, createUpperDivisionSeason } from "./create-linked-division-seasons";
import { confirmSeasonPlanning, reviewSeasonPlanning } from "./plan-season";
import { simulateChampionship } from "./simulate-championship";

function library(tournaments: Tournament[]) {
  return new InMemoryTournamentRepository({ tournaments, activity: [], activeTournamentId: null });
}
function seeded(seed: number) {
  let state = seed;
  return () => { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296; };
}
function completeSerieB(): Tournament {
  const fill = (t: Tournament, phase: string) => advanceSecondDivision({ ...t, matchdays: t.matchdays.map(day =>
    day.phaseName === phase ? { ...day, fixtures: day.fixtures.map(f => ({ ...f, result: { homeGoals: 0, awayGoals: 0 } })) } : day) });
  return fill(fill(advanceSecondDivision(divisionFixture("brasil")), "Playoffs de ascenso · Ida"), "Playoffs de ascenso · Vuelta");
}
const typed = (prefix: string) => [0, 1, 2, 3].map(i => ({ id: `in-${i}`, name: `${prefix} ${i}` }));
const fixturesPerTeam = (t: Tournament) => t.teams.map(team => t.matchdays.flatMap(day => day.fixtures)
  .filter(f => f.homeTeamId === team.id || f.awayTeamId === team.id).length);

describe("REC Série A 2026", () => {
  it("registers the official regulation with the art. 15 tie-breakers", () => {
    const rules = getCompetitionRulesConfiguration("brasileirao-serie-a-2026");
    expect(rules?.sourceUrls).toEqual([SERIE_A_RULES_URL]);
    expect(rules?.verification.standings).toBe("verified");
    expect(rules?.tieBreakers).toEqual(["wins", "goalDifference", "goalsFor", "headToHeadPoints",
      "headToHeadGoalDifference", "redCards", "yellowCards"]);
  });
  it("relegates the last four and keeps a tie across the cut pending", () => {
    const upper = brazilUpper();
    expect(getSerieARelegations(upper)).toEqual({ relegated: ["u-t16", "u-t17", "u-t18", "u-t19"], pending: [] });
    const drawn = { ...upper, matchdays: upper.matchdays.map(day => ({ ...day,
      fixtures: day.fixtures.map(f => ({ ...f, result: { homeGoals: 0, awayGoals: 0 } })) })) };
    expect(getSerieARelegations(drawn)).toEqual({ relegated: [], pending: ["Desempate de descenso de Série A pendiente."] });
  });
});

describe("Série A 2027 with the Série B", () => {
  it("swaps four clubs and generates a provisional 38-round calendar", () => {
    const upper = brazilUpper(), lower = completeSerieB(), repository = library([upper, lower]);
    const [serieA, serieB] = createLinkedDivisionSeasons(upper, lower, typed("Série C"), "https://www.cbf.com.br/", repository);
    expect(serieA.teams).toHaveLength(20);
    expect(serieA.teams.map(t => t.name)).not.toEqual(expect.arrayContaining(["Upper Test Club 16"]));
    expect(serieA.matchdays).toHaveLength(38);
    expect(new Set(fixturesPerTeam(serieA))).toEqual(new Set([38]));
    expect(serieA.tieBreakers).toEqual([...SERIE_A_TIE_BREAKERS]);
    expect(serieA.competitionRules).toMatchObject({ season: 2027, sourceUrls: [SERIE_A_RULES_URL],
      verification: { standings: "provisional", placements: "provisional" } });
    expect(serieA.rulesNote).toContain("provisional según el REC Série A 2026");
    expect(serieB.teams.map(t => t.name)).toEqual(expect.arrayContaining(["Upper Test Club 16", "Série C 0"]));
    expect(serieB.matchdays).toEqual([]);
  });
});

describe("Série A 2027 without the Série B", () => {
  it("creates only Primera with the four clubs written by the user", () => {
    const upper = brazilUpper(), repository = library([upper]);
    expect(getBrazilUpperOnlyTransition(upper).upperRelegated).toHaveLength(4);
    expect(() => createUpperDivisionSeason(upper, typed("Sube").slice(0, 3), "https://www.cbf.com.br/", repository))
      .toThrow("Registra los 4 clubes");
    expect(() => createUpperDivisionSeason(upper, typed("Sube"), "http://www.cbf.com.br/", repository)).toThrow("HTTPS");
    const next = createUpperDivisionSeason(upper, typed("Sube"), "https://www.cbf.com.br/", repository);
    expect(next.teams.map(t => t.name)).toEqual(expect.arrayContaining(["Sube 0", "Sube 3", "Upper Test Club 15"]));
    expect(next.teams.map(t => t.name)).not.toContain("Upper Test Club 16");
    expect(next.matchdays).toHaveLength(38);
    expect(next.seasonPreparation?.sourceTournamentIds).toEqual([upper.id]);
    expect(repository.findAll().filter(t => t.season === 2027)).toEqual([next]);
    expect(repository.findActivity().at(-1)).toMatchObject({ action: "season-created" });
  });
  it("plans it from the Série A alone and repeats the cycle from 2027 to 2028", () => {
    const upper = brazilUpper(), repository = library([upper]);
    const input: SeasonPlanningInput = { mode: "divisions", sourceId: upper.id, targetSeason: 2027, incoming: [] };
    const blocked = projectSeasonPlanning(input, repository.findAll(), []);
    expect(blocked.blockers).toContain("Sin la Série B importada, escribe los 4 clubes que ascienden a la Série A.");
    expect(blocked.blockers).toContain("Falta la referencia HTTPS de los participantes inferiores aportados.");
    const ready = { ...input, incoming: typed("Sube"), sourceUrl: "https://www.cbf.com.br/" };
    expect(projectSeasonPlanning(ready, repository.findAll(), []).blockers).toEqual([]);
    const [serieA] = confirmSeasonPlanning(reviewSeasonPlanning(ready, repository), repository, true);
    expect(serieA.season).toBe(2027);

    const simulated = simulateChampionship(serieA, "pendingOnly", repository, seeded(7)).tournament;
    // Seed chosen so that no simulated tie crosses the relegation cut (that case stays pending, tested above).
    expect(getSerieARelegations(simulated).pending).toEqual([]);
    const next = { ...ready, sourceId: simulated.id, targetSeason: 2028, incoming: typed("Otro") };
    const [season2028] = confirmSeasonPlanning(reviewSeasonPlanning(next, repository), repository, true);
    expect([season2028.season, season2028.teams.length, season2028.matchdays.length]).toEqual([2028, 20, 38]);
  });
});

describe("division cycle profiles", () => {
  it("recognises each country by its divisions and keeps the upper-only path to Brazil", () => {
    expect(divisionCycleOfLower(completeSerieB())?.id).toBe("brasil");
    expect(divisionCycleOfUpper(brazilUpper())?.upperOnly?.promotedCount).toBe(4);
    expect(divisionCycleOfLower(divisionFixture("argentina"))?.id).toBe("argentina");
    expect(divisionCycleOfUpper({ ...brazilUpper(), id: "arg-liga-profesional-2026", competitionId: "arg-liga-profesional" })?.upperOnly
      ?.promotedCount).toBe(2);
    const ascenso = { ...divisionFixture("brasil"), id: "anfp-liga-de-ascenso-2026", competitionId: "anfp-liga-de-ascenso" };
    expect(divisionCycleOfLower(ascenso)?.id ?? "none").toBe(isChileanAscenso(ascenso) ? "chile" : "none");
  });
});
