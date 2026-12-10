import { describe, expect, it } from "vitest";
import type { Fixture, MatchEvent, Tournament } from "../entities/tournament";
import { applyCompetitionRulesConfiguration } from "./competition-rules";
import { leaguePhaseStandings } from "./league-phase";
import { calculateStandings, calculateStandingsWithResolution } from "./standings";
import { fixtureDisciplinaryPoints, isUefaChampionsLeague } from "./uefa-champions-rules";

/**
 * Art. 18.01 (UEFA Champions League 2026/27). En cada caso «Zeta» y «Alfa» empatan en puntos
 * y en todos los criterios anteriores; el criterio probado pone a Zeta primero, al revés que
 * el orden alfabético.
 */
const phaseName = "Champions League · Fase liga";
const teamNames = ["Zeta", "Alfa", "Equis", "Ye", "Zeda", "Doble", "Uve", "Ute"];
const teamIds = ["z", "a", "x", "y", "zd", "w", "v", "u"];

function fixture(id: string, home: string, away: string, homeGoals: number, awayGoals: number,
  events: readonly MatchEvent[] = []): Fixture {
  return {
    id, homeTeamId: home, awayTeamId: away,
    result: { homeGoals, awayGoals },
    events, eventsCoverage: "complete",
  };
}

function ucl(fixtures: readonly Fixture[], overrides: Partial<Tournament> = {}): Tournament {
  return applyCompetitionRulesConfiguration({
    id: "uefa-champions-league-2026-27",
    competitionId: "uefa-champions-league",
    name: "UEFA Champions League 2026/27",
    season: 2026,
    seasonEndYear: 2027,
    format: "staged",
    competitionType: "cup",
    legs: 1,
    tieBreakers: ["goalDifference", "goalsFor"],
    createdAt: "2026-12-04T12:00:00.000Z",
    teams: teamIds.map((id, index) => ({ id, name: teamNames[index] })),
    matchdays: [{ number: 1, leg: 1, phaseName, fixtures: [...fixtures] }],
    ...overrides,
  });
}

const order = (tournament: Tournament) => calculateStandings(tournament).map((row) => row.teamId);
const before = (tournament: Tournament, first: string, second: string) => {
  const ids = order(tournament);
  return ids.indexOf(first) < ids.indexOf(second);
};
const tiesWith = (tournament: Tournament, teamId: string) => calculateStandingsWithResolution(tournament)
  .unresolvedTies.filter((tie) => tie.teams.some((row) => row.teamId === teamId));

/** Zeta gana 1-0 a Equis y pierde 0-1 con Ye; Alfa gana 1-0 a Zeda y pierde 0-1 con Doble (todo simétrico). */
function mirrored(zetaEvents: readonly MatchEvent[] = [], alfaEvents: readonly MatchEvent[] = []): Fixture[] {
  return [
    fixture("z-x", "z", "x", 1, 0, zetaEvents),
    fixture("y-z", "y", "z", 1, 0),
    fixture("a-zd", "a", "zd", 1, 0, alfaEvents),
    fixture("w-a", "w", "a", 1, 0),
  ];
}

const card = (id: string, teamId: string, type: MatchEvent["type"], playerName: string,
  redCardReason?: MatchEvent["redCardReason"]): MatchEvent => ({
  id, teamId, type, playerName, minute: 50, ...(redCardReason ? { redCardReason } : {}),
});

describe("UEFA Champions League tie-breakers (Art. 18.01)", () => {
  it("recognises the competition by identity, not by the year", () => {
    expect(isUefaChampionsLeague({ id: "uefa-champions-league-2026-27", season: 2026 })).toBe(true);
    expect(isUefaChampionsLeague({ id: "copia", competitionId: "uefa-champions-league", season: 2027 })).toBe(true);
    expect(isUefaChampionsLeague({ id: "uefa-champions-league-2025-26", season: 2025 })).toBe(false);
    expect(isUefaChampionsLeague({ id: "liga-2026", competitionId: "liga", season: 2026 })).toBe(false);
  });

  it("criterion 3: more away goals (now applied in this competition)", () => {
    // Zeta gana 2-1 de visita y pierde 0-1 de local; Alfa gana 2-1 y pierde 0-1, ambos de local.
    const tournament = ucl([
      fixture("x-z", "x", "z", 1, 2),
      fixture("z-y", "z", "y", 0, 1),
      fixture("a-zd", "a", "zd", 2, 1),
      fixture("a-w", "a", "w", 0, 1),
    ]);
    expect(before(tournament, "z", "a")).toBe(true);
    expect(tiesWith(tournament, "z")).toEqual([]);
  });

  it("criterion 5: more away wins", () => {
    // Zeta gana 1-0 de visita y pierde 1-2 de local; Alfa gana 1-0 de local y pierde 1-2 de visita.
    const tournament = ucl([
      fixture("x-z", "x", "z", 0, 1),
      fixture("z-y", "z", "y", 1, 2),
      fixture("a-zd", "a", "zd", 1, 0),
      fixture("w-a", "w", "a", 2, 1),
    ]);
    expect(before(tournament, "z", "a")).toBe(true);
    expect(tiesWith(tournament, "z")).toEqual([]);
  });

  it("criterion 6: more points collected by the opponents faced", () => {
    // Equis (rival de Zeta) gana además 2-0 a Uve; Zeda (rival de Alfa) no suma.
    const tournament = ucl([...mirrored(), fixture("x-v", "x", "v", 2, 0)]);
    expect(before(tournament, "z", "a")).toBe(true);
    expect(tiesWith(tournament, "z")).toEqual([]);
  });

  it("criterion 7: better goal difference of the opponents faced", () => {
    // Equis y Zeda suman 3 puntos cada uno, pero Equis con más diferencia.
    const tournament = ucl([...mirrored(), fixture("x-v", "x", "v", 3, 0), fixture("zd-u", "zd", "u", 1, 0)]);
    expect(before(tournament, "z", "a")).toBe(true);
    expect(tiesWith(tournament, "z")).toEqual([]);
  });

  it("criterion 8: more goals scored by the opponents faced", () => {
    // Mismos puntos y diferencia (0) de Equis y Zeda; Equis marcó más.
    const tournament = ucl([...mirrored(), fixture("x-v", "x", "v", 3, 2), fixture("zd-u", "zd", "u", 1, 0)]);
    expect(before(tournament, "z", "a")).toBe(true);
    expect(tiesWith(tournament, "z")).toEqual([]);
  });

  it("criterion 9: fewer disciplinary points (yellow 1, direct red 3)", () => {
    const tournament = ucl(mirrored(
      [card("z1", "z", "yellow-card", "Zeta Uno")],
      [card("a1", "a", "red-card", "Alfa Uno", "direct")],
    ));
    expect(before(tournament, "z", "a")).toBe(true);
    expect(tiesWith(tournament, "z")).toEqual([]);
  });

  it("criterion 9: an expulsion for two yellow cards is worth 3 in total, not 3 plus the yellows", () => {
    const tournament = ucl(mirrored(
      [card("z1", "z", "yellow-card", "Zeta Uno"), card("z2", "z", "red-card", "Zeta Uno", "second-yellow")],
      [1, 2, 3, 4].map((n) => card(`a${n}`, "a", "yellow-card", `Alfa ${n}`)),
    ));
    expect(before(tournament, "z", "a")).toBe(true);
    expect(tiesWith(tournament, "z")).toEqual([]);
  });

  it("criterion 9 stays unresolved when a match of a tied team has no complete card data", () => {
    const fixtures = mirrored([card("z1", "z", "yellow-card", "Zeta Uno")]);
    const tournament = ucl(fixtures.map((item) => item.id === "y-z" ? { ...item, eventsCoverage: "unverified" } : item));
    const [tie] = tiesWith(tournament, "z");

    expect(tie).toMatchObject({ criterion: "disciplinaryPoints", fixtureIds: ["y-z"] });
    expect(tie.reason).toBe("No se puede desempatar por puntos disciplinarios: faltan los datos de tarjetas de 1 partido.");
    expect(tie.teams.map((row) => row.teamId).sort()).toEqual(["a", "z"]);
  });

  it("a yellow and a direct red to the same player (3 or 4: the article is silent) keeps the tie open only if it matters", () => {
    const zeta = [card("z1", "z", "yellow-card", "Zeta Uno"), card("z2", "z", "red-card", "Zeta Uno", "direct")];
    const open = ucl(mirrored(zeta, [1, 2, 3, 4].map((n) => card(`a${n}`, "a", "yellow-card", `Alfa ${n}`))));
    const [tie] = tiesWith(open, "z");
    expect(tie).toMatchObject({ criterion: "disciplinaryPoints", fixtureIds: ["z-x"] });
    expect(tie.reason).toMatch(/3 o 4 puntos/);

    const decided = ucl(mirrored(zeta, [1, 2, 3, 4, 5].map((n) => card(`a${n}`, "a", "yellow-card", `Alfa ${n}`))));
    expect(before(decided, "z", "a")).toBe(true);
    expect(tiesWith(decided, "z")).toEqual([]);
  });

  it("a red card without reason counts 3 alone, and 3 or 4 after a yellow to the same player", () => {
    const alone = ucl(mirrored(
      [card("z1", "z", "red-card", "Zeta Uno")],
      [1, 2, 3, 4].map((n) => card(`a${n}`, "a", "yellow-card", `Alfa ${n}`)),
    ));
    expect(before(alone, "z", "a")).toBe(true);
    expect(tiesWith(alone, "z")).toEqual([]);

    const afterYellow = ucl(mirrored(
      [card("z1", "z", "yellow-card", "Zeta Uno"), card("z2", "z", "red-card", "Zeta Uno")],
      [1, 2, 3, 4].map((n) => card(`a${n}`, "a", "yellow-card", `Alfa ${n}`)),
    ));
    expect(tiesWith(afterYellow, "z")[0]).toMatchObject({ criterion: "disciplinaryPoints" });
  });

  it("counts the points per person and per match", () => {
    expect(fixtureDisciplinaryPoints({ events: [
      card("1", "z", "yellow-card", "Uno"),
      card("2", "z", "red-card", "Uno", "second-yellow"),
      card("3", "z", "yellow-card", "Dos"),
      card("4", "a", "red-card", "Tres", "direct"),
      { ...card("5", "a", "goal", "Tres") },
    ] })).toEqual({
      minimum: new Map([["z", 4], ["a", 3]]),
      maximum: new Map([["z", 4], ["a", 3]]),
    });
  });

  it("criterion 10 (club coefficient) is not computed: the tie stays open for the official decision", () => {
    const tournament = ucl(mirrored());
    const [tie] = tiesWith(tournament, "z");

    expect(tie).toMatchObject({ criterion: "configured-criteria" });
    expect(tie.reason).toMatch(/coeficiente de club/);
    expect(tie.teams.map((row) => row.teamId).sort()).toEqual(["a", "z"]);
  });

  it("while the phase is played the table is provisional and still uses every criterion (no cut after criterion 5)", () => {
    const tournament = ucl([...mirrored(), fixture("x-v", "x", "v", 2, 0)], {
      leaguePhase: {
        schemaVersion: 1, phaseName, matchesPerTeam: 2, homeMatchesPerTeam: 1,
        bands: [{ from: 1, to: 4, outcome: "next-round" }, { from: 5, outcome: "eliminated" }],
      },
    });
    const table = leaguePhaseStandings(tournament);
    const ids = table?.rows.map((row) => row.standing.teamId) ?? [];

    expect(table?.final).toBe(false);
    expect(ids.indexOf("z")).toBeLessThan(ids.indexOf("a"));
    expect(table?.unresolvedTies.filter((tie) => tie.teams.some((row) => row.teamId === "z"))).toEqual([]);
  });

  it("other competitions ignore these regulation-only criteria", () => {
    const tournament = ucl([...mirrored(), fixture("x-v", "x", "v", 2, 0)], {
      id: "liga-2026", competitionId: "liga", competitionRules: undefined,
      tieBreakers: ["goalDifference", "goalsFor", "opponentsPoints", "disciplinaryPoints"],
    });
    const [tie] = tiesWith(tournament, "z");

    expect(tie).toMatchObject({ criterion: "configured-criteria" });
    expect(tie.reason).toBe("Los criterios deportivos configurados no separan a estos equipos.");
  });
});
