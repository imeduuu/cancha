import { describe, expect, it } from "vitest";
import type { OfficialLeagueSeason } from "../ports/official-league-source";
import { applyOfficialSourceSupplements, officialSourceSupplements, type OfficialSourceSupplement } from "./official-source-supplements";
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

  describe("official-result: a ruling closes a match the source leaves without a final result", () => {
    const ruling: OfficialSourceSupplement = {
      seasonId: "arg-primera-nacional-2026", season: 2026, phaseName: "Reducido · Primera fase", kind: "official-result",
      match: { id: "77", homeTeamName: "Local", awayTeamName: "Visitante", homeGoals: 3, awayGoals: 1, operationalStatus: "finished",
        schedule: { date: "2026-11-14" },
        sourceSupplement: { reference: "Boletín de prueba", documentUrl: "https://assets1.afa.com.ar/prueba.pdf" } },
    };
    const nacional = (matches: OfficialLeagueSeason["matchdays"][number]["matches"]): OfficialLeagueSeason => season({
      id: "arg-primera-nacional-2026", name: "Primera Nacional Argentina",
      matchdays: [
        { number: 1, phaseName: "Fase regular", matches: [{ id: "1", homeTeamName: "Local", awayTeamName: "Visitante", homeGoals: 0, awayGoals: 0 }] },
        { number: 1, phaseName: "Reducido · Primera fase", matches },
      ],
    });

    it("completes the published suspended match, keeping its id and schedule", () => {
      const suspended = { id: "77", homeTeamName: "Local", awayTeamName: "Visitante", operationalStatus: "suspended" as const,
        schedule: { date: "2026-11-14", time: "19:00" } };
      const supplemented = applyOfficialSourceSupplements(nacional([suspended]), [ruling]);
      expect(supplemented.matchdays).toHaveLength(2);
      expect(supplemented.matchdays[1].matches).toEqual([{ ...suspended, homeGoals: 3, awayGoals: 1, operationalStatus: "finished",
        sourceSupplement: ruling.match.sourceSupplement }]);
    });

    it("adds the match when the source drops it, and yields once the source publishes a final result", () => {
      const other = { id: "78", homeTeamName: "Visitante", awayTeamName: "Local", homeGoals: 1, awayGoals: 0 };
      const added = applyOfficialSourceSupplements(nacional([other]), [ruling]);
      expect(added.matchdays.at(-1)).toEqual({ number: 2, phaseName: "Reducido · Primera fase", matches: [ruling.match] });
      const published = nacional([{ id: "77", homeTeamName: "Local", awayTeamName: "Visitante", homeGoals: 3, awayGoals: 1, operationalStatus: "finished" }]);
      expect(applyOfficialSourceSupplements(published, [ruling])).toBe(published);
    });

    it("records the AFA rulings on the two unfinished Primera Nacional 2026 matches with their bulletins", () => {
      const rulings = officialSourceSupplements.filter(({ seasonId, kind }) => seasonId === "arg-primera-nacional-2026" && kind === "official-result");
      expect(rulings.map(({ phaseName, match }) => [phaseName, match.homeTeamName, match.awayTeamName, match.homeGoals, match.awayGoals])).toEqual([
        ["Fase regular", "Güemes", "Tristán Suárez", 1, 3],
        ["Reducido · Primera fase", "Deportivo Madryn", "Deportivo Maipú", 3, 1],
      ]);
      for (const { match } of rulings) expect(new URL(match.sourceSupplement.documentUrl).hostname).toBe("assets1.afa.com.ar");
    });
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
