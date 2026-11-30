import { describe, expect, it } from "vitest";
import { InMemoryTournamentRepository } from "../services/in-memory-library";
import { createSampleTournament, samplePlayedMatchdays, sampleTournamentInput } from "./create-sample-tournament";

describe("createSampleTournament", () => {
  it("crea la liga de ejemplo, juega sus primeras fechas y deja el resto pendiente", () => {
    const repository = new InMemoryTournamentRepository();
    const tournament = createSampleTournament(repository, () => 0.37, () => new Date("2026-03-01T12:00:00.000Z"));

    expect(tournament.name).toBe(sampleTournamentInput.name);
    expect(tournament.teams.map(({ name }) => name)).toEqual(sampleTournamentInput.teamNames);
    tournament.matchdays.forEach((matchday, index) => {
      const played = matchday.fixtures.every(({ result }) => result);
      const pending = matchday.fixtures.every(({ result }) => !result);
      expect(index < samplePlayedMatchdays ? played : pending).toBe(true);
    });
    expect(repository.findAll()).toEqual([tournament]);
    expect(repository.findActivity().filter(({ tournamentId }) => tournamentId === tournament.id))
      .toHaveLength(samplePlayedMatchdays + 1);
  });

  it("no pisa un torneo existente creado en el mismo instante", () => {
    const repository = new InMemoryTournamentRepository();
    const now = () => new Date("2026-03-01T12:00:00.000Z");
    const first = createSampleTournament(repository, () => 0.5, now);
    const second = createSampleTournament(repository, () => 0.5, now);

    expect(second.id).not.toBe(first.id);
    expect(repository.findAll()).toHaveLength(2);
  });
});
