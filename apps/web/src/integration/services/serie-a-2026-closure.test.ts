import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { importOfficialSeason } from "@cancha/core/application/use-cases/import-official-tournament";
import { InMemoryTournamentRepository } from "@cancha/core/application/services/in-memory-library";
import { evaluateSeasonClosure } from "@cancha/core/application/services/season-closure";
import { projectSeasonPlanning } from "@cancha/core/application/services/season-planning";
import { confirmSeasonClosure, reviewSeasonClosure } from "@cancha/core/application/use-cases/confirm-season-closure";
import { reviewContinentalSlotEdition } from "@cancha/core/application/use-cases/prepare-continental-slots";
import { updateMatchResult } from "@cancha/core/application/use-cases/update-match-result";
import { calculateStandingsWithResolution } from "@cancha/core/domain/services/standings";
import { scopeUnresolvedTies } from "@cancha/core/domain/services/standings-tie-scope";
import { getSerieARelegations } from "@cancha/core/domain/services/brazil-division-transition";
import type { OfficialLeagueSeason } from "@cancha/core/application/ports/official-league-source";
import { EspnSouthAmericanLeagueSource } from "../../infrastructure/external-services/espn-south-american-league-source";
import { LocalStorageTournamentRepository } from "../../infrastructure/persistence/local-storage-tournament-repository";
// Real capture of bra.1 (Série A 2026, 380 finished matches), see fixtures/live/README.md.
import serieASample from "../../test-utils/fixtures/live/espn-serie-a-2026.json";

const now = () => new Date("2026-12-08T12:00:00Z");
let season: OfficialLeagueSeason;

beforeAll(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ events: serieASample.events }), { status: 200 })));
  season = await new EspnSouthAmericanLeagueSource().fetchSeason("brasil-primera");
  vi.unstubAllGlobals();
});
afterEach(() => vi.unstubAllGlobals());

function imported() {
  const repository = new InMemoryTournamentRepository();
  const tournament = importOfficialSeason(season, repository, now, {}, "brasil-primera");
  return { repository, tournament };
}
const names = (t: Tournament, ids: readonly string[]) => ids.map(id => t.teams.find(team => team.id === id)?.name);
const relegatedNames = ["Botafogo", "Internacional", "Remo", "Chapecoense"];
const slots = (repository: InMemoryTournamentRepository) =>
  reviewContinentalSlotEdition({ cup: "libertadores", edition: 2027, universeId: null }, repository).rows.filter(row => row.slot.country === "brasil");

describe("Série A 2026 real (ESPN): un empate sin tarjetas no bloquea lo que no toca", () => {
  it("Grêmio y Mirassol (15.º–16.º) quedan en orden provisional sin cruzar ninguna zona; el aviso cuenta partidos sin ids", () => {
    const { tournament } = imported();
    const { standings, unresolvedTies } = calculateStandingsWithResolution(tournament);
    expect(standings[0].teamName).toBe("Flamengo");
    expect(standings[0].points - standings[1].points).toBe(7);
    const [tie] = scopeUnresolvedTies(tournament, standings);
    expect(tie).toMatchObject({ positions: [15, 16], decisions: [] });
    expect(tie.teams.map(row => row.teamName)).toEqual(["Grêmio", "Mirassol"]);
    expect(standings[15].points - standings[16].points).toBe(1);

    expect(unresolvedTies).toHaveLength(1);
    const [detail] = unresolvedTies;
    expect(detail.reason).toMatch(/^No se puede desempatar por tarjetas rojas: faltan los datos de tarjetas de \d+ partidos\.$/);
    expect(detail.reason).not.toContain("official-");
    expect(detail.missingFixtures?.length).toBe(detail.fixtureIds?.length);
    expect(Number(/de (\d+) partidos/.exec(detail.reason)?.[1])).toBe(detail.missingFixtures?.length);
    for (const fixture of detail.missingFixtures ?? []) {
      expect([fixture.homeTeamName, fixture.awayTeamName].some(name => name === "Grêmio" || name === "Mirassol")).toBe(true);
      expect(fixture.date).toMatch(/^2026-\d{2}-\d{2}$/);
    }
  });

  it("el cierre importado acredita campeón y descensos calculados; sólo la cobertura de ESPN impide confirmarlo", () => {
    const { repository, tournament } = imported();
    expect(tournament.competitionRules?.verification).toEqual({ standings: "verified", placements: "verified" });
    const view = evaluateSeasonClosure(tournament, repository.findAll(), repository.findActivity(), null);
    expect(view.closureTier).toBe("calculated");
    expect(names(tournament, [view.honours.awards.find(a => a.label === "Campeón")!.teamId])).toEqual(["Flamengo"]);
    expect(names(tournament, view.relegated.map(row => row.teamId))).toEqual(relegatedNames);
    expect(view.warnings).toContain("Orden provisional entre Grêmio, Mirassol (15.º–16.º): el empate no cambia el título, los cupos ni los descensos.");
    expect(view.sportingBlockers).toEqual([]);
    expect(view.accreditationBlockers).toEqual(["Cobertura incompleta o no acreditada."]);
    expect(view.canConfirm).toBe(false);
    expect(names(tournament, getSerieARelegations(tournament).relegated)).toEqual(relegatedNames);
  });

  it("los cupos de Brasil salen provisionales con el motivo, no «Por definir»", () => {
    const { repository, tournament } = imported();
    const rows = slots(repository);
    const top5 = calculateStandingsWithResolution(tournament).standings.slice(0, 5).map(row => row.teamName);
    expect(rows.slice(0, 5).map(row => row.club?.name)).toEqual(top5);
    expect(rows.slice(0, 5).every(row => row.status === "provisional")).toBe(true);
    expect(rows[0].reasons).toContain("Série A 2026: cierre no acreditado (cobertura de ESPN sin verificar); sus cupos son provisionales.");
    // Brasil 6 and 7 belong to the Copa do Brasil 2026, not in this library.
    expect(rows.slice(5).map(row => row.status)).toEqual(["pending", "pending"]);
  });

  it("como escenario local se confirma el cierre y la Série A 2027 se planifica sin «Pendiente de desempate»", () => {
    const { repository, tournament } = imported();
    // One more goal for the winner of a Flamengo–Chapecoense match (1.º and 20.º): a local edit that moves no position.
    const id = (name: string) => tournament.teams.find(team => team.name === name)!.id;
    const edited = tournament.matchdays.flatMap(day => day.fixtures).find(f =>
      [f.homeTeamId, f.awayTeamId].includes(id("Flamengo")) && [f.homeTeamId, f.awayTeamId].includes(id("Chapecoense")) && f.result
      && f.result.homeGoals !== f.result.awayGoals)!;
    const { homeGoals, awayGoals } = edited.result!;
    updateMatchResult(tournament, edited.id, homeGoals > awayGoals ? { homeGoals: homeGoals + 1, awayGoals } : { homeGoals, awayGoals: awayGoals + 1 }, repository);
    const review = reviewSeasonClosure(tournament.id, null, repository);
    expect(review.evaluation.closureTier).toBe("simulated");
    expect(review.evaluation.blockers).toEqual([]);
    confirmSeasonClosure(review, null, repository, true);

    const plan = projectSeasonPlanning({ mode: "divisions", sourceId: tournament.id, targetSeason: 2027, universeId: null,
      incoming: ["Ascendido 1", "Ascendido 2", "Ascendido 3", "Ascendido 4"].map((name, i) => ({ id: `in-${i}`, name })) },
    repository.findAll(), repository.findActivity());
    expect(plan.states).not.toContain("Pendiente de desempate");
    expect(plan.blockers).toEqual([]);
    expect(plan.movements.map(m => m.name).sort()).toEqual([...relegatedNames].sort());
    expect(slots(repository).slice(0, 5).every(row => row.club)).toBe(true);
  });

  it("si el mismo empate cruzara el corte de descenso, sólo el descenso queda pendiente", () => {
    const { repository, tournament } = imported();
    // Five relegation places put the 16.º below the cut: the Grêmio–Mirassol tie now decides who goes down.
    const crossing: Tournament = { ...tournament, placementRules: { ...tournament.placementRules, relegationPlaces: 5 } };
    const view = evaluateSeasonClosure(crossing, [crossing], repository.findActivity(), null);
    expect(view.sportingBlockers).toEqual(["Desempate sin resolver entre Grêmio, Mirassol (15.º–16.º): define el descenso; revisa las decisiones deportivas."]);
    expect(view.relegated).toEqual([]);
    expect(names(crossing, [view.honours.awards.find(a => a.label === "Campeón")!.teamId])).toEqual(["Flamengo"]);
  });
});

describe("Série A 2026 guardada con la ficha anterior", () => {
  it("al leerla toma las plazas base del REC y la ficha verificada", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    const { tournament } = imported();
    const old: Tournament = { ...tournament,
      placementRules: { championPlaces: 1, libertadoresPlaces: { from: 1, to: 4 }, libertadoresQualifyingPlaces: { from: 5, to: 6 },
        sudamericanaPlaces: { from: 7, to: 12 }, relegationPlaces: 4 },
      competitionRules: { ...tournament.competitionRules!, verification: { standings: "verified", placements: "provisional" },
        placementsNote: "20 clubes, 38 fechas (arts. 3 y 14). Los 4 últimos descienden a la Série B 2027 (art. 8). Los cupos internacionales (arts. 6 y 7) pueden correrse por campeones de copa; esos corrimientos no se calculan aquí." } };
    values.set("cancha.tournaments", JSON.stringify([old]));
    const [stored] = new LocalStorageTournamentRepository(false).findAll();
    expect(stored.placementRules).toMatchObject({ libertadoresPlaces: { from: 1, to: 4 }, libertadoresQualifyingPlaces: { from: 5, to: 5 },
      sudamericanaPlaces: { from: 6, to: 11 }, relegationPlaces: 4 });
    expect(stored.competitionRules?.verification.placements).toBe("verified");
  });
});
