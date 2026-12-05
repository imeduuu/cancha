import { describe, expect, it } from "vitest";
import type { Tournament } from "../../domain/entities/tournament";
import {
  getChileanAscensoTitleDefinitionFixture,
  getChileanAscensoTitleWinner,
  titleDefinitionResultWinner,
} from "../../domain/services/chilean-ascenso-playoff-progression";
import { createAscensoWithPublishedSemifinals } from "../../test-utils/chilean-ascenso-fixtures";
import { InMemoryTournamentRepository } from "../services/in-memory-library";
import { simulateFixtures } from "./simulate-fixtures";
import { simulateChampionship } from "./simulate-championship";
import { updateMatchResult } from "./update-match-result";

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function repositoryWith(tournament: Tournament): InMemoryTournamentRepository {
  const repository = new InMemoryTournamentRepository();
  repository.save(tournament);
  return repository;
}

const semifinalIds = (tournament: Tournament) => tournament.matchdays
  .filter(({ phaseName }) => phaseName?.startsWith("Liguilla de Ascenso · Semifinal"))
  .flatMap(({ fixtures }) => fixtures.map(({ id, homeTeamId, awayTeamId }) => `${id}:${homeTeamId}-${awayTeamId}`));

describe("Liga de Ascenso: definición del título implícita en la Liguilla publicada", () => {
  const message = "La Liguilla publicada ya incluye a Equipo 02 en semifinales, así que Equipo 01 ganó la definición.";

  it("limits every simulated decider to the winner the published Liguilla implies, and says so", () => {
    const imported = createAscensoWithPublishedSemifinals();
    const decider = getChileanAscensoTitleDefinitionFixture(imported)!;
    for (let seed = 1; seed <= 40; seed += 1) {
      const { tournament, notices } = simulateFixtures(
        imported, [decider.id], "pendingOnly", repositoryWith(imported), seeded(seed));
      const simulated = getChileanAscensoTitleDefinitionFixture(tournament)!;
      expect(titleDefinitionResultWinner(simulated, simulated.result!)).toBe("team-01");
      expect(notices).toEqual([`${message} La simulación respetó ese resultado.`]);
      expect(semifinalIds(tournament)).toEqual(semifinalIds(imported));
    }
  });

  it("simulating the whole season keeps the imported semifinals and their results", () => {
    const imported = createAscensoWithPublishedSemifinals();
    const { tournament, notices } = simulateChampionship(imported, "pendingOnly", repositoryWith(imported), seeded(7));
    expect(getChileanAscensoTitleWinner(tournament)).toBe("team-01");
    expect(notices).toContain(`${message} La simulación respetó ese resultado.`);
    const semifinal = tournament.matchdays.flatMap(({ fixtures }) => fixtures)
      .find(({ id }) => id === "official-2026-63282");
    expect(semifinal).toMatchObject({ homeTeamId: "team-08", awayTeamId: "team-02", result: { homeGoals: 2, awayGoals: 3 } });
  });

  it("rejects a manual decider result against the published Liguilla and suggests Duplicar", () => {
    const imported = createAscensoWithPublishedSemifinals();
    const decider = getChileanAscensoTitleDefinitionFixture(imported)!;
    const repository = repositoryWith(imported);
    const loserWins = decider.homeTeamId === "team-02"
      ? { homeGoals: 1, awayGoals: 0 }
      : { homeGoals: 0, awayGoals: 1 };
    expect(() => updateMatchResult(imported, decider.id, loserWins, repository))
      .toThrow(`${message} Para probar otra historia, usa «Duplicar» con los resultados reiniciados.`);
    expect(repository.findAll().find(({ id }) => id === imported.id)).toEqual(imported);

    const winnerOnPenalties = decider.homeTeamId === "team-01"
      ? { homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 5, awayGoals: 4 } }
      : { homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 4, awayGoals: 5 } };
    const decided = updateMatchResult(imported, decider.id, winnerOnPenalties, repository);
    expect(getChileanAscensoTitleWinner(decided)).toBe("team-01");
    expect(semifinalIds(decided)).toEqual(semifinalIds(imported));
  });
});
