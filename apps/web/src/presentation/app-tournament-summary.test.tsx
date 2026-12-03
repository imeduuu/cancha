// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { App } from "./app";
import { createAscensoWithPublishedSemifinals } from "@cancha/core/test-utils/chilean-ascenso-fixtures";
import { divisionFixture } from "@cancha/core/domain/services/second-division-test-fixtures";
import { advanceTournamentProgress } from "@cancha/core/application/use-cases/advance-tournament-progress";

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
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
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function(this: HTMLDialogElement) { this.setAttribute("open", ""); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function(this: HTMLDialogElement) { this.removeAttribute("open"); } });
  const repository = new LocalStorageTournamentRepository(false);
  repository.save(tournament);
  repository.setActiveTournamentId(tournament.id);
});
afterEach(() => {
  cleanup();
  for (const [key, descriptor] of [["showModal", originalShowModal], ["close", originalClose]] as const) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, key, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, key);
  }
});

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
  const controls = document.querySelector<HTMLElement>(".simulation-controls");
  if (!controls) throw new Error("No se encontraron los controles de simulación.");
  expect(within(controls).getByRole("button", { name: "Simular" })).toBeInTheDocument();
});

it("previews the selected simulation and reports completed changes", async () => {
  const repository = new LocalStorageTournamentRepository(false);
  await renderApplication(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Partidos" }));
  const controls = document.querySelector<HTMLElement>(".simulation-controls");
  if (!controls) throw new Error("No se encontraron los controles de simulación.");
  fireEvent.click(within(controls).getByRole("button", { name: "Simular" }));

  const dialog = await screen.findByRole("dialog", { name: "Prepara la simulación" });
  expect(within(dialog).getByText("¿Hasta dónde?")).toBeInTheDocument();
  expect(within(dialog).getByText("¿Y los partidos que ya tienen resultado?")).toBeInTheDocument();
  expect(within(dialog).getByText("Se simularán 4 partidos.")).toBeInTheDocument();

  fireEvent.click(within(dialog).getByLabelText("Todo el campeonato"));
  fireEvent.click(within(dialog).getByLabelText("Volver a simularlos"));
  expect(within(dialog).getByText("Se simularán 12 partidos.")).toBeInTheDocument();
  expect(within(dialog).getByText("Se reemplazarán los resultados de 4 partidos.")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  expect(repository.findAll()[0].matchdays.flatMap((day) => day.fixtures).filter((fixture) => fixture.result)).toHaveLength(4);

  fireEvent.click(within(controls).getByRole("button", { name: "Simular" }));
  const confirmation = await screen.findByRole("dialog", { name: "Prepara la simulación" });
  fireEvent.click(within(confirmation).getByLabelText("Todo el campeonato"));
  fireEvent.click(within(confirmation).getByRole("button", { name: "Confirmar simulación" }));
  // Reemplazar resultados es destructivo: pide una confirmación explícita.
  let overwrite = await screen.findByRole("dialog", { name: "¿Reemplazar resultados?" });
  expect(within(overwrite).getByText(/Se volverán a simular 4 partidos que ya tienen resultado/)).toBeInTheDocument();
  fireEvent.click(within(overwrite).getByRole("button", { name: "Cancelar" }));
  expect(repository.findAll()[0].matchdays.flatMap((day) => day.fixtures).filter((fixture) => fixture.result)).toHaveLength(4);

  fireEvent.click(within(controls).getByRole("button", { name: "Simular" }));
  const again = await screen.findByRole("dialog", { name: "Prepara la simulación" });
  fireEvent.click(within(again).getByLabelText("Todo el campeonato"));
  fireEvent.click(within(again).getByRole("button", { name: "Confirmar simulación" }));
  overwrite = await screen.findByRole("dialog", { name: "¿Reemplazar resultados?" });
  fireEvent.click(within(overwrite).getByRole("button", { name: "Sí, reemplazar resultados" }));
  expect(await screen.findByText("Se simularon 12 partidos; se reemplazaron 4 resultados existentes.")).toHaveAttribute("role", "status");
  expect(repository.findAll()[0].matchdays.flatMap((day) => day.fixtures).filter((fixture) => fixture.result)).toHaveLength(12);
});

it("pide confirmar antes de volver a simular un partido que ya tiene resultado y lo anuncia al terminar", async () => {
  const repository = new LocalStorageTournamentRepository(false);
  await renderApplication(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Partidos" }));
  const played = await screen.findByRole("group", { name: "Club A contra Club B" });
  fireEvent.click(within(played).getByRole("button", { name: /^Acciones del partido:/ }));
  fireEvent.click(within(played).getByRole("button", { name: "Simular" }));

  let overwrite = await screen.findByRole("dialog", { name: "¿Reemplazar resultados?" });
  expect(within(overwrite).getByText(/Se volverán a simular 1 partido que ya tiene resultado/)).toBeInTheDocument();
  fireEvent.click(within(overwrite).getByRole("button", { name: "Cancelar" }));
  expect(repository.findAll()[0].matchdays[0].fixtures[0].result).toEqual({ homeGoals: 2, awayGoals: 0 });

  fireEvent.click(within(played).getByRole("button", { name: /^Acciones del partido:/ }));
  fireEvent.click(within(played).getByRole("button", { name: "Simular" }));
  overwrite = await screen.findByRole("dialog", { name: "¿Reemplazar resultados?" });
  fireEvent.click(within(overwrite).getByRole("button", { name: "Sí, reemplazar resultados" }));
  const notice = await screen.findByText("Se simularon 1 partido; se reemplazaron 1 resultado existente.");
  expect(notice).toHaveAttribute("role", "status");
  expect(notice.closest(".toast-region")).toHaveAttribute("aria-live", "polite");
});

function seedOnly(seeded: Tournament) {
  localStorage.clear();
  const repository = new LocalStorageTournamentRepository(false);
  repository.save(seeded);
  repository.setActiveTournamentId(seeded.id);
  return repository;
}

async function summaryTable() {
  const summary = await screen.findByRole("region", { name: "Resumen del torneo" });
  const card = within(summary).getByRole("heading", { name: "Tabla resumida" }).closest("section")!;
  return within(card as HTMLElement);
}

it("Liga de Ascenso: la tabla resumida es la de la fase regular durante la definición del título", async () => {
  seedOnly(createAscensoWithPublishedSemifinals());
  await renderApplication(<App />);
  const table = await summaryTable();
  expect(table.getByText("Fase regular")).toBeInTheDocument();
  // Los primeros de los 16 clubes, no sólo los dos que juegan la definición.
  expect(table.getByText("Equipo 03")).toBeInTheDocument();
  expect(table.getByText("Equipo 05")).toBeInTheDocument();
});

it("Liga de Ascenso: la tabla resumida sigue visible con la Liguilla en curso", async () => {
  const pending = createAscensoWithPublishedSemifinals();
  const decided: Tournament = {
    ...pending,
    matchdays: pending.matchdays.map(day => day.phaseName !== "Definición del título" ? day : {
      ...day,
      fixtures: day.fixtures.map(fixture => ({ ...fixture, result: fixture.homeTeamId === "team-01"
        ? { homeGoals: 1, awayGoals: 0 } : { homeGoals: 0, awayGoals: 1 } })),
    }),
  };
  seedOnly(decided);
  await renderApplication(<App />);
  const table = await summaryTable();
  expect(table.getByText("Fase regular")).toBeInTheDocument();
  expect(table.getByText("Equipo 05")).toBeInTheDocument();
});

it("Série B: la tabla resumida muestra la fase regular", async () => {
  seedOnly(advanceTournamentProgress(divisionFixture("brasil")));
  await renderApplication(<App />);
  const table = await summaryTable();
  expect(table.getByText("Fase regular")).toBeInTheDocument();
  expect(table.getByText("Test Club 0")).toBeInTheDocument();
});

it("Liga de Ascenso: simular la definición respeta la Liguilla publicada y lo avisa", async () => {
  seedOnly(createAscensoWithPublishedSemifinals());
  await renderApplication(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Ingresar resultado" }));
  const decider = await screen.findByRole("group", { name: /^Equipo 0[12] contra Equipo 0[12]$/ });
  fireEvent.click(within(decider).getByRole("button", { name: /^Acciones del partido:/ }));
  fireEvent.click(within(decider).getByRole("button", { name: "Simular" }));
  expect(await screen.findByText(
    "Se simularon 1 partido. La Liguilla publicada ya incluye a Equipo 02 en semifinales, así que Equipo 01 ganó la definición. La simulación respetó ese resultado.",
  )).toHaveAttribute("role", "status");
});
