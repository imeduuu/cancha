import { describe, expect, it } from "vitest";
import type { Tournament } from "../../domain/entities/tournament";
import type { ActivityEvent } from "../../domain/entities/activity-event";
import { InMemoryTournamentRepository } from "../services/in-memory-library";
import { confirmSeasonClosure, reviewSeasonClosure } from "./confirm-season-closure";
import {
  assignContinentalSlot,
  chile4MatchContenders,
  confirmContinentalSlotEdition,
  recordChile4Match,
  placeholderName,
  reviewContinentalSlotEdition,
} from "./prepare-continental-slots";
import { parseTournamentArchive, createTournamentArchive } from "../services/tournament-archive";
import { validateTournamentIntegrity } from "../../domain/services/tournament-integrity";
import { reviewStageDraw } from "./prepare-stage-draw";
import { participantDisplayName } from "../../domain/services/continental-slot-validation";
import { continentalSlotRegulations } from "../../domain/services/continental-slot-regulations";
import { clubId, clubNames, knockoutCup, rankedLeague } from "../../test-utils/continental-slot-fixtures";
import { projectContinentalSlots } from "../services/continental-slot-inputs";
import { evaluateSeasonClosure } from "../services/season-closure";

const league = (id: string, competitionId: string, names: readonly string[]): Tournament => ({
  ...rankedLeague(id, competitionId, names), format: "round-robin", competitionType: "league",
  competitionRules: { season: 2026, verification: { standings: "verified", placements: "verified" } },
});
const simulated = (t: Tournament): ActivityEvent => ({ id: `sim-${t.id}`, action: "matches-simulated", tournamentId: t.id,
  tournamentName: t.name, summary: "Simulación de prueba", occurredAt: t.createdAt });

function library(withBrasil = true) {
  const tournaments = [
    league("primera-2026", "anfp-liga-primera", clubNames("Chile", 16)),
    knockoutCup("liga-2026", "anfp-copa-de-la-liga", ["Chile 7", "Chile 9", "Chile 12", "Chile 13"]),
    knockoutCup("copa-chile-2026", "anfp-copa-chile", ["Chile 8", "Chile 10", "Chile 14", "Chile 15"]),
    ...(withBrasil ? [league("serie-a-2026", "brasileirao-serie-a", clubNames("Brasil", 20)),
      knockoutCup("copa-do-brasil-2026", "cbf-copa-do-brasil", ["Brasil 10", "Brasil 12", "Brasil 15", "Brasil 16"])] : []),
  ];
  const repository = new InMemoryTournamentRepository({ tournaments, activity: tournaments.map(simulated), activeTournamentId: null });
  return repository;
}
const close = (repository: InMemoryTournamentRepository, id: string) =>
  confirmSeasonClosure(reviewSeasonClosure(id, null, repository), null, repository, true);
const input = { cup: "libertadores" as const, edition: 2027, universeId: null };
let clock = 0;
const ids = () => `id-${++clock}`;
const now = () => new Date("2026-12-08T12:00:00.000Z");

function prepared() {
  const repository = library();
  close(repository, "primera-2026");
  close(repository, "serie-a-2026");
  const edition = confirmContinentalSlotEdition(reviewContinentalSlotEdition(input, repository), repository, true, ids, now);
  return { repository, edition };
}
const slotTeam = (t: Tournament, slotId: string) => t.teams.find(team => team.continentalSlot?.slotId === slotId)!;

describe("preparar la Libertadores 2027 desde la ficha de cupos", () => {
  it("sin cierres confirmados no hay clubes asignados", () => {
    const repository = library();
    expect(() => reviewContinentalSlotEdition(input, repository)).toThrow("Confirma el cierre 2026");
  });

  it("solo usa las ligas con cierre confirmado; el resto queda por definir", () => {
    const repository = library();
    close(repository, "primera-2026");
    const review = reviewContinentalSlotEdition(input, repository);
    expect(review.rows).toHaveLength(47);
    expect(review.rows.filter(r => r.slot.country === "chile").map(r => r.club?.name)).toEqual(["Chile 1", "Chile 2", "Chile 7", undefined]);
    expect(review.rows.filter(r => r.slot.country === "brasil").every(r => r.status === "pending")).toBe(true);
    expect(review.reasons.join(" ")).toContain("Série A 2026: confirma su cierre");
    expect(review.counts).toEqual({ verified: 3, provisional: 0, pending: 44 });
    expect(review.warnings.join(" ")).toContain("44 cupos quedan «Por definir»");
  });

  it("una Série A importada sin cierre acreditado da cupos provisionales con el motivo, no «Por definir»", () => {
    const imported: Tournament = { ...league("serie-a-2026", "brasileirao-serie-a", clubNames("Brasil", 20)),
      importCoverage: "unknown", sourceName: "ESPN (proveedor externo, API pública)" };
    const cup = knockoutCup("copa-do-brasil-2026", "cbf-copa-do-brasil", ["Brasil 10", "Brasil 12", "Brasil 15", "Brasil 16"]);
    const repository = new InMemoryTournamentRepository({ tournaments: [imported, cup], activity: [], activeTournamentId: null });
    const closure = reviewSeasonClosure("serie-a-2026", null, repository).evaluation;
    expect(closure.confirmed).toBe(false);
    expect(closure.sportingBlockers).toEqual([]);
    expect(closure.accreditationBlockers).toEqual(["Cobertura incompleta o no acreditada."]);
    const review = reviewContinentalSlotEdition(input, repository);
    const brasil = review.rows.filter(r => r.slot.country === "brasil");
    expect(brasil.map(r => r.club?.name)).toEqual(["Brasil 1", "Brasil 2", "Brasil 3", "Brasil 4", "Brasil 5", "Brasil 10", "Brasil 12"]);
    expect(brasil.every(r => r.status === "provisional")).toBe(true);
    expect(brasil[0].reasons.join(" ")).toContain("Série A 2026: cierre no acreditado (cobertura de ESPN sin verificar); sus cupos son provisionales.");
    expect(review.reasons).toContain("Série A 2026: cierre no acreditado (cobertura de ESPN sin verificar); sus cupos son provisionales.");
  });

  it("un empate sin resolver que cruza el límite de un cupo deja esos cupos «Por definir»", () => {
    // Brasil 4 and Brasil 5 draw: both end on 46 points and no configured criterion separates them (4.º group stage, 5.º preliminary).
    const base = league("serie-a-2026", "brasileirao-serie-a", clubNames("Brasil", 20));
    const drawn: Tournament = { ...base, importCoverage: "unknown", tieBreakers: [],
      matchdays: base.matchdays.map(day => ({ ...day, fixtures: day.fixtures.map(f =>
        [f.homeTeamId, f.awayTeamId].sort().join() === [clubId("Brasil 4"), clubId("Brasil 5")].sort().join()
          ? { ...f, result: { homeGoals: 1, awayGoals: 1 } } : f) })) };
    const projection = projectContinentalSlots(2027, [drawn], { requireClosure: { evaluate: league => evaluateSeasonClosure(league, [drawn], [], null) } })!;
    const brasil = projection.allocation.libertadores.filter(a => a.slot.country === "brasil");
    // Only the slots the tie can change wait for it: Brasil 1–3 keep their clubs.
    expect(brasil.map(a => a.club && projection.clubs.get(a.club)?.name)).toEqual(["Brasil 1", "Brasil 2", "Brasil 3", undefined, undefined, undefined, undefined]);
    expect(brasil[3].reasons.join(" ")).toContain("Série A 2026: empate sin resolver entre Brasil 4, Brasil 5 (4.º–5.º), que define este cupo.");
    expect(projection.reasons.brasil.join(" ")).toContain("empate sin resolver entre Brasil 4, Brasil 5");
  });

  it("acepta cupos provisionales con una advertencia visible", () => {
    const repository = library();
    close(repository, "serie-a-2026");
    const review = reviewContinentalSlotEdition(input, repository);
    expect(review.counts.provisional).toBe(7);
    expect(review.warnings[0]).toContain("7 cupos con datos provisionales");
  });

  it("crea la edición con un participante por cupo, marcadores «Por definir» y la procedencia registrada", () => {
    const { repository, edition } = prepared();
    expect(edition).toMatchObject({ competitionId: "conmebol-libertadores", season: 2027, name: "Copa Libertadores 2027", matchdays: [] });
    expect(edition.teams).toHaveLength(47);
    expect(slotTeam(edition, "libertadores-chile-1")).toMatchObject({ name: "Chile 1",
      continentalSlot: { label: "Chile 1", status: "verified", origin: { tournamentId: "primera-2026", teamId: "official-chile-1" } } });
    expect(slotTeam(edition, "libertadores-brasil-6").continentalSlot).toMatchObject({ phase: "groups", status: "provisional" });
    expect(slotTeam(edition, "libertadores-uruguay-1")).toMatchObject({ name: "Por definir · Uruguay 1", continentalSlot: { status: "pending" } });
    expect(slotTeam(edition, "libertadores-chile-4")).toMatchObject({ name: "Por definir · Chile 4", continentalSlot: { status: "pending" } });
    expect(slotTeam(edition, "libertadores-campeon-libertadores")).toMatchObject({ name: "Por definir · Campeón CL 2026",
      continentalSlot: { label: "Campeón de la Libertadores 2026" } });
    expect(participantDisplayName(slotTeam(edition, "libertadores-campeon-libertadores"))).toBe("Campeón de la Libertadores 2026 · Por definir");
    expect(participantDisplayName(slotTeam(edition, "libertadores-chile-1"))).toBe("Chile 1");
    const plan = edition.continentalPlans![0];
    expect(plan.entries).toHaveLength(10);
    expect(plan.dependencies.map(d => d.tournamentId)).toEqual(expect.arrayContaining(["primera-2026", "liga-2026", "copa-chile-2026", "serie-a-2026", "copa-do-brasil-2026"]));
    expect(validateTournamentIntegrity(edition)).toEqual([]);
    expect(repository.findActivity().at(-1)).toMatchObject({ action: "season-created", tournamentId: edition.id });
    expect(() => reviewContinentalSlotEdition(input, repository)).toThrow("Ya existe la Copa Libertadores 2027");
  });

  it("rechaza confirmar una revisión obsoleta o sin confirmación expresa", () => {
    const repository = library();
    close(repository, "primera-2026");
    const review = reviewContinentalSlotEdition(input, repository);
    expect(() => confirmContinentalSlotEdition(review, repository, false)).toThrow("confirma expresamente");
    close(repository, "serie-a-2026");
    expect(() => confirmContinentalSlotEdition(review, repository, true, ids, now)).toThrow("cambiaron");
  });

  it("los cupos viajan en el respaldo JSON v7", () => {
    const { edition } = prepared();
    const back = parseTournamentArchive(JSON.stringify(createTournamentArchive(edition)));
    expect(back.teams.find(t => t.continentalSlot?.slotId === "libertadores-chile-1")?.continentalSlot)
      .toEqual(slotTeam(edition, "libertadores-chile-1").continentalSlot);
    const broken = JSON.parse(JSON.stringify(createTournamentArchive(edition))) as { tournament: Tournament };
    (broken.tournament.teams[0] as { continentalSlot: unknown }).continentalSlot = { slotId: "x" };
    expect(() => parseTournamentArchive(JSON.stringify(broken))).toThrow();
  });

  it("no se sortea mientras haya cupos por definir", () => {
    const { repository, edition } = prepared();
    expect(() => reviewStageDraw({ tournamentId: edition.id, stage: "groups", mode: "local", universeId: null } as never, repository))
      .toThrow("Hay cupos por definir");
  });
});

it("todo cupo de las fichas tiene un marcador «Por definir» de 40 caracteres o menos, sin cortes", () => {
  for (const r of continentalSlotRegulations) for (const slot of [...r.defendingChampionSlots, ...r.countries.flatMap(c => c.slots)])
    expect(placeholderName(slot).length, slot.label).toBeLessThanOrEqual(40);
});

describe("asignar a mano un cupo «Por definir»", () => {
  it("asigna el club con nota y referencia opcional y lo registra en la actividad", () => {
    const { repository, edition } = prepared();
    const next = assignContinentalSlot({ tournamentId: edition.id, slotId: "libertadores-uruguay-1", teamName: "  Peñarol ",
      note: "Campeón uruguayo 2026", sourceUrl: "https://www.auf.org.uy/", universeId: null }, repository, now);
    expect(slotTeam(next, "libertadores-uruguay-1")).toMatchObject({ name: "Peñarol",
      continentalSlot: { status: "provisional", manual: { note: "Campeón uruguayo 2026", sourceUrl: "https://www.auf.org.uy/" } } });
    expect(repository.findActivity().at(-1)).toMatchObject({ action: "roster-updated", entityId: "libertadores-uruguay-1" });
    // A manual slot can be corrected.
    const fixed = assignContinentalSlot({ tournamentId: edition.id, slotId: "libertadores-uruguay-1", teamName: "Nacional",
      note: "Corrección", universeId: null }, repository, now);
    expect(slotTeam(fixed, "libertadores-uruguay-1").name).toBe("Nacional");
  });

  it("rechaza cupos calculados, clubes repetidos, notas vacías y referencias no HTTPS", () => {
    const { repository, edition } = prepared();
    const base = { tournamentId: edition.id, slotId: "libertadores-uruguay-1", teamName: "Peñarol", note: "Nota", universeId: null };
    expect(() => assignContinentalSlot({ ...base, slotId: "libertadores-chile-1" }, repository)).toThrow("sale del reglamento");
    expect(() => assignContinentalSlot({ ...base, teamName: "Chile 2" }, repository)).toThrow("ya tiene otro cupo");
    expect(() => assignContinentalSlot({ ...base, note: " " }, repository)).toThrow("nota");
    expect(() => assignContinentalSlot({ ...base, sourceUrl: "http://example.com" }, repository)).toThrow("HTTPS");
    expect(() => assignContinentalSlot({ ...base, teamName: "Por definir · Uruguay 1" }, repository)).toThrow("Por definir");
    expect(() => assignContinentalSlot({ ...base, slotId: "libertadores-chile-4" }, repository)).toThrow("registra ese partido");
  });
});

describe("partido por Chile 4", () => {
  it("expone a los dos clubes y registra ganador (Libertadores) y perdedor (para la Sudamericana)", () => {
    const { repository, edition } = prepared();
    const contenders = chile4MatchContenders(2027, null, repository)!;
    expect(contenders.map(c => c.name)).toEqual(["Chile 3", "Chile 8"]);
    const [next] = recordChile4Match({ tournamentId: edition.id, winnerKey: contenders[1].key, note: "Ganó 2–1 el 16-12-2026",
      sourceUrl: "https://www.anfp.cl/", universeId: null }, repository, now);
    expect(slotTeam(next, "libertadores-chile-4")).toMatchObject({ name: "Chile 8", continentalSlot: {
      status: "provisional", origin: { tournamentId: "primera-2026", teamId: "official-chile-8" },
      match: { winner: { teamId: "official-chile-8" }, loser: { teamId: "official-chile-3" } } } });
    expect(repository.findActivity().at(-1)?.summary).toContain("Chile 3 a la Sudamericana");
  });

  it("el resultado registrado alimenta el reparto de la Sudamericana", () => {
    const { repository, edition } = prepared();
    const contenders = chile4MatchContenders(2027, null, repository)!;
    recordChile4Match({ tournamentId: edition.id, winnerKey: contenders[0].key, note: "Ganó el 3.º", universeId: null }, repository, now);
    const sud = reviewContinentalSlotEdition({ ...input, cup: "sudamericana" }, repository);
    expect(sud.rows.find(r => r.slot.id === "sudamericana-chile-4")?.club?.name).toBe("Chile 8");
  });

  it("la Sudamericana creada después del partido lleva su registro y una corrección actualiza ambas ediciones", () => {
    const { repository, edition } = prepared();
    const contenders = chile4MatchContenders(2027, null, repository)!;
    recordChile4Match({ tournamentId: edition.id, winnerKey: contenders[0].key, note: "Ganó el 3.º", universeId: null }, repository, now);
    const sud = confirmContinentalSlotEdition(reviewContinentalSlotEdition({ ...input, cup: "sudamericana" }, repository), repository, true, ids, now);
    expect(slotTeam(sud, "sudamericana-chile-4")).toMatchObject({ name: "Chile 8", continentalSlot: {
      status: "provisional", manual: { note: "Ganó el 3.º" }, match: { winner: { teamId: "official-chile-3" }, loser: { teamId: "official-chile-8" } } } });
    const updated = recordChile4Match({ tournamentId: sud.id, winnerKey: contenders[1].key, note: "Corregido: ganó el 8.º", universeId: null }, repository, now);
    expect(updated).toHaveLength(2);
    const byCup = (cup: string) => repository.findAll().find(t => t.competitionId === `conmebol-${cup}`)!;
    expect(slotTeam(byCup("libertadores"), "libertadores-chile-4").name).toBe("Chile 8");
    expect(slotTeam(byCup("sudamericana"), "sudamericana-chile-4").name).toBe("Chile 3");
  });

  it("rechaza un ganador que no juega el partido", () => {
    const { repository, edition } = prepared();
    expect(() => recordChile4Match({ tournamentId: edition.id, winnerKey: "otro", note: "x", universeId: null }, repository))
      .toThrow("uno de los dos clubes");
  });
});
