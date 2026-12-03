// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { fixtureCopy, provenanceLabels } from "./copy";
import { App } from "./app";

const tournament: Tournament = {
  id: "definicion-2026",
  name: "Definición de prueba",
  season: 2026,
  teams: [{ id: "a", name: "Club Norte" }, { id: "b", name: "Club Sur" }],
  legs: 1,
  format: "round-robin",
  competitionType: "league",
  tieBreakers: ["goalDifference"],
  createdAt: "2026-01-01T00:00:00.000Z",
  matchdays: [{
    number: 1,
    leg: 1,
    fixtures: [{
      id: "final",
      homeTeamId: "a",
      awayTeamId: "b",
      knockoutResolution: "penalties",
      sourceSupplement: {
        reference: "Nota oficial de prueba",
        documentUrl: "https://example.org/nota",
      },
    }],
  }],
};

beforeEach(() => {
  installTestWebLocks();
  localStorage.clear();
  const repository = new LocalStorageTournamentRepository(false);
  repository.save(tournament);
  repository.setActiveTournamentId(tournament.id);
});
afterEach(cleanup);

async function openMatch() {
  await renderApplication(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Partidos" }));
  return within(await screen.findByRole("group", { name: "Club Norte contra Club Sur" }));
}

it("un empate que exige penales muestra la tanda junto a Guardar y la guarda", async () => {
  const match = await openMatch();
  expect(match.queryByRole("spinbutton", { name: "Penales de Club Norte" })).toBeNull();

  fireEvent.change(match.getByRole("spinbutton", { name: "Goles de Club Norte" }), { target: { value: "0" } });
  fireEvent.change(match.getByRole("spinbutton", { name: "Goles de Club Sur" }), { target: { value: "0" } });
  // Visible en la fila, sin abrir el detalle del partido.
  const resolution = within(match.getByRole("group", { name: fixtureCopy.resolutionGroup("Club Norte", "Club Sur") }));
  expect(resolution.getByText(fixtureCopy.penaltiesNeeded)).toBeVisible();
  fireEvent.change(resolution.getByRole("spinbutton", { name: "Penales de Club Norte" }), { target: { value: "5" } });
  fireEvent.change(resolution.getByRole("spinbutton", { name: "Penales de Club Sur" }), { target: { value: "4" } });
  fireEvent.click(match.getByRole("button", { name: "Guardar" }));

  await waitFor(() => expect(new LocalStorageTournamentRepository(false).findAll()[0].matchdays[0].fixtures[0].result)
    .toEqual({ homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 5, awayGoals: 4 } }));
});

it("el detalle del partido enlaza la corrección documentada de la fuente", async () => {
  const match = await openMatch();
  fireEvent.click(match.getByRole("button", { name: /^Acciones del partido:/ }));
  fireEvent.click(match.getByRole("button", { name: "Detalle" }));
  const detail = within(match.getByRole("region", { name: "Detalle del partido: Club Norte contra Club Sur" }));
  expect(detail.getByText(new RegExp(provenanceLabels.documentedSupplement))).toBeInTheDocument();
  expect(detail.getByRole("link", { name: "Nota oficial de prueba" })).toHaveAttribute("href", "https://example.org/nota");
});
