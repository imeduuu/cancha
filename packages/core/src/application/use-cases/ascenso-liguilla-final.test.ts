import { describe, expect, it } from "vitest";
import type { MatchResult, Tournament } from "../../domain/entities/tournament";
import {
  advanceChileanAscensoPlayoff,
  getChileanAscensoPlayoffWinner,
} from "../../domain/services/chilean-ascenso-playoff-progression";
import { validateTournamentIntegrity } from "../../domain/services/tournament-integrity";
import {
  ascensoPhase,
  createAscensoWithFinalPending,
  createFinishedAscenso,
  createLegacyAscensoFinalTournament,
  setAscensoStageResults,
} from "../../test-utils/chilean-ascenso-fixtures";
import { getChileanAscensoOutcome } from "../../domain/services/chilean-division-outcome";
import { calculateTournamentStatistics } from "../../domain/services/tournament-statistics";
import { getTournamentCompletionStatus } from "../../domain/services/tournament-history";
import { InMemoryTournamentRepository } from "../services/in-memory-library";
import { createTournamentArchive, parseTournamentArchive } from "../services/tournament-archive";
import { getTournamentStorageIssue } from "../validation/tournament-storage";
import { advanceTournamentProgress } from "./advance-tournament-progress";
import { importTournamentArchive } from "./import-tournament-archive";
import { simulateChampionship } from "./simulate-championship";
import { simulateTournamentMatchday } from "./simulate-tournament-selection";
import { updateMatchResult } from "./update-match-result";

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function finalFixtures(tournament: Tournament) {
  return {
    first: ascensoPhase(tournament, "Final", "Ida").fixtures[0],
    second: ascensoPhase(tournament, "Final", "Vuelta").fixtures[0],
  };
}

function repositoryWith(tournament: Tournament): InMemoryTournamentRepository {
  const repository = new InMemoryTournamentRepository();
  repository.save(tournament);
  return repository;
}

describe("Liguilla de Ascenso · final (Bases Primera B 2026, art. 85 e)", () => {
  it("uses aggregate, then extra time, then penalties in the return leg of the final", () => {
    const tournament = createAscensoWithFinalPending();
    expect(finalFixtures(tournament).second.knockoutResolution)
      .toBe("aggregate-then-extra-time-then-penalties");
    expect(ascensoPhase(tournament, "Semifinal", "Vuelta").fixtures[0].knockoutResolution)
      .toBe("aggregate-then-penalties");
  });

  it.each<[string, MatchResult, string]>([
    ["extra time decides", { homeGoals: 1, awayGoals: 0, extraTime: { homeGoals: 0, awayGoals: 1 } }, "away"],
    ["penalties after level extra time", {
      homeGoals: 1, awayGoals: 0, extraTime: { homeGoals: 1, awayGoals: 1 }, penalties: { homeGoals: 5, awayGoals: 4 },
    }, "home"],
  ])("decides a level aggregate when %s", (_label, returnResult, expected) => {
    const pending = createAscensoWithFinalPending();
    const repository = repositoryWith(pending);
    const { first, second } = finalFixtures(pending);
    let tournament = updateMatchResult(pending, first.id, { homeGoals: 1, awayGoals: 0 }, repository);
    tournament = updateMatchResult(tournament, second.id, returnResult, repository);
    const winner = expected === "home" ? second.homeTeamId : second.awayTeamId;
    expect(getChileanAscensoPlayoffWinner(tournament)).toBe(winner);
    expect(getTournamentStorageIssue(tournament)).toBeUndefined();
  });

  it("rejects extra time when the aggregate is not level and a level aggregate without it", () => {
    const pending = createAscensoWithFinalPending();
    const repository = repositoryWith(pending);
    const { first, second } = finalFixtures(pending);
    const tournament = updateMatchResult(pending, first.id, { homeGoals: 2, awayGoals: 0 }, repository);
    expect(() => updateMatchResult(tournament, second.id, {
      homeGoals: 1, awayGoals: 1, extraTime: { homeGoals: 0, awayGoals: 0 }, penalties: { homeGoals: 4, awayGoals: 2 },
    }, repository)).toThrow();
    const level = updateMatchResult(pending, first.id, { homeGoals: 1, awayGoals: 0 }, repository);
    expect(() => updateMatchResult(level, second.id, { homeGoals: 1, awayGoals: 0 }, repository)).toThrow();
  });

  it("always produces a promoted club when the whole Liguilla is simulated", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const start = advanceChileanAscensoPlayoff(createFinishedAscenso());
      const { tournament } = simulateChampionship(start, "pendingOnly", repositoryWith(start), seeded(seed));
      const { second } = finalFixtures(tournament);
      expect(second.result, `semilla ${seed}`).toBeDefined();
      expect(getChileanAscensoPlayoffWinner(tournament), `semilla ${seed}`).toBeDefined();
      expect(getTournamentStorageIssue(tournament), `semilla ${seed}`).toBeUndefined();
    }
  });
});

describe("Liguilla de Ascenso · final saved with the former single-match rule", () => {
  it("still loads, exports and imports as a v7 archive without integrity issues", () => {
    const legacy = createLegacyAscensoFinalTournament();
    expect(finalFixtures(legacy).second.knockoutResolution).toBe("extra-time-then-penalties");
    expect(validateTournamentIntegrity(legacy)).toEqual([]);
    expect(getTournamentStorageIssue(legacy)).toBeUndefined();

    const archive = JSON.stringify(createTournamentArchive(legacy));
    expect(JSON.parse(archive).version).toBe(7);
    const parsed = parseTournamentArchive(archive);
    const imported = importTournamentArchive(parsed, "add", new InMemoryTournamentRepository());
    expect(imported).toEqual(legacy);
  });

  it("keeps the saved score but leaves the final without a winner, also after progressing", () => {
    const legacy = createLegacyAscensoFinalTournament();
    expect(getChileanAscensoPlayoffWinner(legacy)).toBeUndefined();

    const progressed = advanceTournamentProgress(legacy);
    const { second } = finalFixtures(progressed);
    expect(second.knockoutResolution).toBe("aggregate-then-extra-time-then-penalties");
    expect(second.result).toEqual({ homeGoals: 1, awayGoals: 0 });
    expect(getChileanAscensoPlayoffWinner(progressed)).toBeUndefined();
    expect(validateTournamentIntegrity(progressed)).toEqual([]);
    expect(getTournamentStorageIssue(progressed)).toBeUndefined();
    expect(() => repositoryWith(progressed)).not.toThrow();
  });

  it("can simulate the final again and then promotes a club", () => {
    const legacy = createLegacyAscensoFinalTournament();
    const repository = repositoryWith(legacy);
    const returnLegIndex = legacy.matchdays.findIndex(({ phaseName }) =>
      phaseName === "Liguilla de Ascenso · Final · Vuelta");

    const { tournament } = simulateTournamentMatchday(legacy, returnLegIndex, "overwrite", repository, seeded(7));
    const { second } = finalFixtures(tournament);
    expect(second.knockoutResolution).toBe("aggregate-then-extra-time-then-penalties");
    expect(getChileanAscensoPlayoffWinner(tournament)).toBeDefined();
    expect(getTournamentStorageIssue(tournament)).toBeUndefined();
    expect(repository.findAll().find(({ id }) => id === legacy.id)).toEqual(tournament);
  });
});

describe("Liguilla de Ascenso · temporada terminada", () => {
  it("names the champion even if the relegation tiebreak is still pending", () => {
    const finished = advanceChileanAscensoPlayoff(setAscensoStageResults(
      { ...createAscensoWithFinalPending(), placementRules: {
        championPlaces: 1, playoffPlaces: { from: 2, to: 8 }, relegationPlaces: 1 } },
      "Final", { homeGoals: 1, awayGoals: 0 }, { homeGoals: 0, awayGoals: 2 }));
    expect(getChileanAscensoOutcome(finished).pending)
      .toEqual(["Desempate por el descenso de la Liga de Ascenso pendiente."]);
    expect(calculateTournamentStatistics(finished).sportingChampionTeamId).toBe("team-01");
    expect(getTournamentCompletionStatus(finished, "sporting")).toBe("Finalizado");
  });
});
