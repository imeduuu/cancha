// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within, type BoundFunctions, type queries } from "@testing-library/react";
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

const matchName = "Club Norte contra Club Sur";

async function openMatch() {
  await renderApplication(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Partidos" }));
  await screen.findByRole("group", { name: matchName });
}

/** La fila se vuelve a consultar en cada uso: la apertura del torneo puede montarla de nuevo. */
function currentMatch() {
  return within(screen.getByRole("group", { name: matchName }));
}

/**
 * Escribe un valor y espera a que quede en el input. Si la fila se montó de nuevo
 * entre la consulta y el evento, el cambio se perdió y se repite sobre la fila vigente.
 */
async function typeNumber(scope: () => BoundFunctions<typeof queries>, name: string, value: string) {
  await waitFor(() => {
    const input = scope().getByRole<HTMLInputElement>("spinbutton", { name });
    if (input.value !== value) fireEvent.change(input, { target: { value } });
    expect(scope().getByRole("spinbutton", { name })).toHaveValue(Number(value));
  });
}

it("un empate que exige penales muestra la tanda junto a Guardar y la guarda", async () => {
  await openMatch();
  expect(currentMatch().queryByRole("spinbutton", { name: "Penales de Club Norte" })).toBeNull();

  await typeNumber(currentMatch, "Goles de Club Norte", "0");
  await typeNumber(currentMatch, "Goles de Club Sur", "0");
  // Visible en la fila, sin abrir el detalle del partido.
  const resolutionName = fixtureCopy.resolutionGroup("Club Norte", "Club Sur");
  await currentMatch().findByRole("group", { name: resolutionName });
  const resolution = () => within(currentMatch().getByRole("group", { name: resolutionName }));
  expect(resolution().getByText(fixtureCopy.penaltiesNeeded)).toBeVisible();
  await typeNumber(resolution, "Penales de Club Norte", "5");
  await typeNumber(resolution, "Penales de Club Sur", "4");
  fireEvent.click(currentMatch().getByRole("button", { name: "Guardar" }));

  await waitFor(() => expect(new LocalStorageTournamentRepository(false).findAll()[0].matchdays[0].fixtures[0].result)
    .toEqual({ homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 5, awayGoals: 4 } }));
});

it("el detalle del partido enlaza la corrección documentada de la fuente", async () => {
  await openMatch();
  fireEvent.click(currentMatch().getByRole("button", { name: /^Acciones del partido:/ }));
  fireEvent.click(await currentMatch().findByRole("button", { name: "Detalle" }));
  const detail = within(await currentMatch().findByRole("region", { name: `Detalle del partido: ${matchName}` }));
  expect(detail.getByText(new RegExp(provenanceLabels.documentedSupplement))).toBeInTheDocument();
  expect(detail.getByRole("link", { name: "Nota oficial de prueba" })).toHaveAttribute("href", "https://example.org/nota");
});
