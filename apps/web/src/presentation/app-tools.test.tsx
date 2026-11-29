// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { App } from "./app";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { closureLeague } from "@cancha/core/test-utils/season-closure-fixtures";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";

beforeEach(() => {
  localStorage.clear();
  installTestWebLocks();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("shows grouped tool cards, opens each tool route and returns to the index", async () => {
  const tournament = closureLeague();
  const repository = new LocalStorageTournamentRepository(false);
  repository.save(tournament);
  repository.setActiveTournamentId(tournament.id);
  await renderApplication(<App />);

  fireEvent.click(screen.getByRole("button", { name: "Herramientas" }));
  const groups = [
    {name: "Calendario", tools: [
      {name: "Ver calendario", route: "calendario"},
      {name: "Programar calendario", route: "programacion"},
      {name: "Pendientes de la temporada", route: "pendientes"},
    ]},
    {name: "Reglas y decisiones", tools: [
      {name: "Decisiones deportivas", route: "decisiones"},
      {name: "Revisar reglamentos", route: "reglamentos"},
      {name: "Incidencias de fuentes", route: "incidencias"},
      {name: "Asociaciones y afiliaciones", route: "asociaciones"},
    ]},
    {name: "Sorteos y cruces", tools: [{name: "Sorteos y cruces", route: "sorteos"}]},
    {name: "Historia y archivo", tools: [
      {name: "Archivo histórico", route: "archivo"},
      {name: "Historial de actividad", route: "actividad"},
    ]},
    {name: "Cierre de temporada", tools: [
      {name: "Cerrar temporada", route: "cierre"},
      {name: "Simular temporadas", route: "simulacion"},
    ]},
    {name: "Diagnóstico de datos", tools: [{name: "Revisar datos", route: "diagnostico"}]},
  ] as const;

  for (const group of groups) {
    expect(screen.getByRole("region", { name: "Herramientas del torneo" }))
      .toHaveTextContent(group.name);
    for (const tool of group.tools) {
      const card = screen.getByRole("article", { name: tool.name });
      expect(card.querySelector("p")?.textContent).toBeTruthy();
      fireEvent.click(within(card).getByRole("button", { name: "Abrir" }));
      expect(window.location.pathname).toBe(`/torneos/${tournament.id}/herramientas/${tool.route}`);
      fireEvent.click(screen.getByRole("button", { name: "Volver a herramientas" }));
      expect(await screen.findByRole("region", { name: "Herramientas del torneo" })).toBeInTheDocument();
    }
  }
});

it("reports a successful read-only diagnostic for a valid tournament", async () => {
  const tournament = closureLeague();
  const repository = new LocalStorageTournamentRepository(false);
  repository.save(tournament);
  repository.setActiveTournamentId(tournament.id);
  await renderApplication(<App />);

  fireEvent.click(screen.getByRole("button", { name: "Herramientas" }));
  const card = screen.getByRole("article", { name: "Revisar datos" });
  fireEvent.click(within(card).getByRole("button", { name: "Abrir" }));

  expect(await screen.findByRole("status")).toHaveTextContent("No se encontraron problemas");
  expect(window.location.pathname).toBe(`/torneos/${tournament.id}/herramientas/diagnostico`);
});
