// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { App } from "./app";

const teams = Array.from({ length: 8 }, (_, index) => ({
  id: `club-${index + 1}`,
  name: `Club ${String.fromCharCode(65 + index)}`,
}));
const tournament: Tournament = {
  id: "summary-2026",
  name: "Liga resumen",
  season: 2026,
  teams,
  legs: 1,
  format: "round-robin",
  competitionType: "league",
  tieBreakers: ["goalDifference", "goalsFor"],
  placementRules: { relegationPlaces: 2 },
  createdAt: "2026-01-01T00:00:00.000Z",
  matchdays: [
    {
      number: 1,
      leg: 1,
      fixtures: [
        { id: "a-b", homeTeamId: "club-1", awayTeamId: "club-2", result: { homeGoals: 2, awayGoals: 0 } },
        { id: "c-d", homeTeamId: "club-3", awayTeamId: "club-4", result: { homeGoals: 1, awayGoals: 0 } },
        { id: "e-f", homeTeamId: "club-5", awayTeamId: "club-6", result: { homeGoals: 1, awayGoals: 1 } },
        { id: "g-h", homeTeamId: "club-7", awayTeamId: "club-8", result: { homeGoals: 0, awayGoals: 1 } },
      ],
    },
    {
      number: 2,
      leg: 1,
      fixtures: [
        { id: "a-c", homeTeamId: "club-1", awayTeamId: "club-3" },
        { id: "b-d", homeTeamId: "club-2", awayTeamId: "club-4" },
        { id: "e-g", homeTeamId: "club-5", awayTeamId: "club-7" },
        { id: "f-h", homeTeamId: "club-6", awayTeamId: "club-8" },
      ],
    },
    {
      number: 3,
      leg: 1,
      fixtures: [
        { id: "a-d", homeTeamId: "club-1", awayTeamId: "club-4" },
        { id: "b-c", homeTeamId: "club-2", awayTeamId: "club-3" },
        { id: "e-h", homeTeamId: "club-5", awayTeamId: "club-8" },
        { id: "f-g", homeTeamId: "club-6", awayTeamId: "club-7" },
      ],
    },
  ],
};

beforeEach(() => {
  installTestWebLocks();
  localStorage.clear();
  const repository = new LocalStorageTournamentRepository(false);
  repository.save(tournament);
  repository.setActiveTournamentId(tournament.id);
});
afterEach(cleanup);

it("opens the tournament summary and separates its actions from the full table and match controls", async () => {
  await renderApplication(<App />);

  expect(await screen.findByRole("heading", { level: 1, name: "Liga resumen" })).toBeInTheDocument();
  const summary = screen.getByRole("region", { name: "Resumen del torneo" });
  expect(within(summary).getByText("Temporada")).toBeInTheDocument();
  expect(within(summary).getByText("Equipos").parentElement).toHaveTextContent("8");
  expect(within(summary).getByRole("heading", { name: "Próximo paso" })).toBeInTheDocument();
  expect(within(summary).getByText("4 de 12 partidos disputados")).toBeInTheDocument();
  expect(within(summary).getByText("Club G contra Club H")).toBeInTheDocument();
  expect(within(summary).getByText("Club A contra Club C")).toBeInTheDocument();
  expect(within(summary).getByRole("button", { name: "Ingresar resultado" })).toBeInTheDocument();
  expect(within(summary).getByRole("button")).toHaveClass("primary-button");
  expect(document.querySelector(".board-controls")).toBeNull();

  fireEvent.click(within(summary).getByRole("link", { name: "Ver tabla completa" }));
  const fullTable = await screen.findByRole("region", { name: "Tabla de posiciones" });
  expect(within(fullTable).getAllByRole("row")).toHaveLength(9);
  expect(document.querySelector(".board-controls")).toHaveAttribute("hidden");

  fireEvent.click(screen.getByRole("button", { name: "Resumen" }));
  fireEvent.click(await screen.findByRole("button", { name: "Ingresar resultado" }));
  expect(await screen.findByRole("group", { name: "Club A contra Club C" })).toBeInTheDocument();
  expect(screen.getByLabelText("Partidos con resultado")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Simular rueda" })).toBeInTheDocument();
});
