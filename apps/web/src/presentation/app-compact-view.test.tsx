// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { App } from "./app";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { closureCup, closureLeague } from "@cancha/core/test-utils/season-closure-fixtures";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { generateRoundRobinSchedule } from "@cancha/core/domain/services/round-robin-scheduler";
import { compactViewportQuery } from "./use-compact-viewport";

/** Liga sin resultados: simular un partido no pide confirmación para reemplazar. */
function freshLeague(): Tournament {
  const teams = ["Alfa", "Beta", "Gamma", "Delta"].map((name, index) => ({ id: `compact-${index}`, name }));
  return { id: "compact-league", name: "Liga compacta", season: 2026, teams, legs: 2, tieBreakers: ["goalDifference", "goalsFor"],
    createdAt: "2026-01-01T00:00:00.000Z", matchdays: generateRoundRobinSchedule(teams, 2) };
}

/** jsdom no trae `matchMedia`: aquí se simula una pantalla angosta (móvil). */
function stubCompactViewport() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === compactViewportQuery, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }));
}

async function openMatches(tournament: Tournament) {
  const repository = new LocalStorageTournamentRepository(false);
  repository.save(tournament);
  repository.setActiveTournamentId(tournament.id);
  await renderApplication(<App />);
  fireEvent.click(within(screen.getByRole("navigation", { name: "Secciones del torneo" }))
    .getByRole("button", { name: "Partidos" }));
}

beforeEach(() => {
  localStorage.clear();
  installTestWebLocks();
  stubCompactViewport();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("en móvil agrupa las herramientas de la vista en un desplegable que se cierra al elegir o con Escape", async () => {
  await openMatches(closureLeague());
  const toggle = await screen.findByRole("button", { name: "Herramientas de esta vista" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("button", { name: "Ver calendario" })).not.toBeInTheDocument();

  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const menu = document.getElementById(toggle.getAttribute("aria-controls")!)!;
  for (const name of ["Ver calendario", "Programar calendario", "Pendientes de la temporada", "Historial de actividad"])
    expect(within(menu).getByRole("button", { name })).toBeVisible();

  fireEvent.keyDown(toggle, { key: "Escape" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");

  fireEvent.click(toggle);
  fireEvent.click(within(menu).getByRole("button", { name: "Ver calendario" }));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(await screen.findByRole("region", { name: /^Calendario de / })).toBeInTheDocument();
});

it("en móvil la descripción del formato queda en «Más información»", async () => {
  await openMatches(closureCup());
  const note = await screen.findByText(/Se muestra únicamente la etapa seleccionada/);
  const details = note.closest("details");
  expect(details).not.toBeNull();
  expect(details).not.toHaveAttribute("open");
  expect(within(details!).getByText("Más información").tagName).toBe("SUMMARY");
});

it("en móvil la confirmación de guardado es sólo un aviso breve", async () => {
  await openMatches(freshLeague());
  const fixture = (await screen.findAllByRole("group", { name: / contra / }))[0];
  fireEvent.click(within(fixture).getByRole("button", { name: /^Acciones del partido:/ }));
  fireEvent.click(within(fixture).getByRole("button", { name: "Simular" }));
  expect(await screen.findByText(/^Se simul/)).toBeInTheDocument();
  expect(screen.queryByText(/Cambio guardado en este dispositivo/)).not.toBeInTheDocument();
  // La simulación ya dio su propio aviso: no se reemplaza por la confirmación genérica.
  expect(screen.getAllByRole("status").filter(item => item.classList.contains("toast-message"))).toHaveLength(1);
});
