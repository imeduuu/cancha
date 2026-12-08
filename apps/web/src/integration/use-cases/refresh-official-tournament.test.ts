import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { importOfficialSeason } from "@cancha/core/application/use-cases/import-official-tournament";
import { applyOfficialRefresh, previewOfficialRefresh } from "@cancha/core/application/use-cases/refresh-official-tournament";
import { updateMatchResult } from "@cancha/core/application/use-cases/update-match-result";
import { officialRefreshTarget } from "@cancha/core/application/services/official-refresh-target";
import { InMemoryTournamentRepository } from "@cancha/core/application/services/in-memory-library";
import { EspnSouthAmericanLeagueSource } from "../../infrastructure/external-services/espn-south-american-league-source";
import { LocalStorageTournamentRepository } from "../../infrastructure/persistence/local-storage-tournament-repository";
import { deriveEarlierEspnReading } from "../../test-utils/fixtures/live/derive-earlier-reading";
// Real capture of 2026-12-05 (later version); the earlier version is derived from it (README.md).
import serieBSample from "../../test-utils/fixtures/live/espn-serie-b-2026.json";

type Sample = { events: { id: string; date: string; competitions: { leg?: unknown }[] }[] };
const later = serieBSample as unknown as Sample;
const cutoff = "2026-10-15T00:00:00Z";
const postponed = later.events
  .filter(event => event.competitions[0]?.leg === undefined && Date.parse(event.date) >= Date.parse(cutoff))
  .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))[0]!;
// Two hours earlier on the same day: the later capture shows it rescheduled.
const earlierKickoff = new Date(Date.parse(postponed.date) - 2 * 3600_000).toISOString().replace(":00.000Z", "Z");
const earlier = deriveEarlierEspnReading(later, { cutoff, earlierKickoffs: { [postponed.id]: earlierKickoff } });
const playoffIds = later.events.filter(event => event.competitions[0]?.leg !== undefined).map(event => `official-2026-${event.id}`);

async function read(sample: Sample) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ events: sample.events }), { status: 200 })));
  return new EspnSouthAmericanLeagueSource().fetchSeason("brasil-serie-b");
}

const fixtures = (tournament: Tournament) => tournament.matchdays.flatMap(day => day.fixtures);
const now = () => new Date("2026-12-06T12:00:00Z");

let repository: LocalStorageTournamentRepository;
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  repository = new LocalStorageTournamentRepository(false);
});
afterEach(() => vi.unstubAllGlobals());

describe("Actualizar con resultados oficiales (Série B, dos lecturas de ESPN)", () => {
  it("reviews and applies the later reading; a local edit the published playoffs contradict must be replaced", async () => {
    const first = importOfficialSeason(await read(earlier), repository, () => new Date("2026-10-15T12:00:00Z"), {}, "brasil-serie-b");
    expect(officialRefreshTarget(first)).toEqual({ league: "brasil-serie-b", competitionId: "brasileirao-serie-b" });
    expect(fixtures(first).filter(f => f.result)).toHaveLength(fixtures(first).length - later.events.filter(e =>
      e.competitions[0]?.leg === undefined && Date.parse(e.date) >= Date.parse(cutoff)).length);

    const editedId = `official-2026-${postponed.id}`;
    updateMatchResult(first, editedId, { homeGoals: 9, awayGoals: 0 }, repository);
    const stored = repository.findAll()[0]!;
    const secondReading = await read(later);

    const preview = previewOfficialRefresh(stored.id, secondReading, repository, now);
    expect(repository.findAll()[0]).toEqual(stored);
    expect(preview.newFixtures.map(f => f.fixtureId).sort()).toEqual([...playoffIds].sort());
    expect(preview.conflicts).toEqual([expect.objectContaining({ fixtureId: editedId, origin: "edited",
      stored: { homeGoals: 9, awayGoals: 0 } })]);
    expect(preview.rescheduled.map(f => f.fixtureId)).toEqual([editedId]);
    expect(preview.newResults.length).toBe(fixtures(stored).filter(f => !f.result).length);
    expect(preview.removed).toEqual([]);

    // The published promotion rounds only fit the official table, so the edit cannot be kept.
    expect(preview.conflictsMustBeReplaced).toContain("Falta el resultado oficial");
    const beforeApply = JSON.stringify([repository.findAll(), repository.findActivity()]);
    expect(() => applyOfficialRefresh(stored.id, secondReading, repository,
      { expectedBasis: preview.basis, replaceConflicts: false }, now)).toThrow("reemplazar los resultados propios");
    expect(JSON.stringify([repository.findAll(), repository.findActivity()])).toBe(beforeApply);

    // Replacing the conflict leaves the same results as importing the later reading from scratch.
    applyOfficialRefresh(stored.id, secondReading, repository, { expectedBasis: preview.basis, replaceConflicts: true }, now);
    const fresh = importOfficialSeason(secondReading, new InMemoryTournamentRepository(), now, {}, "brasil-serie-b");
    const results = (tournament: Tournament) => Object.fromEntries(fixtures(tournament).map(f => [f.id, f.result ?? null]));
    expect(results(repository.findAll()[0]!)).toEqual(results(fresh));
    expect(repository.findActivity().filter(e => (e.after as { mode?: string } | undefined)?.mode === "official-refresh"))
      .toHaveLength(1);
  });

  it("does not touch the library when the source fails", async () => {
    importOfficialSeason(await read(earlier), repository, now, {}, "brasil-serie-b");
    const before = JSON.stringify([repository.findAll(), repository.findActivity()]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Service Unavailable", { status: 503 })));
    await expect(new EspnSouthAmericanLeagueSource().fetchSeason("brasil-serie-b")).rejects.toThrow();
    expect(JSON.stringify([repository.findAll(), repository.findActivity()])).toBe(before);
  });
});
