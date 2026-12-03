// The project uses jsdom at runtime in tests but does not install @types/jsdom.
// @ts-expect-error jsdom has no declaration package in this project.
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import { importOfficialTournament } from "@cancha/core/application/use-cases/import-official-tournament";
import { simulateChampionship } from "@cancha/core/application/use-cases/simulate-championship";
import { updateMatchResult } from "@cancha/core/application/use-cases/update-match-result";
import {
  getChileanAscensoPlayoffWinner,
  getChileanAscensoTitleWinner,
} from "@cancha/core/domain/services/chilean-ascenso-playoff-progression";
import primeraBLiguillaSample from "../../test-utils/fixtures/live/primera-b-liguilla-2026.json";
import deciderNote from "../../test-utils/fixtures/live/primera-b-title-decider-2026.json";
import { officialSourceSupplements } from "@cancha/core/application/services/official-source-supplements";
import { AnfpOfficialLeagueSource } from "./anfp-official-league-source";

const groups = [
  ["Grupo A", ["Coquimbo Unido", "Colo Colo", "Huachipato", "Deportes Concepción"]],
  ["Grupo B", ["Universidad Católica", "Cobresal", "Ñublense", "Universidad de Concepción"]],
  ["Grupo C", ["O'Higgins", "Palestino", "Deportes Limache", "Everton"]],
  ["Grupo D", ["Universidad de Chile", "Audax Italiano", "Unión La Calera", "Deportes La Serena"]],
] as const;

const roundRobin = [
  [[0, 3], [1, 2]],
  [[0, 2], [3, 1]],
  [[0, 1], [2, 3]],
  [[3, 0], [2, 1]],
  [[2, 0], [1, 3]],
  [[1, 0], [3, 2]],
] as const;

function game(
  id: string,
  home: string,
  away: string,
  options: { status?: 0 | 1; score?: string; special?: string; date?: string } = {},
): string {
  const status = options.status ?? 1;
  const [homeScore = "-", awayScore = "-"] = options.score?.split("-") ?? [];
  return `<div class="anwp-fl-game game-status-${status}" data-anwp-match="${id}" data-fl-game-datetime="${options.date ?? "2026-06-01T20:00:00-04:00"}">
    <div class="match-slim__team-home-title">${home}</div>
    <span class="anwp-fl-game__scores-home">${homeScore}</span>
    <div class="match-slim__team-away-title">${away}</div>
    <span class="anwp-fl-game__scores-away">${awayScore}</span>
    ${options.special ? `<div class="match-slim__bottom-special">${options.special}</div>` : ""}
  </div>`;
}

function officialPage(): string {
  const finalStages = `<div class="anwp-section"><div class="competition__stage-title">Finales</div></div>
    <div class="anwp-section"><div class="competition__round-title">Semifinales</div></div>
    <div class="competition__group-wrapper">
      ${game("semi-a-1", "Unión La Calera", "Coquimbo Unido", { score: "0-1", date: "2026-07-08T19:00:00-04:00" })}
      ${game("semi-a-2", "Coquimbo Unido", "Unión La Calera", { score: "0-1", special: "Penales 5-4", date: "2026-07-12T15:00:00-04:00" })}
      ${game("semi-b-1", "Ñublense", "O'Higgins", { score: "2-1", date: "2026-07-09T19:00:00-04:00" })}
      ${game("semi-b-2", "O'Higgins", "Ñublense", { score: "1-0", special: "Penales 4-2", date: "2026-07-12T20:00:00-04:00" })}
    </div>
    <div class="anwp-section"><div class="competition__round-title">Final</div></div>
    <div class="competition__group-wrapper">${game("final", "Coquimbo Unido", "O'Higgins", {
      status: 0,
      date: "-001-11-30T00:00:00-04:42",
    })}</div>`;

  const groupStages = groups.map(([groupName, teams], groupIndex) => {
    const dates = roundRobin.map((fixtures, roundIndex) => `<div class="matchday">
      <div class="competition__round-title">Fecha ${roundIndex + 1}</div>
      ${fixtures.map(([homeIndex, awayIndex], fixtureIndex) => game(
        `g${groupIndex + 1}-${roundIndex + 1}-${fixtureIndex + 1}`,
        teams[homeIndex], teams[awayIndex],
        { score: `${roundIndex % 3}-${fixtureIndex}`, date: `2026-03-${String(10 + roundIndex).padStart(2, "0")}T20:00:00-03:00` },
      )).join("")}
    </div>`).join("");
    return `<div class="competition__group-wrapper"><div class="competition__title-group">${groupName}</div>${dates}</div>`;
  }).join("");

  return `<div class="anwp-section"><div class="competition__stage-title">Temporada regular</div></div>${finalStages}
    <div class="anwp-section"><div class="competition__stage-title">Temporada regular</div></div>${groupStages}`;
}

function createRepository(): TournamentRepository {
  let saved: Tournament[] = [];
  return {
    findAll: () => [...saved],
    save: (tournament) => { saved = [tournament]; },
    saveWithActivity: (tournament) => { saved = [tournament]; },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AnfpOfficialLeagueSource · Copa de la Liga", () => {
  it("recognizes the 2026 competition and imports four groups and 16 unique participants", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(officialPage())));

    const season = await new AnfpOfficialLeagueSource().fetchSeason("copa-liga");
    const tournament = await importOfficialTournament(
      { fetchSeason: async () => season },
      createRepository(),
      () => new Date("2026-10-15T12:00:00.000Z"),
      "copa-liga",
    );

    expect(season).toMatchObject({
      id: "anfp-copa-de-la-liga-2026",
      season: 2026,
      competitionType: "cup",
      format: "staged",
      sourceUrl: "https://www.campeonatochileno.cl/competition/copa-de-la-liga/",
    });
    expect(new Set(tournament.teams.map(({ groupName }) => groupName)).size).toBe(4);
    expect(tournament.teams).toHaveLength(16);
    expect(new Set(tournament.teams.map(({ id }) => id)).size).toBe(16);
    expect(tournament.teams.map(({ competitionNumber }) => competitionNumber).sort((a, b) => a! - b!))
      .toEqual(Array.from({ length: 16 }, (_, index) => index + 1));
    expect(tournament.teams.find(({ name }) => name === "Coquimbo Unido")?.competitionNumber).toBe(1);
    expect(tournament.teams.find(({ competitionNumber }) => competitionNumber === 16)?.name)
      .toBe("Deportes Concepción");
    expect(tournament.knockoutStages).toEqual([
      { name: "Copa de la Liga · Semifinales", legs: 2 },
      { name: "Copa de la Liga · Final", legs: 1 },
    ]);
  });

  it("imports group and semifinal scores, penalties, and the postponed final without a result", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(officialPage())));
    const repository = createRepository();
    const season = await new AnfpOfficialLeagueSource().fetchSeason("copa-liga");
    const tournament = await importOfficialTournament(
      { fetchSeason: async () => season }, repository,
      () => new Date("2026-10-15T12:00:00.000Z"), "copa-liga",
    );
    const fixtures = tournament.matchdays.flatMap(({ fixtures }) => fixtures);
    const returningSemi = fixtures.find(({ id }) => id.endsWith("semi-a-2"));
    const postponedFinal = fixtures.find(({ id }) => id.endsWith("final"));

    expect(fixtures).toHaveLength(53);
    expect(fixtures.filter(({ result }) => result).length).toBe(52);
    expect(returningSemi).toMatchObject({
      result: { homeGoals: 0, awayGoals: 1, penalties: { homeGoals: 5, awayGoals: 4 } },
      knockoutResolution: "aggregate-then-penalties",
    });
    expect(postponedFinal).toMatchObject({ operationalState: { status: "postponed" } });
    expect(postponedFinal).not.toHaveProperty("result");
  });

  it("rejects incomplete or changed source structures instead of creating false matches", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      `<div class="anwp-section"><div class="competition__stage-title">Temporada regular</div></div>`
      + `<div class="competition__group-wrapper"><div class="competition__title-group">Grupo A</div></div>`,
    )));

    await expect(new AnfpOfficialLeagueSource().fetchSeason("copa-liga"))
      .rejects.toThrow(/fases de grupos y eliminatorias|partidos de grupos/);
  });

  it("retains Copa Chile parsing through the existing staged-cup structure", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`<div class="anwp-section">
      <div class="competition__stage-title">Fase de grupos</div></div>
      <div class="competition__group-wrapper"><div class="competition__title-group">Grupo A</div>
        <div class="matchday"><div class="competition__round-title">Fecha 1</div>
          ${game("chile-group", "Club A", "Club B", { score: "1-0" })}
        </div></div>
      <div class="anwp-section"><div class="competition__stage-title">Eliminatorias</div></div>
      <div class="anwp-section"><div class="competition__round-title">Semifinal</div></div>
      <div class="competition__group-wrapper">
        ${game("chile-1", "Club A", "Club B", { score: "1-0", date: "2026-07-01T20:00:00-04:00" })}
        ${game("chile-2", "Club B", "Club A", { score: "0-1", date: "2026-07-08T20:00:00-04:00" })}
      </div>`)));

    const season = await new AnfpOfficialLeagueSource().fetchSeason("copa-chile");
    expect(season.matchdays.some(({ phaseName }) => phaseName?.startsWith("Copa Chile · Semifinal"))).toBe(true);
    expect(season.matchdays.some(({ phaseName }) => phaseName === "Copa Chile · Grupo A")).toBe(true);
  });
});

describe("AnfpOfficialLeagueSource · Liguilla Ascenso", () => {
  const sample = primeraBLiguillaSample as {
    readonly stage: string;
    readonly ties: readonly (readonly {
      readonly id: string;
      readonly home: string;
      readonly away: string;
      readonly datetime: string;
      readonly status: 0 | 1;
      readonly homeGoals: string;
      readonly awayGoals: string;
    }[])[];
  };

  function page(ties = sample.ties): string {
    const liguilla = `<div class="anwp-section"><div class="competition__stage-title">${sample.stage}</div></div>`
      + ties.map((tie) => `<div class="competition__group-wrapper">${tie.map((match) => game(
        match.id,
        match.home,
        match.away,
        {
          status: match.status,
          score: `${match.homeGoals}-${match.awayGoals}`,
          date: match.datetime,
        },
      )).join("")}</div>`).join("");
    const fixture = `<div class="anwp-section"><div class="competition__stage-title">Fixture</div></div>
      <div class="competition__group-wrapper"><div class="anwp-section"><div class="competition__round-title">Fecha 1</div></div>
        ${game("regular-1", "Deportes Recoleta", "Deportes Copiapó", { score: "2-0" })}
      </div>`;
    return liguilla + fixture;
  }

  it("imports the untitled two-leg Liguilla wrappers as one validated stage", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(page())));
    const source = new AnfpOfficialLeagueSource();
    const season = await source.fetchSeason("primera-b");
    const tournament = await importOfficialTournament(
      source,
      createRepository(),
      () => new Date("2026-11-22T12:00:00.000Z"),
      "primera-b",
      undefined,
      { seasonData: season },
    );
    const firstLeg = season.matchdays.find(({ phaseName, number }) => phaseName === sample.stage && number === 1);
    const returnLeg = season.matchdays.find(({ phaseName, number }) => phaseName === sample.stage && number === 2);
    const importedReturn = tournament.matchdays.find(({ phaseName }) => phaseName === `${sample.stage} · Vuelta`);

    expect(season.knockoutStages).toEqual([
      { name: "Liguilla Ascenso · Semifinales", legs: 2, advanceWinners: false },
      { name: "Liguilla Ascenso · Final", legs: 2, advanceWinners: false },
      { name: sample.stage, legs: 2, advanceWinners: false },
    ]);
    expect(firstLeg?.matches.map(({ id }) => id)).toEqual(["63078", "63079", "63080"]);
    expect(returnLeg?.matches.map(({ id }) => id)).toEqual(["63083", "63082", "63081"]);
    expect(firstLeg?.matches).toHaveLength(3);
    expect(returnLeg?.matches).toHaveLength(3);
    expect(importedReturn?.fixtures).toHaveLength(3);
    expect(importedReturn?.fixtures.find(({ id }) => id.endsWith("63083")))
      .toMatchObject({ knockoutResolution: "aggregate-then-penalties" });
    expect(tournament.matchdays.flatMap(({ fixtures }) => fixtures)).toHaveLength(7);
  });

  interface SampleGame {
    readonly id: string;
    readonly home: string;
    readonly away: string;
    readonly datetime: string;
    readonly status: number;
    readonly homeGoals: string;
    readonly awayGoals: string;
    readonly special?: string;
  }
  const real = primeraBLiguillaSample as unknown as {
    readonly stage: string;
    readonly ties: readonly (readonly SampleGame[])[];
    readonly laterRounds: readonly { readonly title: string; readonly emptyWrappers: number }[];
    readonly looseGames: readonly SampleGame[];
    readonly titleDeciderPublished: boolean;
    readonly regularSeason: readonly { readonly title: string; readonly matches: readonly SampleGame[] }[];
  };
  const card = (match: SampleGame) => game(match.id, match.home, match.away, {
    status: match.status as 0 | 1,
    score: `${match.homeGoals}-${match.awayGoals}`,
    date: match.datetime,
    ...(match.special ? { special: match.special } : {}),
  });

  /** The page as campeonatochileno.cl publishes it on 2026-12-01 (same wrappers and order). */
  function realPage(looseGames = real.looseGames): string {
    const liguilla = `<div class="anwp-section"><div class="competition__stage-title">${real.stage}</div></div>`
      + real.ties.map((tie) => `<div class="competition__group-wrapper">${tie.map(card).join("")}</div>`).join("")
      + real.laterRounds.map((round) => `<div class="anwp-section"><div class="competition__round-title">${round.title}</div></div>`
        + "<div class=\"competition__group-wrapper\"></div>".repeat(round.emptyWrappers)).join("");
    const fixture = `<div class="anwp-section"><div class="competition__stage-title">Fixture</div></div>
      <div class="competition__group-wrapper">${looseGames.map(card).join("")}${real.regularSeason.map((round) =>
        `<div class="anwp-section"><div class="competition__round-title">${round.title}</div></div>${round.matches.map(card).join("")}`).join("")}</div>`;
    return liguilla + fixture;
  }

  it("imports the published Liguilla semifinals, printed before Fecha 1, and the 30 regular rounds", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(realPage())));
    const season = await new AnfpOfficialLeagueSource().fetchSeason("primera-b");
    const semifinals = season.matchdays.filter(({ phaseName }) => phaseName === "Liguilla Ascenso · Semifinales");

    expect(real.laterRounds).toEqual([{ title: "Semifinales", ties: [], emptyWrappers: 2 }]);
    expect(real.titleDeciderPublished).toBe(false);
    expect(semifinals.map(({ number, matches }) => [number, matches.map(({ id }) => id)])).toEqual([
      [1, ["63282", "63283"]],
      [2, ["63284", "63285"]],
    ]);
    expect(semifinals[0].matches[0]).toMatchObject({ homeTeamName: "Deportes Recoleta", awayTeamName: "San Luis" });
    const regular = season.matchdays.filter(({ phaseName }) => phaseName === undefined);
    expect(regular).toHaveLength(30);
    expect(regular.every(({ matches }) => matches.length === 8)).toBe(true);
    expect(season.matchdays.some(({ phaseName }) => phaseName === "Definición del título")).toBe(false);
  });

  it("rejects loose Liguilla games that lack their reciprocal match or do not fill the announced ties", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(realPage(real.looseGames.slice(0, 3)))));
    await expect(new AnfpOfficialLeagueSource().fetchSeason("primera-b")).rejects.toThrow(/sin su partido recíproco/);

    vi.stubGlobal("fetch", vi.fn(async () => new Response(realPage(
      real.looseGames.filter(({ id }) => id === "63282" || id === "63284")))));
    await expect(new AnfpOfficialLeagueSource().fetchSeason("primera-b")).rejects.toThrow(/no coinciden/);
  });

  it("adds the documented title decider and never rewrites the published semifinals", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    // Producción (03-12): la ida «Deportes Recoleta 2–3 San Luis» ya se jugó.
    const played = real.looseGames.map(match => match.id === "63282"
      ? { ...match, status: 1, homeGoals: "2", awayGoals: "3" } : match);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(realPage(played))));
    const repository = createRepository();
    const imported = await importOfficialTournament(
      new AnfpOfficialLeagueSource(), repository, () => new Date("2026-12-03T12:00:00.000Z"), "primera-b",
    );
    const name = (tournament: Tournament, id?: string) => tournament.teams.find((team) => team.id === id)?.name;
    const phase = (tournament: Tournament, phaseName: string) =>
      tournament.matchdays.find((matchday) => matchday.phaseName === phaseName)?.fixtures ?? [];
    const semifinals = (tournament: Tournament) => tournament.matchdays
      .filter(({ phaseName }) => phaseName?.startsWith("Liguilla de Ascenso · Semifinal"))
      .flatMap(({ fixtures }) => fixtures.map(fixture =>
        `${fixture.id} ${name(tournament, fixture.homeTeamId)}-${name(tournament, fixture.awayTeamId)}`
        + (fixture.result ? ` ${fixture.result.homeGoals}-${fixture.result.awayGoals}` : "")));

    // The source does not publish the decider: core adds it from the documented official note.
    const [decider] = phase(imported, "Definición del título");
    expect(decider).toMatchObject({
      id: "official-2026-complemento-definicion-titulo",
      calendarProvenance: "official-import",
      result: { homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 5, awayGoals: 4 } },
      schedule: { date: "2026-11-21" },
      sourceSupplement: { documentUrl: deciderNote.sourceUrl },
    });
    expect([name(imported, decider.homeTeamId), name(imported, decider.awayTeamId)]).toEqual(["Cobreloa", "San Luis"]);
    expect(name(imported, getChileanAscensoTitleWinner(imported))).toBe("Cobreloa");
    const published = [
      "official-2026-63282 Deportes Recoleta-San Luis 2-3",
      "official-2026-63283 San Marcos de Arica-Deportes Antofagasta",
      "official-2026-63284 San Luis-Deportes Recoleta",
      "official-2026-63285 Deportes Antofagasta-San Marcos de Arica",
    ];
    expect(semifinals(imported)).toEqual(published);

    let state = 5;
    const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
    const { tournament } = simulateChampionship(imported, "pendingOnly", repository, random);
    expect(semifinals(tournament).map(line => line.split(" ").slice(0, 2).join(" ")))
      .toEqual(published.map(line => line.split(" ").slice(0, 2).join(" ")));
    expect(semifinals(tournament)[0]).toBe(published[0]);
    expect(name(tournament, getChileanAscensoTitleWinner(tournament))).toBe("Cobreloa");
    const [finalReturn] = phase(tournament, "Liguilla de Ascenso · Final · Vuelta");
    expect(finalReturn.knockoutResolution).toBe("aggregate-then-extra-time-then-penalties");
    const promoted = getChileanAscensoPlayoffWinner(tournament);
    expect(promoted).toBeDefined();
    expect(promoted).not.toBe(getChileanAscensoTitleWinner(tournament));
  });

  it("documents the decider with the official note captured from campeonatochileno.cl", () => {
    expect(deciderNote.status).toBe(200);
    expect(deciderNote.title).toMatch(/Cobreloa es el campeón de la Liga de Ascenso Caixun 2026/);
    expect(deciderNote.match).toEqual({
      date: "2026-11-21", venue: "Estadio Santa Laura Universidad SEK", home: "Cobreloa", away: "San Luis",
      score: [0, 0], penalties: [5, 4], extraTime: false,
    });
    // The supplement core adds on import says exactly what the captured note says.
    const supplement = officialSourceSupplements.find(({ seasonId }) => seasonId === "anfp-liga-de-ascenso-2026")!;
    const { match } = deciderNote;
    expect(supplement.match).toMatchObject({
      homeTeamName: match.home,
      awayTeamName: match.away,
      homeGoals: match.score[0],
      awayGoals: match.score[1],
      penalties: { homeGoals: match.penalties[0], awayGoals: match.penalties[1] },
      schedule: { date: match.date, venue: match.venue },
      sourceSupplement: { documentUrl: deciderNote.sourceUrl },
    });
    // No extra time in the note, so the supplement records none.
    expect(match.extraTime).toBe(false);
    expect(supplement.match.extraTime).toBeUndefined();
  });

  it("rejects a manual decider result that contradicts the published Liguilla", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(realPage())));
    const repository = createRepository();
    const imported = await importOfficialTournament(
      new AnfpOfficialLeagueSource(), repository, () => new Date("2026-12-03T12:00:00.000Z"), "primera-b",
    );
    const decider = imported.matchdays.find(({ phaseName }) => phaseName === "Definición del título")!.fixtures[0];
    expect(() => updateMatchResult(imported, decider.id, {
      homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 4, awayGoals: 5 },
    }, repository)).toThrow(
      "La Liguilla publicada ya incluye a San Luis en semifinales, así que Cobreloa ganó la definición. "
      + "Para probar otra historia, usa «Duplicar» con los resultados reiniciados.",
    );
  });

  it("rejects a published pair when the return leg does not reverse the same clubs", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    const brokenTies = sample.ties.map((tie, index) => index === 0
      ? [tie[0], { ...tie[1], away: "Deportes Copiapó" }]
      : tie);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(page(brokenTies))));

    await expect(new AnfpOfficialLeagueSource().fetchSeason("primera-b"))
      .rejects.toThrow(/no son recíprocos/);
  });

  it("imports an ANFP title-decider phase under the canonical name with penalty resolution", async () => {
    vi.stubGlobal("DOMParser", new JSDOM("").window.DOMParser);
    const title = `<div class="anwp-section"><div class="competition__stage-title">Definición del Campeonato</div></div>
      <div class="competition__group-wrapper"><div class="anwp-section"><div class="competition__round-title">Fecha 1</div></div>${game("title-1", "Cobreloa", "San Luis", { score: "0-0" })}</div>`;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(page().replace("<div class=\"anwp-section\"><div class=\"competition__stage-title\">Fixture", `${title}<div class=\"anwp-section\"><div class=\"competition__stage-title\">Fixture`))));
    const season = await new AnfpOfficialLeagueSource().fetchSeason("primera-b");
    const definition = season.matchdays.find(({ phaseName }) => phaseName === "Definición del título");
    expect(definition?.matches[0]).toMatchObject({
      id: "title-1", homeTeamName: "Cobreloa", awayTeamName: "San Luis", knockoutResolution: "penalties",
    });
  });
});
