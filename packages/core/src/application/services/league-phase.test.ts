import { describe, expect, it } from "vitest";
import type { LeaguePhase } from "../../domain/entities/league-phase";
import type { Matchday, Tournament } from "../../domain/entities/tournament";
import {
  isLeaguePhase,
  leaguePhaseStandings,
  validateLeaguePhaseSchedule,
} from "../../domain/services/league-phase";
import { calculateStandings } from "../../domain/services/standings";
import { validateTournamentIntegrity } from "../../domain/services/tournament-integrity";
import {
  uefaLeaguePhase,
  uefaLeaguePhaseName,
  uefaLeaguePhaseTournament,
  uefaTeamId,
} from "../../test-utils/uefa-league-phase-fixtures";
import { createTournamentArchive, parseTournamentArchive } from "./tournament-archive";

// Vive en application porque las pruebas de domain no pueden importar test-utils.

function withMatchdays(tournament: Tournament, update: (matchdays: Matchday[]) => Matchday[]): Tournament {
  return { ...tournament, matchdays: update(tournament.matchdays.map((matchday) => ({ ...matchday, fixtures: [...matchday.fixtures] }))) };
}

describe("fixtures de la fase liga de la Champions", () => {
  it("tienen 36 equipos, 8 fechas de 18 partidos y 4 de local y 4 de visita por equipo", () => {
    const tournament = uefaLeaguePhaseTournament();
    const fixtures = tournament.matchdays.flatMap((matchday) => matchday.fixtures);

    expect(tournament.teams).toHaveLength(36);
    expect(tournament.matchdays.map((matchday) => matchday.fixtures.length)).toEqual(Array(8).fill(18));
    expect(fixtures).toHaveLength(144);
    expect(new Set(fixtures.map(({ homeTeamId, awayTeamId }) => [homeTeamId, awayTeamId].sort().join("|"))).size).toBe(144);
    for (const team of tournament.teams) {
      expect(fixtures.filter((fixture) => fixture.homeTeamId === team.id)).toHaveLength(4);
      expect(fixtures.filter((fixture) => fixture.awayTeamId === team.id)).toHaveLength(4);
    }
    expect(validateTournamentIntegrity(tournament)).toEqual([]);
    expect(validateTournamentIntegrity(uefaLeaguePhaseTournament({ playedMatchdays: 8 }))).toEqual([]);
  });
});

describe("validateLeaguePhaseSchedule", () => {
  it("no revisa torneos sin fase liga", () => {
    const { leaguePhase: _ignored, ...tournament } = uefaLeaguePhaseTournament();
    expect(validateLeaguePhaseSchedule(tournament)).toEqual([]);
  });

  it("acepta un calendario parcial mientras no esté marcado como completo", () => {
    const tournament = uefaLeaguePhaseTournament({ publishedMatchdays: 6 });

    expect(tournament.importCoverage).toBe("partial");
    expect(validateLeaguePhaseSchedule(tournament)).toEqual([]);
  });

  it("exige 144 partidos con 36 equipos cuando el calendario está completo", () => {
    const tournament = { ...uefaLeaguePhaseTournament({ publishedMatchdays: 7 }), importCoverage: "complete" as const };

    expect(validateTournamentIntegrity(tournament))
      .toContain("Fase liga: el calendario completo debe tener 144 partidos y tiene 126.");
  });

  it("rechaza un equipo con más de 8 partidos o más de 4 de local", () => {
    const base = uefaLeaguePhaseTournament();
    // Fecha 9 de la fase liga: Club 01 recibe a Club 18 (cruce nuevo), su quinto partido de local y noveno en total.
    const tournament = withMatchdays(base, (matchdays) => [...matchdays, {
      number: 9,
      leg: 1,
      phaseName: uefaLeaguePhaseName,
      fixtures: [{ id: "extra", homeTeamId: uefaTeamId(0), awayTeamId: uefaTeamId(17) }],
    }]);
    const issues = validateLeaguePhaseSchedule(tournament);

    expect(issues).toContain('Fase liga: "Club europeo 01" tiene 9 partidos; el máximo es 8.');
    expect(issues).toContain('Fase liga: "Club europeo 01" juega 5 partidos de local; el máximo es 4.');
    expect(issues).toContain('Fase liga: "Club europeo 18" tiene 9 partidos; el máximo es 8.');
    expect(issues).toContain('Fase liga: "Club europeo 18" juega 5 partidos de visita; el máximo es 4.');
    expect(issues).toContain("Fase liga: el calendario completo debe tener 144 partidos y tiene 145.");
  });

  it("rechaza un cruce repetido aunque cambie la localía", () => {
    const base = uefaLeaguePhaseTournament({ publishedMatchdays: 7 });
    const tournament = withMatchdays(base, (matchdays) => [...matchdays, {
      number: 8,
      leg: 1,
      phaseName: uefaLeaguePhaseName,
      // Club 02 ya recibió a Club 03 en la fecha 2.
      fixtures: [{ id: "rematch", homeTeamId: uefaTeamId(2), awayTeamId: uefaTeamId(1) }],
    }]);

    expect(validateTournamentIntegrity(tournament)).toContain(
      'Fase liga, fechas 2, 8: el cruce entre "Club europeo 02" y "Club europeo 03" se repite; cada pareja se enfrenta una sola vez.',
    );
  });

  it("no cuenta los partidos de otras fases", () => {
    const base = uefaLeaguePhaseTournament();
    const tournament = withMatchdays(base, (matchdays) => [...matchdays, {
      number: 1,
      leg: 1,
      phaseName: "Champions League · Play-off · Ida",
      fixtures: [{ id: "po-1", homeTeamId: uefaTeamId(23), awayTeamId: uefaTeamId(8) }],
    }]);

    expect(validateLeaguePhaseSchedule(tournament)).toEqual([]);
  });

  it("rechaza tramos con huecos, solapados o que no cubren la tabla", () => {
    const tournament = uefaLeaguePhaseTournament();
    const issuesFor = (bands: LeaguePhase["bands"]) =>
      validateLeaguePhaseSchedule({ ...tournament, leaguePhase: { ...uefaLeaguePhase, bands } });

    expect(issuesFor([{ from: 1, to: 8, outcome: "next-round" }, { from: 10, outcome: "playoff" }]))
      .toEqual(["Fase liga, tramo 2: debe empezar en el puesto 9."]);
    expect(issuesFor([{ from: 1, outcome: "next-round" }, { from: 9, outcome: "eliminated" }]))
      .toEqual(["Fase liga, tramo 1: sólo el último tramo puede llegar hasta el final."]);
    expect(issuesFor([{ from: 1, to: 8, outcome: "next-round" }, { from: 9, to: 24, outcome: "playoff" }]))
      .toEqual(["Fase liga: los tramos no cubren los puestos 25 a 36."]);
    expect(issuesFor([{ from: 1, to: 40, outcome: "next-round" }]))
      .toEqual(["Fase liga, tramo 1: no puede superar los 36 equipos."]);
  });

  it("rechaza datos con otra forma y una fase liga fuera de una competición por etapas", () => {
    const tournament = uefaLeaguePhaseTournament();
    const malformed = [
      { ...uefaLeaguePhase, schemaVersion: 2 },
      { ...uefaLeaguePhase, phaseName: " " },
      { ...uefaLeaguePhase, homeMatchesPerTeam: 9 },
      { ...uefaLeaguePhase, bands: [] },
      { ...uefaLeaguePhase, bands: [{ from: 1, outcome: "champion" }] },
    ];

    for (const leaguePhase of malformed) {
      expect(isLeaguePhase(leaguePhase)).toBe(false);
      expect(validateTournamentIntegrity({ ...tournament, leaguePhase } as unknown as Tournament))
        .toContain("Fase liga: los datos no son válidos.");
    }
    expect(validateLeaguePhaseSchedule({ ...tournament, format: "round-robin" }))
      .toContain("Fase liga: sólo se admite en una competición por etapas.");
  });
});

describe("leaguePhaseStandings", () => {
  it("devuelve undefined sin fase liga", () => {
    const { leaguePhase: _ignored, ...tournament } = uefaLeaguePhaseTournament();
    expect(leaguePhaseStandings(tournament)).toBeUndefined();
  });

  it("es provisional mientras faltan partidos y lista a los 36 equipos con su tramo", () => {
    const view = leaguePhaseStandings(uefaLeaguePhaseTournament({ playedMatchdays: 5 }))!;

    expect(view).toMatchObject({
      phaseName: uefaLeaguePhaseName,
      playedFixtures: 90,
      scheduledFixtures: 144,
      expectedFixtures: 144,
      final: false,
    });
    expect(view.rows).toHaveLength(36);
    expect(view.rows.map((row) => row.position)).toEqual(Array.from({ length: 36 }, (_, index) => index + 1));
    expect(view.rows.every((row) => row.standing.played === 5)).toBe(true);
    expect(view.rows.slice(0, 8).every((row) => row.outcome === "next-round")).toBe(true);
    expect(view.rows.slice(8, 24).every((row) => row.outcome === "playoff")).toBe(true);
    expect(view.rows.slice(24).every((row) => row.outcome === "eliminated")).toBe(true);
  });

  it("es final con los 144 partidos jugados y suma 8 partidos por equipo", () => {
    const view = leaguePhaseStandings(uefaLeaguePhaseTournament({ playedMatchdays: 8 }))!;

    expect(view.final).toBe(true);
    expect(view.playedFixtures).toBe(144);
    expect(view.rows.every((row) => row.standing.played === 8)).toBe(true);
  });

  it("no es final si el calendario publicado está incompleto aunque todo lo publicado esté jugado", () => {
    const view = leaguePhaseStandings(uefaLeaguePhaseTournament({ publishedMatchdays: 6, playedMatchdays: 6 }))!;

    expect(view).toMatchObject({ playedFixtures: 108, scheduledFixtures: 108, expectedFixtures: 144, final: false });
  });

  it("deja fuera los partidos de las eliminatorias", () => {
    const base = uefaLeaguePhaseTournament({ playedMatchdays: 8 });
    const withKnockout = withMatchdays(base, (matchdays) => [...matchdays, {
      number: 1,
      leg: 1,
      phaseName: "Champions League · Play-off · Ida",
      fixtures: [{ id: "po-1", homeTeamId: uefaTeamId(23), awayTeamId: uefaTeamId(8), result: { homeGoals: 5, awayGoals: 0 } }],
    }]);
    const view = leaguePhaseStandings(withKnockout)!;

    expect(view.rows.map((row) => row.standing)).toEqual(calculateStandings(base));
    expect(view.rows.find((row) => row.standing.teamId === uefaTeamId(23))?.standing.played).toBe(8);
  });
});

describe("leaguePhase en el respaldo v7", () => {
  it("se exporta y vuelve igual, y su ausencia sigue siendo válida", () => {
    const tournament = uefaLeaguePhaseTournament({ playedMatchdays: 2 });
    const exported = createTournamentArchive(tournament);

    expect(exported).toMatchObject({ version: 7, tournament: { leaguePhase: uefaLeaguePhase } });
    expect(parseTournamentArchive(JSON.stringify(exported))).toEqual(tournament);
    const { leaguePhase: _ignored, ...withoutPhase } = tournament;
    expect("leaguePhase" in parseTournamentArchive(JSON.stringify(createTournamentArchive(withoutPhase)))).toBe(false);
  });

  it("rechaza un archivo con una fase liga inválida sin importar nada", () => {
    const archive = createTournamentArchive(uefaLeaguePhaseTournament());
    const broken = { ...archive, tournament: { ...archive.tournament, leaguePhase: { ...uefaLeaguePhase, matchesPerTeam: 0 } } };

    expect(() => parseTournamentArchive(JSON.stringify(broken))).toThrow("Fase liga: los datos no son válidos.");
  });
});
