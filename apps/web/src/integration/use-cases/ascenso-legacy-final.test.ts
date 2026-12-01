import { beforeEach, describe, expect, it } from "vitest";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { createTournamentArchive, parseTournamentArchive } from "@cancha/core/application/services/tournament-archive";
import { importTournamentArchive } from "@cancha/core/application/use-cases/import-tournament-archive";
import { simulateTournamentMatchday } from "@cancha/core/application/use-cases/simulate-tournament-selection";
import { getChileanAscensoPlayoffWinner } from "@cancha/core/domain/services/chilean-ascenso-playoff-progression";
import { createLegacyAscensoFinalTournament } from "@cancha/core/test-utils/chilean-ascenso-fixtures";
import { LocalStorageTournamentRepository } from "../../infrastructure/persistence/local-storage-tournament-repository";

const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
});

function seeded(seed: number) {
  let state = seed;
  return () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
}

const finalReturnLeg = (tournament: Tournament) => tournament.matchdays
  .find(({ phaseName }) => phaseName === "Liguilla de Ascenso · Final · Vuelta")!;

describe("Liguilla de Ascenso · final saved with the former rule (localStorage)", () => {
  it("loads from localStorage without recovery, keeps the score and leaves the final pending", () => {
    const legacy = createLegacyAscensoFinalTournament();
    storage.set("cancha.tournaments", JSON.stringify([legacy]));

    const loaded = new LocalStorageTournamentRepository(false).findAll();
    expect(loaded).toHaveLength(1);
    expect(finalReturnLeg(loaded[0]).fixtures[0].result).toEqual({ homeGoals: 1, awayGoals: 0 });
    expect(getChileanAscensoPlayoffWinner(loaded[0])).toBeUndefined();
    expect(storage.has("cancha.recovery")).toBe(false);
  });

  it("imports it from a v7 archive and simulates the final again", () => {
    const legacy = createLegacyAscensoFinalTournament();
    const repository = new LocalStorageTournamentRepository(false);
    const archive = JSON.stringify(createTournamentArchive(legacy));
    const imported = importTournamentArchive(parseTournamentArchive(archive), "add", repository);
    expect(imported).not.toBeNull();

    const loaded = repository.findAll()[0];
    const index = loaded.matchdays.indexOf(finalReturnLeg(loaded));
    const { tournament } = simulateTournamentMatchday(loaded, index, "overwrite", repository, seeded(11));
    expect(finalReturnLeg(tournament).fixtures[0].knockoutResolution)
      .toBe("aggregate-then-extra-time-then-penalties");
    expect(getChileanAscensoPlayoffWinner(tournament)).toBeDefined();
    expect(new LocalStorageTournamentRepository(false).findAll()[0]).toEqual(tournament);
  });
});
