import { describe, expect, it } from "vitest";
import { DomainError } from "../../domain/domain-error";
import type { Tournament } from "../../domain/entities/tournament";
import { divisionFixture } from "../../domain/services/second-division-test-fixtures";
import type { OfficialLeagueSeason, OfficialMatchday } from "../ports/official-league-source";
import { importOfficialSeason } from "./import-official-tournament";

// Synthetic Série B: lower index wins every match, so the table is Test Club 0, 1, 2…
const base = divisionFixture("brasil");
const name = (id: string) => base.teams.find(team => team.id === id)!.name;

function regularSeason(): OfficialMatchday[] {
  return base.matchdays.map(day => ({
    number: day.number,
    phaseName: "Fase regular",
    matches: day.fixtures.map(fixture => ({
      id: fixture.id, homeTeamName: name(fixture.homeTeamId), awayTeamName: name(fixture.awayTeamId),
      homeGoals: fixture.result!.homeGoals, awayGoals: fixture.result!.awayGoals, operationalStatus: "finished" as const,
    })),
  }));
}

// 3.º–6.º and 4.º–5.º; the better placed club hosts the second leg.
const firstLegs: OfficialMatchday = { number: 1, phaseName: "Playoffs de ascenso · Ida", matches: [
  { id: "po-1", homeTeamName: "Test Club 5", awayTeamName: "Test Club 2", homeGoals: 0, awayGoals: 1, operationalStatus: "finished" },
  { id: "po-2", homeTeamName: "Test Club 4", awayTeamName: "Test Club 3", operationalStatus: "scheduled" },
] };

const season = (matchdays: readonly OfficialMatchday[]): OfficialLeagueSeason => ({
  id: "brasileirao-serie-b-2026", name: "Campeonato Brasileiro Série B", season: 2026,
  sourceUrl: "https://www.espn.com/soccer/fixtures/_/league/bra.2", sourceName: "ESPN (proveedor externo, API pública)",
  format: "staged", competitionType: "league", coverage: "unknown",
  teams: base.teams.map(team => ({ name: team.name })), matchdays,
});

function repository() {
  let saved: Tournament[] = [];
  return {
    findAll: () => saved,
    save: (tournament: Tournament) => { saved = [tournament]; },
    saveWithActivity: (tournament: Tournament) => { saved = [tournament]; },
    recordActivity: () => undefined,
    findActivity: () => [],
  };
}

function importing(matchdays: readonly OfficialMatchday[]) {
  return () => importOfficialSeason(season(matchdays), repository(), () => new Date("2026-12-04T12:00:00Z"), {}, "brasil-serie-b");
}

function rejection(matchdays: readonly OfficialMatchday[]): DomainError {
  try { importing(matchdays)(); } catch (error) { return error as DomainError; }
  throw new Error("La importación debía rechazarse.");
}

describe("importing published second-division promotion phases", () => {
  it("keeps the published fixtures where the regulation places them", () => {
    const imported = importing([...regularSeason(), firstLegs])();
    const ida = imported.matchdays.find(day => day.phaseName === "Playoffs de ascenso · Ida")!;
    expect(ida.fixtures.map(fixture => fixture.id)).toEqual(["official-2026-po-1", "official-2026-po-2"]);
    expect(ida.fixtures[0]).toMatchObject({ calendarProvenance: "official-import", result: { homeGoals: 0, awayGoals: 1 } });
    expect(imported.matchdays.find(day => day.phaseName === "Playoffs de ascenso · Vuelta")!.fixtures).toHaveLength(2);
  });

  it("rejects a published crossing the table does not produce, without technical ids in the message", () => {
    const swapped = { ...firstLegs, matches: [
      { ...firstLegs.matches[0], homeTeamName: "Test Club 2", awayTeamName: "Test Club 5" }, firstLegs.matches[1],
    ] };
    const error = rejection([...regularSeason(), swapped]);
    expect(error).toBeInstanceOf(DomainError);
    expect(error.message).toContain("los cruces que publicó ESPN para «Playoffs de ascenso · Ida» no coinciden con los que fija el reglamento");
    expect(error.message).toContain("No se importaron datos parciales");
    expect(error.message).not.toContain("po-1");
    expect(error.technicalDetail).toBe("Playoffs de ascenso · Ida: Test Club 2 – Test Club 5 (partido po-1 en la fuente)");
  });

  it("names the regular-phase match whose result is missing instead of dropping the published phase", () => {
    const regular = regularSeason();
    const [dropped, ...rest] = regular[0].matches;
    const error = rejection([{ ...regular[0], matches: rest }, ...regular.slice(1), firstLegs]);
    expect(error.message).toContain("la fase regular está incompleta");
    expect(error.message).toContain(`Falta el resultado oficial de ${dropped.homeTeamName} – ${dropped.awayTeamName}.`);
  });

  it("names a published regular-phase match that has no final result", () => {
    const regular = regularSeason();
    const suspended = { ...regular[0].matches[0], homeGoals: undefined, awayGoals: undefined, operationalStatus: "suspended" as const };
    const error = rejection([{ ...regular[0], matches: [suspended, ...regular[0].matches.slice(1)] }, ...regular.slice(1), firstLegs]);
    expect(error.message).toContain(`Falta el resultado oficial de ${suspended.homeTeamName} – ${suspended.awayTeamName}.`);
  });
});
