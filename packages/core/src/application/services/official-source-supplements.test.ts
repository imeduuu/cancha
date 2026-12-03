import { describe, expect, it } from "vitest";
import type { OfficialLeagueSeason } from "../ports/official-league-source";
import { applyOfficialSourceSupplements, officialSourceSupplements } from "./official-source-supplements";
import { createTournamentArchive, parseTournamentArchive } from "./tournament-archive";
import { createAscensoWithPublishedSemifinals } from "../../test-utils/chilean-ascenso-fixtures";

const season = (overrides: Partial<OfficialLeagueSeason> = {}): OfficialLeagueSeason => ({
  id: "anfp-liga-de-ascenso-2026",
  name: "Liga de Ascenso",
  season: 2026,
  sourceUrl: "https://www.campeonatochileno.cl/competition/campeonato-de-ascenso-caixun-2026/",
  matchdays: [{ number: 1, matches: [
    { id: "1", homeTeamName: "Cobreloa", awayTeamName: "San Luis", homeGoals: 1, awayGoals: 1 },
  ] }],
  ...overrides,
});

describe("applyOfficialSourceSupplements", () => {
  it("adds the documented Primera B 2026 title decider the fixture omits", () => {
    const supplemented = applyOfficialSourceSupplements(season());
    const decider = supplemented.matchdays.at(-1)!;
    expect(decider).toMatchObject({ number: 2, phaseName: "Definición del título" });
    expect(decider.matches).toEqual([{
      id: "complemento-definicion-titulo",
      homeTeamName: "Cobreloa",
      awayTeamName: "San Luis",
      homeGoals: 0,
      awayGoals: 0,
      penalties: { homeGoals: 5, awayGoals: 4 },
      knockoutResolution: "penalties",
      operationalStatus: "finished",
      schedule: { date: "2026-11-21", venue: "Estadio Santa Laura Universidad SEK" },
      sourceSupplement: {
        reference: "Campeonato Chileno: Cobreloa es el campeón de la Liga de Ascenso Caixun 2026 (21-11-2026)",
        documentUrl: "https://www.campeonatochileno.cl/?p=63194",
      },
    }]);
  });

  it("yields to the source once it publishes the phase, and ignores other seasons or missing clubs", () => {
    const published = season({ matchdays: [...season().matchdays, { number: 9, phaseName: "Definición del título", matches: [
      { id: "2", homeTeamName: "Cobreloa", awayTeamName: "San Luis" },
    ] }] });
    expect(applyOfficialSourceSupplements(published)).toBe(published);
    const other = season({ id: "anfp-liga-primera-2026" });
    expect(applyOfficialSourceSupplements(other)).toBe(other);
    const without = season({ matchdays: [{ number: 1, matches: [
      { id: "1", homeTeamName: "Cobreloa", awayTeamName: "Magallanes" },
    ] }] });
    expect(applyOfficialSourceSupplements(without)).toBe(without);
  });

  it("only lists https publications", () => {
    for (const { match } of officialSourceSupplements) {
      expect(new URL(match.sourceSupplement.documentUrl).protocol).toBe("https:");
    }
  });

  it("keeps the documented reference through a JSON v7 archive and rejects a non-https one", () => {
    const tournament = createAscensoWithPublishedSemifinals();
    const decider = tournament.matchdays.find(({ phaseName }) => phaseName === "Definición del título")!;
    const supplement = { reference: "Nota oficial", documentUrl: "https://www.campeonatochileno.cl/?p=63194" };
    const marked = { ...tournament, matchdays: tournament.matchdays.map(day => day === decider
      ? { ...day, fixtures: [{ ...day.fixtures[0], sourceSupplement: supplement }] } : day) };
    const restored = parseTournamentArchive(JSON.stringify(createTournamentArchive(marked)));
    const restoredDecider = restored.matchdays.find(({ phaseName }) => phaseName === "Definición del título")!;
    expect(restoredDecider.fixtures[0].sourceSupplement).toEqual(supplement);

    const insecure = JSON.parse(JSON.stringify(createTournamentArchive(marked)).replace("https://www.campeonatochileno.cl/?p=63194", "http://x.test"));
    expect(() => parseTournamentArchive(JSON.stringify(insecure))).toThrow();
  });
});
