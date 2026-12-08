import { afterEach, describe, expect, it, vi } from "vitest";
import { importOfficialTournament } from "@cancha/core/application/use-cases/import-official-tournament";
import { DomainError } from "@cancha/core/domain/domain-error";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { getDivisionOutcome } from "@cancha/core/domain/services/second-division-progression";
import { EspnSouthAmericanLeagueSource } from "./espn-south-american-league-source";
// Captured with `node scripts/capture-live-import-samples.mjs espn-divisions` (see fixtures/live/README.md).
import nacionalSample from "../../test-utils/fixtures/live/espn-primera-nacional-2026.json";
import serieBSample from "../../test-utils/fixtures/live/espn-serie-b-2026.json";

type SampleTeam = { id: string; displayName: string };
type SampleEvent = {
  id: string;
  season: { year: number; slug: string };
  competitions: {
    status: { type: { name: string; state: string; completed: boolean } };
    leg?: { value: number };
    competitors: { homeAway: string; team: SampleTeam; score?: string }[];
  }[];
};
type Sample = { events: unknown[]; standings?: unknown };
type League = "argentina-nacional" | "brasil-serie-b";

const clone = (value: Sample): Sample => JSON.parse(JSON.stringify(value)) as Sample;

function stub(sample: Sample) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(
    url.includes("/standings?") ? sample.standings : { events: sample.events }), { status: 200 })));
}

function memoryRepository() {
  let saved: Tournament[] = [];
  return {
    findAll: () => saved,
    save: (tournament: Tournament) => { saved = [tournament]; },
    saveWithActivity: (tournament: Tournament) => { saved = [tournament]; },
    recordActivity: () => undefined,
    findActivity: () => [],
  };
}

async function importSample(league: League, sample: Sample) {
  stub(sample);
  const source = new EspnSouthAmericanLeagueSource();
  const season = await source.fetchSeason(league);
  return importOfficialTournament(source, memoryRepository(), () => new Date("2026-12-04T12:00:00Z"), league, undefined, { seasonData: season });
}

function phaseFixtures(tournament: Tournament, phaseName: string) {
  const names = new Map(tournament.teams.map(team => [team.id, team.name]));
  return tournament.matchdays.filter(day => day.phaseName === phaseName).flatMap(day => day.fixtures.map(fixture => ({
    home: names.get(fixture.homeTeamId), away: names.get(fixture.awayTeamId),
    official: fixture.calendarProvenance === "official-import", result: fixture.result,
  })));
}

afterEach(() => vi.unstubAllGlobals());

describe("ESPN second-division promotion phases (samples captured on 2026-12-04)", () => {
  it("imports the Série B promotion playoffs where the 2026 regulation places them", async () => {
    const imported = await importSample("brasil-serie-b", clone(serieBSample));
    // 3.º Vila Nova–6.º Atlético Goianiense and 4.º Fortaleza–5.º Criciúma; the better placed club hosts the return leg.
    expect(phaseFixtures(imported, "Playoffs de ascenso · Ida")).toEqual([
      expect.objectContaining({ home: "Atlético Goianiense", away: "Vila Nova", official: true, result: { homeGoals: 1, awayGoals: 1 } }),
      expect.objectContaining({ home: "Criciúma", away: "Fortaleza", official: true, result: { homeGoals: 1, awayGoals: 0 } }),
    ]);
    expect(phaseFixtures(imported, "Playoffs de ascenso · Vuelta")).toHaveLength(2);
    const names = new Map(imported.teams.map(team => [team.id, team.name]));
    const outcome = getDivisionOutcome(imported);
    expect(outcome.promoted.map(id => names.get(id))).toEqual(["Novorizontino", "Juventude", "Vila Nova", "Fortaleza"]);
  });

  it("imports the Primera Nacional promotion final and Reducido with the AFA rulings on two unfinished matches", async () => {
    const imported = await importSample("argentina-nacional", clone(nacionalSample));
    // Godoy Cruz (1.º Zona A) – Tristán Suárez (1.º Zona B only with the ruling on its abandoned match).
    expect(phaseFixtures(imported, "Final por el primer ascenso")).toEqual([
      expect.objectContaining({ home: "Godoy Cruz Antonio Tomba", away: "Tristán Suárez", official: true, result: { homeGoals: 3, awayGoals: 1 } }),
    ]);
    const firstRound = imported.matchdays.find(day => day.phaseName === "Reducido · Primera fase")!;
    expect(firstRound.fixtures).toHaveLength(7);
    const madryn = firstRound.fixtures.find(fixture => fixture.id === "official-2026-401932780")!;
    expect(madryn.result).toEqual({ homeGoals: 3, awayGoals: 1 });
    expect(madryn.sourceSupplement?.documentUrl).toContain("Boletin-6977");
    const guemes = imported.matchdays.flatMap(day => day.fixtures).find(fixture => fixture.id === "official-2026-401844023")!;
    expect(guemes.result).toEqual({ homeGoals: 1, awayGoals: 3 });
    expect(guemes.sourceSupplement?.documentUrl).toContain("Boletin--6930");
    expect(phaseFixtures(imported, "Reducido · Cuartos de final · Ida").map(({ home, away }) => `${home}–${away}`).sort()).toEqual([
      "Ciudad de Bolívar–Atlanta", "Colón (Santa Fe)–Deportivo Morón", "Gimnasia y Esgrima (Jujuy)–Deportivo Madryn",
      "Gimnasia y Tiro (Salta)–Tristán Suárez",
    ]);
    expect(phaseFixtures(imported, "Reducido · Semifinales · Ida").map(({ home, away, official }) => `${home}–${away}${official ? "" : " (local)"}`).sort())
      .toEqual(["Colón (Santa Fe)–Tristán Suárez", "Deportivo Madryn–Atlanta"]);
    expect(phaseFixtures(imported, "Reducido · Semifinales · Vuelta").every(({ official, result }) => official && !result)).toBe(true);
  });

  it("maps the Reducido final with the same pattern and reads its penalty shoot-out (synthetic, not yet published)", async () => {
    const sample = clone(nacionalSample);
    const event = (id: string) => sample.events.find(item => (item as SampleEvent).id === id) as SampleEvent;
    const finish = (id: string, home: string, away: string) => {
      const competition = event(id).competitions[0];
      competition.status.type = { name: "STATUS_FULL_TIME", state: "post", completed: true };
      competition.competitors[0].score = competition.competitors[0].homeAway === "home" ? home : away;
      competition.competitors[1].score = competition.competitors[1].homeAway === "home" ? home : away;
    };
    // Semifinal second legs: Tristán Suárez 0-0 Colón (Colón 1-0 on aggregate); Atlanta 1-0 Madryn
    // (2-2, Atlanta goes through as the better placed club).
    finish("401937353", "0", "0");
    finish("401937354", "1", "0");
    const atlanta = (event("401937354").competitions[0].competitors.find(item => item.homeAway === "home"))!.team;
    const colon = (event("401937353").competitions[0].competitors.find(item => item.homeAway === "away"))!.team;
    const finalEvent = (id: string, leg: 1 | 2, home: typeof atlanta, away: typeof atlanta, score: [string, string], status: string, details?: unknown[]) => ({
      id, date: leg === 1 ? "2026-12-13T21:00Z" : "2026-12-20T21:00Z", season: { year: 2026, slug: "torneo-reducido---final" },
      competitions: [{ status: { type: { name: status, state: "post", completed: true } }, leg: { value: leg },
        ...(details ? { details } : {}),
        competitors: [
          { homeAway: "home", team: home, score: score[0] },
          { homeAway: "away", team: away, score: score[1] },
        ] }],
    });
    const goal = (team: typeof atlanta, minute: string, shootout = false) => ({
      scoringPlay: true, scoreValue: 1, ...(shootout ? { shootout: true } : {}), team: { id: team.id }, clock: { displayValue: minute },
    });
    sample.events.push(
      finalEvent("final-1", 1, colon, atlanta, ["1", "0"], "STATUS_FULL_TIME"),
      finalEvent("final-2", 2, atlanta, colon, ["1", "0"], "STATUS_FINAL_PEN", [
        goal(atlanta, "30'"), ...[1, 2, 3, 4].map(() => goal(atlanta, "120'", true)), ...[1, 2, 3].map(() => goal(colon, "120'", true)),
      ]),
    );
    const imported = await importSample("argentina-nacional", sample);
    expect(phaseFixtures(imported, "Reducido · Final · Ida")).toEqual([
      expect.objectContaining({ home: "Colón (Santa Fe)", away: "Atlanta", official: true, result: { homeGoals: 1, awayGoals: 0 } }),
    ]);
    expect(phaseFixtures(imported, "Reducido · Final · Vuelta")).toEqual([
      expect.objectContaining({ home: "Atlanta", away: "Colón (Santa Fe)", official: true,
        result: { homeGoals: 1, awayGoals: 0, penalties: { homeGoals: 4, awayGoals: 3 } } }),
    ]);
    const names = new Map(imported.teams.map(team => [team.id, team.name]));
    expect(getDivisionOutcome(imported).promoted.map(id => names.get(id))).toEqual(["Godoy Cruz Antonio Tomba", "Atlanta"]);
  });

  it("explains an unknown ESPN phase in plain words and keeps its id for «Más información»", async () => {
    const sample = clone(serieBSample);
    (sample.events.at(-1) as SampleEvent).season.slug = "relegation-playoff";
    stub(sample);
    const error = await new EspnSouthAmericanLeagueSource().fetchSeason("brasil-serie-b").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).message).toBe(
      "ESPN publicó una fase de Campeonato Brasileiro Série B que la app todavía no reconoce. No se importaron datos parciales.");
    expect((error as DomainError).technicalDetail).toBe("Fase en ESPN: relegation-playoff");
  });

  it("rejects a two-legged phase without its leg", async () => {
    const sample = clone(serieBSample);
    const playoff = sample.events.find(item => (item as SampleEvent).season.slug === "promotion-playoffs") as SampleEvent;
    delete playoff.competitions[0].leg;
    stub(sample);
    await expect(new EspnSouthAmericanLeagueSource().fetchSeason("brasil-serie-b"))
      .rejects.toThrow("ESPN publicó un partido de «Playoffs de ascenso» sin indicar si es la ida o la vuelta.");
  });
});
