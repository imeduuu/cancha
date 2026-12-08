import { describe, expect, it } from "vitest";
import type { Tournament } from "../../domain/entities/tournament";
import type { OfficialLeagueSeason, OfficialMatch } from "../ports/official-league-source";
import { InMemoryTournamentRepository } from "../services/in-memory-library";
import { officialRefreshTarget } from "../services/official-refresh-target";
import { createTournament } from "./create-tournament";
import { importOfficialSeason } from "./import-official-tournament";
import { applyOfficialRefresh, previewOfficialRefresh, tournamentFingerprint } from "./refresh-official-tournament";
import { updateMatchResult } from "./update-match-result";
import { updateMatchGoalScorers } from "./update-match-goal-scorers";
import { simulateFixtures } from "./simulate-fixtures";

const at = (iso: string) => () => new Date(iso);
const match = (id: string, home: string, away: string, extra: Partial<OfficialMatch> = {}): OfficialMatch =>
  ({ id, homeTeamName: home, awayTeamName: away, ...extra });

// Version 1: matchday 1 played, matchday 2 scheduled, matchday 3 not published yet.
const v1: OfficialLeagueSeason = {
  id: "anfp-liga-primera-2026", name: "Liga de Primera", season: 2026, coverage: "partial",
  sourceUrl: "https://www.campeonatochileno.cl/ligas/liga-de-primera-mercado-libre/", sourceName: "Campeonato Chileno",
  matchdays: [
    { number: 1, matches: [
      match("1", "Alfa", "Beta", { homeGoals: 1, awayGoals: 0, operationalStatus: "finished" }),
      match("2", "Gama", "Delta", { homeGoals: 2, awayGoals: 2, operationalStatus: "finished" }),
    ] },
    { number: 2, matches: [
      match("3", "Alfa", "Gama", { schedule: { date: "2026-03-07", time: "18:00", venue: "Estadio A" } }),
      match("4", "Beta", "Delta", { schedule: { date: "2026-03-08", time: "12:00" } }),
    ] },
  ],
};

// Version 2: matchday 2 played (one rescheduled first), matchday 3 published.
const v2: OfficialLeagueSeason = {
  ...v1,
  matchdays: [
    v1.matchdays[0]!,
    { number: 2, matches: [
      match("3", "Alfa", "Gama", { homeGoals: 0, awayGoals: 3, operationalStatus: "finished",
        schedule: { date: "2026-03-07", time: "18:00", venue: "Estadio A" } }),
      match("4", "Beta", "Delta", { homeGoals: 1, awayGoals: 1, operationalStatus: "finished",
        schedule: { date: "2026-03-10", time: "20:30" } }),
    ] },
    { number: 3, matches: [match("5", "Alfa", "Delta"), match("6", "Beta", "Gama")] },
  ],
};

function imported(season = v1) {
  const repository = new InMemoryTournamentRepository();
  const tournament = importOfficialSeason(season, repository, at("2026-03-01T12:00:00Z"), {}, "primera");
  return { repository, tournament };
}

const find = (repository: InMemoryTournamentRepository, id = v1.id) => repository.findAll().find(t => t.id === id)!;
const fixture = (tournament: Tournament, id: string) =>
  tournament.matchdays.flatMap(day => day.fixtures).find(candidate => candidate.id === `official-2026-${id}`)!;

describe("officialRefreshTarget", () => {
  it("recognises an imported tournament by its competition and source", () => {
    expect(officialRefreshTarget(imported().tournament)).toEqual({ league: "primera", competitionId: "anfp-liga-primera" });
  });

  it("returns undefined for a copy and for a tournament created by hand", () => {
    const { repository } = imported();
    const copy = importOfficialSeason(v1, repository, at("2026-03-02T12:00:00Z"), { conflictResolution: "copy" }, "primera");
    expect(copy.id).not.toBe(v1.id);
    expect(officialRefreshTarget(copy)).toBeUndefined();
    const manual = createTournament({ name: "Liga de Primera 2026", teamNames: ["Alfa", "Beta", "Gama", "Delta"], legs: 1,
      tieBreakers: ["goalDifference"] }, repository);
    expect(officialRefreshTarget(manual)).toBeUndefined();
    expect(officialRefreshTarget({ ...manual, id: "anfp-liga-primera-2026", season: 2026 })).toBeUndefined();
  });

  it("uses the source URL and zone when the competition is missing, and the id only as a last resort", () => {
    const base = imported().tournament;
    const segunda = { ...base, id: "anfp-liga-segunda-descenso-2026", competitionId: undefined, zoneName: "Zona de Descenso",
      sourceUrl: "https://www.campeonatochileno.cl/competition/liga-de-segunda-division-panini/" };
    expect(officialRefreshTarget(segunda)).toMatchObject({ league: "segunda", zone: "descenso" });
    expect(officialRefreshTarget({ ...base, competitionId: undefined, sourceUrl: undefined })).toMatchObject({ league: "primera" });
    // The stored source contradicts the competition: do not guess.
    expect(officialRefreshTarget({ ...base, sourceUrl: "https://www.espn.com/soccer/fixtures/_/league/arg.1" })).toBeUndefined();
  });
});

describe("previewOfficialRefresh", () => {
  it("reports no changes for the same reading", () => {
    const { repository } = imported();
    expect(previewOfficialRefresh(v1.id, v1, repository).hasChanges).toBe(false);
  });

  it("lists new fixtures, new results, reschedules and conflicts without writing anything", () => {
    const { repository, tournament } = imported();
    const edited = updateMatchResult(tournament, "official-2026-3", { homeGoals: 2, awayGoals: 1 }, repository);
    updateMatchGoalScorers(edited, "official-2026-3", [
      { teamId: fixture(edited, "3").homeTeamId, playerName: "Uno" },
      { teamId: fixture(edited, "3").homeTeamId, playerName: "Dos" },
      { teamId: fixture(edited, "3").awayTeamId, playerName: "Tres" },
    ], repository);
    const before = find(repository);
    const activity = repository.findActivity().length;

    const preview = previewOfficialRefresh(v1.id, v2, repository);

    expect(preview.newFixtures.map(f => f.fixtureId)).toEqual(["official-2026-5", "official-2026-6"]);
    expect(preview.newResults.map(f => [f.fixtureId, f.official])).toEqual([["official-2026-4", { homeGoals: 1, awayGoals: 1 }]]);
    expect(preview.rescheduled).toMatchObject([{ fixtureId: "official-2026-4", round: "Fecha 2",
      before: { date: "2026-03-08" }, after: { date: "2026-03-10", time: "20:30" } }]);
    expect(preview.conflicts).toMatchObject([{ fixtureId: "official-2026-3", homeTeamName: "Alfa", awayTeamName: "Gama",
      stored: { homeGoals: 2, awayGoals: 1 }, official: { homeGoals: 0, awayGoals: 3 }, origin: "edited", hasLocalDetails: true }]);
    expect(preview.hasChanges).toBe(true);
    expect(find(repository)).toEqual(before);
    expect(repository.findActivity()).toHaveLength(activity);
  });

  it("labels a simulated local result", () => {
    const { repository, tournament } = imported();
    simulateFixtures(tournament, ["official-2026-4"], "pendingOnly", repository, () => 0.99);
    const simulated = fixture(find(repository), "4").result!;
    expect(simulated).not.toEqual({ homeGoals: 1, awayGoals: 1 });
    expect(previewOfficialRefresh(v1.id, v2, repository).conflicts)
      .toMatchObject([{ fixtureId: "official-2026-4", origin: "simulated", stored: simulated, hasLocalDetails: false }]);
  });

  it("rejects a reading of another season or competition", () => {
    const { repository } = imported();
    expect(() => previewOfficialRefresh(v1.id, { ...v2, id: "anfp-liga-primera-2027", season: 2027 }, repository))
      .toThrow("no corresponde");
  });

  it("refuses, without writing, when the source drops a match with local data", () => {
    const { repository, tournament } = imported();
    updateMatchResult(tournament, "official-2026-4", { homeGoals: 3, awayGoals: 0 }, repository);
    const dropped = { ...v2, matchdays: [v2.matchdays[0]!, { number: 2, matches: [v2.matchdays[1]!.matches[0]!] }] };
    expect(() => previewOfficialRefresh(v1.id, dropped, repository)).toThrow("datos locales");
  });
});

describe("applyOfficialRefresh", () => {
  function withSimulatedConflict() {
    const { repository, tournament } = imported();
    updateMatchResult(tournament, "official-2026-3", { homeGoals: 2, awayGoals: 1 }, repository);
    updateMatchGoalScorers(find(repository), "official-2026-3", [
      { teamId: fixture(tournament, "3").homeTeamId, playerName: "Uno" },
      { teamId: fixture(tournament, "3").homeTeamId, playerName: "Dos" },
      { teamId: fixture(tournament, "3").awayTeamId, playerName: "Tres" },
    ], repository);
    return repository;
  }

  it("keeps conflicting local results unless the user accepts replacing them", () => {
    const repository = withSimulatedConflict();
    const { basis } = previewOfficialRefresh(v1.id, v2, repository);
    const outcome = applyOfficialRefresh(v1.id, v2, repository, { expectedBasis: basis, replaceConflicts: false },
      at("2026-03-12T00:00:00Z"));

    const saved = find(repository);
    expect(outcome.applied).toBe(true);
    expect(fixture(saved, "3").result).toEqual({ homeGoals: 2, awayGoals: 1 });
    expect(fixture(saved, "3").goalScorers).toHaveLength(3);
    expect(fixture(saved, "4").result).toEqual({ homeGoals: 1, awayGoals: 1 });
    expect(fixture(saved, "4").schedule).toMatchObject({ date: "2026-03-10", time: "20:30" });
    expect(fixture(saved, "5")).toBeDefined();
    const event = repository.findActivity().at(-1)!;
    expect(event).toMatchObject({ action: "tournament-imported", tournamentId: v1.id,
      after: { mode: "official-refresh", newFixtures: 2, newResults: 1, rescheduled: 1,
        conflictsReplaced: [], conflictsKept: ["official-2026-3"] } });
    expect(event.summary).toContain("1 resultados propios conservados");
  });

  it("replaces accepted conflicts with the official result and drops their local scorers", () => {
    const repository = withSimulatedConflict();
    const { basis } = previewOfficialRefresh(v1.id, v2, repository);
    applyOfficialRefresh(v1.id, v2, repository, { expectedBasis: basis, replaceConflicts: true });

    const saved = fixture(find(repository), "3");
    expect(saved.result).toEqual({ homeGoals: 0, awayGoals: 3 });
    expect(saved.goalScorers).toBeUndefined();
    expect(repository.findActivity().at(-1)!.after).toMatchObject({ conflictsReplaced: ["official-2026-3"], conflictsKept: [] });
  });

  it("refuses to apply a stale review and writes nothing", () => {
    const repository = withSimulatedConflict();
    const { basis } = previewOfficialRefresh(v1.id, v2, repository);
    updateMatchResult(find(repository), "official-2026-4", { homeGoals: 4, awayGoals: 0 }, repository);
    const before = find(repository);
    const activity = repository.findActivity().length;
    expect(basis).not.toBe(tournamentFingerprint(before));

    expect(() => applyOfficialRefresh(v1.id, v2, repository, { expectedBasis: basis, replaceConflicts: true }))
      .toThrow("cambió después de la revisión");
    expect(find(repository)).toEqual(before);
    expect(repository.findActivity()).toHaveLength(activity);
  });

  it("does not write when the only changes are conflicts the user keeps", () => {
    const { repository, tournament } = imported();
    updateMatchResult(tournament, "official-2026-1", { homeGoals: 4, awayGoals: 4 }, repository);
    const { basis, conflicts } = previewOfficialRefresh(v1.id, v1, repository);
    expect(conflicts).toHaveLength(1);
    const before = find(repository);
    const activity = repository.findActivity().length;
    expect(applyOfficialRefresh(v1.id, v1, repository, { expectedBasis: basis, replaceConflicts: false }).applied).toBe(false);
    expect(find(repository)).toEqual(before);
    expect(repository.findActivity()).toHaveLength(activity);
  });

  it("does not write when there is nothing new", () => {
    const { repository } = imported();
    const { basis } = previewOfficialRefresh(v1.id, v1, repository);
    const activity = repository.findActivity().length;
    expect(applyOfficialRefresh(v1.id, v1, repository, { expectedBasis: basis, replaceConflicts: true }).applied).toBe(false);
    expect(repository.findActivity()).toHaveLength(activity);
  });
});
