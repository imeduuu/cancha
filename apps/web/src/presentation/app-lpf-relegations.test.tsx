// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { annualLpf, clubId, clubNames, knockoutCup } from "@cancha/core/test-utils/continental-slot-fixtures";
import { confirmSeasonClosure, reviewSeasonClosure } from "@cancha/core/application/use-cases/confirm-season-closure";
import { App } from "./app";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";

beforeEach(() => {localStorage.clear();installTestWebLocks();});
afterEach(() => {cleanup();vi.restoreAllMocks();});

/** A simulated Liga Profesional 2026 without the 2024 and 2025 seasons, its closure confirmed, and the Copa Argentina. */
function seed() {
  const lpf: Tournament = { ...annualLpf(clubNames("Pampa", 30), "Pampa 1", "Pampa 2"), importCoverage: "unknown" };
  const repo = new LocalStorageTournamentRepository(false);
  repo.save(knockoutCup("copa-argentina-2026", "afa-copa-argentina", ["Pampa 12", "Pampa 20", "Pampa 3", "Pampa 7"]));
  repo.save(lpf);
  repo.recordActivity({ id: "sim-lpf", action: "matches-simulated", tournamentId: lpf.id, tournamentName: lpf.name,
    summary: "Simulación de prueba", occurredAt: lpf.createdAt });
  confirmSeasonClosure(reviewSeasonClosure(lpf.id, null, repo), null, repo, true);
  return repo;
}
async function openClosure() {
  fireEvent.click(screen.getByRole("button", { name: "Herramientas" }));
  fireEvent.click(within(screen.getByRole("article", { name: "Cerrar temporada" })).getByRole("button", { name: "Abrir" }));
  const center = await screen.findByRole("region", { name: "Revisar y cerrar temporada" });
  fireEvent.change(within(center).getByLabelText("Competición y temporada para cierre"), { target: { value: "arg-liga-profesional-2026" } });
  return center;
}

it("sin promedios asigna Argentina 1–3, dice qué temporadas faltan y registra los descensos oficiales con su documento", async () => {
  const repo = seed();
  await renderApplication(<App />);
  const center = await openClosure();

  const panel = await within(center).findByRole("region", { name: "Cupos de la Copa Libertadores 2027" });
  fireEvent.click(within(panel).getByRole("button", { name: "Preparar Libertadores 2027" }));
  const table = within(panel).getByRole("table", { name: "Cupos revisados de la Copa Libertadores 2027" });
  expect(within(table).getByRole("rowheader", { name: "Argentina 1" }).closest("tr")).toHaveTextContent("Argentina 1Pampa 1Provisional");
  expect(within(table).getByRole("rowheader", { name: "Argentina 3" }).closest("tr")).toHaveTextContent("Pampa 12");
  expect(within(table).getByRole("rowheader", { name: "Argentina 4" }).closest("tr"))
    .toHaveTextContent("Para calcular los promedios faltan las temporadas 2024 y 2025 de la Liga Profesional.");
  fireEvent.click(within(panel).getByRole("button", { name: "Cancelar revisión de cupos" }));

  const form = within(center).getByRole("region", { name: "Descensos oficiales 2026" });
  expect(within(form).getByText("Falta la temporada 2024 de la Liga Profesional para los promedios: no está en la biblioteca.")).toBeInTheDocument();
  fireEvent.change(within(form).getByLabelText("Desciende por promedios"), { target: { value: clubId("Pampa 27") } });
  fireEvent.change(within(form).getByLabelText("Desciende por la tabla anual"), { target: { value: clubId("Pampa 30") } });
  fireEvent.change(within(form).getByLabelText("Enlace al documento (HTTPS, afa.com.ar o ligaprofesional.ar)"),
    { target: { value: "https://www.ligaprofesional.ar/notas/descensos-2026" } });
  fireEvent.change(within(form).getByLabelText("Referencia del documento"), { target: { value: "Comunicado LPF de descensos" } });
  fireEvent.click(within(form).getByRole("button", { name: "Registrar descensos oficiales" }));
  expect(await within(form).findByRole("alert")).toHaveTextContent("Confirma que los clubes coinciden con el documento oficial");

  fireEvent.click(within(form).getByLabelText("Comprobé los dos clubes en el documento oficial"));
  fireEvent.click(within(form).getByRole("button", { name: "Registrar descensos oficiales" }));
  expect(await within(form).findByRole("status")).toHaveTextContent("Descensos oficiales registrados.");
  expect(within(form).getByText(/Descensos registrados: Pampa 27 \(promedios\) y Pampa 30 \(tabla anual\)\./)).toBeInTheDocument();
  const saved = repo.findAll().find(t => t.id === "arg-liga-profesional-2026")!;
  expect(saved.officialResolutions?.[0]).toMatchObject({ scope: "lpf-relegations", orderedTeamIds: [clubId("Pampa 27"), clubId("Pampa 30")],
    source: { reference: "Comunicado LPF de descensos" } });
  expect(within(center).getByText(/Descensos calculados \(simulado, no oficial\): Pampa 27/)).toBeInTheDocument();
});
