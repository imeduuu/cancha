import { describe, expect, it } from "vitest";
import type { ActivityEvent } from "../../domain/entities/activity-event";
import type { Tournament } from "../../domain/entities/tournament";
import { clubNames, knockoutCup, rankedLeague } from "../../test-utils/continental-slot-fixtures";
import { confirmSeasonClosure, reviewSeasonClosure } from "../use-cases/confirm-season-closure";
import { confirmContinentalSlotEdition, reviewContinentalSlotEdition } from "../use-cases/prepare-continental-slots";
import { continentalPlanState } from "./continental-projection";
import { InMemoryTournamentRepository } from "./in-memory-library";
import { describeRulesDrift, rulesUpdateImpact, seasonPreparationRulesReviews } from "./official-rules-drift";
import { evaluateSeasonClosure } from "./season-closure";

const league = (id: string, competitionId: string, names: readonly string[]): Tournament => ({
  ...rankedLeague(id, competitionId, names), format: "round-robin", competitionType: "league",
  competitionRules: { season: 2026, verification: { standings: "verified", placements: "verified" } },
});
const simulated = (t: Tournament): ActivityEvent => ({ id: `sim-${t.id}`, action: "matches-simulated", tournamentId: t.id,
  tournamentName: t.name, summary: "Simulación de prueba", occurredAt: t.createdAt });

/** Liga de Primera 2026 closed, the Libertadores 2027 prepared from it and its 2027 season planned. */
function preparedLibrary() {
  const primera = { ...league("primera-2026", "anfp-liga-primera", clubNames("Chile", 16)), name: "Liga de Primera 2026" };
  const tournaments = [
    primera,
    knockoutCup("liga-2026", "anfp-copa-de-la-liga", ["Chile 7", "Chile 9", "Chile 12", "Chile 13"]),
    knockoutCup("copa-chile-2026", "anfp-copa-chile", ["Chile 8", "Chile 10", "Chile 14", "Chile 15"]),
  ];
  const repository = new InMemoryTournamentRepository({ tournaments, activity: tournaments.map(simulated), activeTournamentId: null });
  confirmSeasonClosure(reviewSeasonClosure(primera.id, null, repository), null, repository, true);
  let id = 0;
  confirmContinentalSlotEdition(reviewContinentalSlotEdition({ cup: "libertadores", edition: 2027, universeId: null }, repository),
    repository, true, () => `id-${++id}`, () => new Date("2026-12-08T12:00:00.000Z"));
  const next: Tournament = { ...league("primera-2027", "anfp-liga-primera", clubNames("Chile", 16)), name: "Liga de Primera 2027",
    season: 2027, matchdays: [], competitionRules: { season: 2027, verification: { standings: "pending", placements: "pending" } },
    seasonPreparation: { schemaVersion: 1, sourceTournamentIds: [primera.id], plannedParticipants: clubNames("Chile", 16), calendarReviews: [] } };
  repository.save(next);
  return { repository, primera: repository.findAll().find(t => t.id === primera.id)! };
}

describe("reglas desactualizadas de un torneo guardado", () => {
  it("describe sólo lo que cambia respecto de la ficha vigente", () => {
    const { primera } = preparedLibrary();
    expect(describeRulesDrift(primera, primera)).toBeUndefined();
    const drift = describeRulesDrift(primera, { ...primera, tieBreakers: ["wins", "goalDifference"],
      placementRules: { championPlaces: 1, sudamericanaPlaces: { from: 6, to: 11 } } });
    expect(drift?.kinds).toEqual(["tie-breakers", "zones"]);
    expect(drift?.after.tieBreakers).toEqual(["wins", "goalDifference"]);
  });

  it("nombra el cierre confirmado, la edición continental y la temporada siguiente que deberán revisarse", () => {
    const { repository, primera } = preparedLibrary();
    const tournaments = repository.findAll();
    const activity = repository.findActivity();
    const libertadores = tournaments.find(t => t.name === "Copa Libertadores 2027")!;
    expect(evaluateSeasonClosure(primera, tournaments, activity, null).confirmed).toBe(true);
    expect(continentalPlanState(libertadores.continentalPlans!.at(-1)!, tournaments, activity)).not.toMatch(/^Desactualizada/);

    // New zones: the table's classification changes, though no result does.
    const updated: Tournament = { ...primera, placementRules: { championPlaces: 1, libertadoresPlaces: { from: 1, to: 2 }, relegationPlaces: 2 } };
    const impact = rulesUpdateImpact(primera, updated, tournaments, activity);
    expect(impact.standingsChange).toBe(true);
    expect(impact.dependents).toEqual([
      { kind: "closure", tournamentId: "primera-2026", tournamentName: "Liga de Primera 2026" },
      { kind: "continental", tournamentId: libertadores.id, tournamentName: "Copa Libertadores 2027" },
      { kind: "next-season", tournamentId: "primera-2027", tournamentName: "Liga de Primera 2027" },
    ]);
    // Nothing was written: the pieces stay as they are until the rules are updated.
    expect(repository.findAll()).toEqual(tournaments);
  });

  it("sin cambios en la tabla no marca la temporada siguiente", () => {
    const { repository, primera } = preparedLibrary();
    // Other tie-breakers that leave the order as it is (no team is level on points).
    const impact = rulesUpdateImpact(primera, { ...primera, tieBreakers: ["goalsFor", "goalDifference"] },
      repository.findAll(), repository.findActivity());
    expect(impact.standingsChange).toBe(false);
    expect(impact.dependents.map(d => d.kind)).toEqual(["closure", "continental"]);
  });

  it("la temporada preparada queda marcada por el historial, sin reescribirla", () => {
    const { repository } = preparedLibrary();
    const next = repository.findAll().find(t => t.id === "primera-2027")!;
    const event: ActivityEvent = { id: "refresh", action: "tournament-imported", tournamentId: "primera-2026",
      tournamentName: "Liga de Primera 2026", summary: "Actualizado", occurredAt: "2026-12-09T10:00:00.000Z",
      after: { mode: "official-refresh", rulesUpdated: { kinds: ["zones"], before: { tieBreakers: [] }, after: { tieBreakers: [] },
        standingsChange: true, dependents: [{ kind: "next-season", tournamentId: "primera-2027", tournamentName: "Liga de Primera 2027" }] } } };
    expect(seasonPreparationRulesReviews(next, repository.findAll(), repository.findActivity())).toEqual([]);
    expect(seasonPreparationRulesReviews(next, repository.findAll(), [...repository.findActivity(), event])).toEqual([
      { sourceTournamentId: "primera-2026", sourceName: "Liga de Primera 2026", at: "2026-12-09T10:00:00.000Z" },
    ]);
  });
});
