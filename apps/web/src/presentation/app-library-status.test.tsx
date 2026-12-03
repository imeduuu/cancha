// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { advanceChileanAscensoPlayoff } from "@cancha/core/domain/services/chilean-ascenso-playoff-progression";
import { applyCompetitionRulesConfiguration } from "@cancha/core/domain/services/competition-rules";
import { getTournamentCompletionStatus } from "@cancha/core/domain/services/tournament-history";
import {
  createAscensoWithFinalPending,
  setAscensoStageResults,
} from "@cancha/core/test-utils/chilean-ascenso-fixtures";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { App } from "./app";

/**
 * Liga de Ascenso 2026 con la Liguilla terminada y las reglas tal como llegan al importar (tabla sin
 * verificar). Al guardarla se agrega el descenso oficial, que en este fixture queda empatado.
 */
function finishedAscenso() {
  const configured = applyCompetitionRulesConfiguration({
    ...createAscensoWithFinalPending(), season: 2026, competitionId: "anfp-liga-de-ascenso",
  });
  return advanceChileanAscensoPlayoff(setAscensoStageResults(
    configured, "Final", { homeGoals: 1, awayGoals: 0 }, { homeGoals: 0, awayGoals: 2 }));
}

beforeEach(() => {
  installTestWebLocks();
  localStorage.clear();
});
afterEach(cleanup);

it("una temporada completa con campeón aparece como Finalizado, no como Indeterminado", async () => {
  const tournament = finishedAscenso();
  // Con las reglas sin verificar el campeón no está acreditado, pero la temporada sí terminó.
  expect(getTournamentCompletionStatus(tournament)).toBe("Indeterminado");
  expect(getTournamentCompletionStatus(tournament, "sporting")).toBe("Finalizado");
  const repository = new LocalStorageTournamentRepository(false);
  repository.save(tournament);
  repository.setActiveTournamentId(tournament.id);

  await renderApplication(<App />, { start: "home" });
  const card = within(await screen.findByRole("listitem", { name: tournament.name }));
  expect(card.getByText("Finalizado")).toHaveClass("tournament-status", "finished");
  expect(card.queryByText("Indeterminado")).toBeNull();
  // El descenso empatado sigue pendiente, pero no oculta al campeón.
  const stored = repository.findAll()[0];
  expect(stored.placementRules?.relegationPlaces).toBe(1);
  expect(getTournamentCompletionStatus(stored, "sporting")).toBe("Finalizado");
});
