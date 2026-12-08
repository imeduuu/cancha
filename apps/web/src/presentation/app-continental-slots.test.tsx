// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { clubNames, knockoutCup, rankedLeague } from "@cancha/core/test-utils/continental-slot-fixtures";
import { confirmSeasonClosure, reviewSeasonClosure } from "@cancha/core/application/use-cases/confirm-season-closure";
import { App } from "./app";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";

beforeEach(() => {localStorage.clear();installTestWebLocks();});
afterEach(() => {cleanup();vi.restoreAllMocks();});

/** Chile 2026: Liga de Primera with confirmed closure and both national cups (Andino 3 and Andino 8 play for Chile 4). */
function seed() {
  const primera: Tournament = { ...rankedLeague("primera-2026", "anfp-liga-primera", clubNames("Andino", 16)), name: "Liga de Primera 2026",
    format: "round-robin", competitionType: "league", competitionRules: { season: 2026, verification: { standings: "verified", placements: "verified" } } };
  const repo = new LocalStorageTournamentRepository(false);
  repo.save(knockoutCup("liga-2026", "anfp-copa-de-la-liga", ["Andino 7", "Andino 9", "Andino 12", "Andino 13"]));
  repo.save(knockoutCup("copa-chile-2026", "anfp-copa-chile", ["Andino 8", "Andino 10", "Andino 14", "Andino 15"]));
  repo.save(primera);
  repo.recordActivity({ id: "sim-primera", action: "matches-simulated", tournamentId: primera.id, tournamentName: primera.name,
    summary: "Simulación de prueba", occurredAt: primera.createdAt });
  confirmSeasonClosure(reviewSeasonClosure(primera.id, null, repo), null, repo, true);
  return repo;
}
async function openClosure() {
  fireEvent.click(screen.getByRole("button", { name: "Herramientas" }));
  fireEvent.click(within(screen.getByRole("article", { name: "Cerrar temporada" })).getByRole("button", { name: "Abrir" }));
  const center = await screen.findByRole("region", { name: "Revisar y cerrar temporada" });
  fireEvent.change(within(center).getByLabelText("Competición y temporada para cierre"), { target: { value: "primera-2026" } });
  return within(center).findByRole("region", { name: "Cupos de la Copa Libertadores 2027" });
}
const edition = (repo: LocalStorageTournamentRepository) => repo.findAll().find(t => t.competitionId === "conmebol-libertadores")!;
const slot = (t: Tournament, id: string) => t.teams.find(team => team.continentalSlot?.slotId === id)!;

it("prepara la Libertadores 2027 desde el Centro de cierre, con advertencias y cupos «Por definir» con su etiqueta completa", async () => {
  const repo = seed();
  await renderApplication(<App />);
  const panel = await openClosure();
  const before = JSON.stringify(repo.findAll());
  fireEvent.click(within(panel).getByRole("button", { name: "Preparar Libertadores 2027" }));
  const review = within(panel).getByLabelText("Revisión de cupos de la Copa Libertadores 2027");
  expect(within(review).getByText("3 verificados · 0 provisionales · 44 por definir.")).toBeInTheDocument();
  expect(within(review).getByRole("list", { name: "Advertencias de los cupos" })).toHaveTextContent("44 cupos quedan «Por definir»");
  const table = within(review).getByRole("table", { name: "Cupos revisados de la Copa Libertadores 2027" });
  expect(within(table).getByRole("rowheader", { name: "Campeón de la Libertadores 2026" })).toBeInTheDocument();
  expect(within(table).getByRole("rowheader", { name: "Chile 1" }).closest("tr")).toHaveTextContent("Andino 1");
  expect(JSON.stringify(repo.findAll())).toBe(before);

  fireEvent.click(within(review).getByRole("button", { name: "Crear Copa Libertadores 2027" }));
  expect(await within(panel).findByRole("status")).toHaveTextContent("Se creó la Copa Libertadores 2027 con 3 clubes y 44 cupos por definir.");
  const created = edition(repo);
  expect(created.teams).toHaveLength(47);
  expect(slot(created, "libertadores-campeon-libertadores").name).toBe("Por definir · Campeón CL 2026");
  const participants = within(panel).getByRole("table", { name: "Participantes de la Copa Libertadores 2027" });
  expect(within(participants).getByRole("rowheader", { name: "Campeón de la Libertadores 2026" }).closest("tr")).toHaveTextContent("Por definir");
  expect(within(participants).queryByText("Por definir · Campeón CL 2026")).not.toBeInTheDocument();
  expect(within(panel).queryByRole("button", { name: "Preparar Libertadores 2027" })).not.toBeInTheDocument();

  // Participants of the edition in the closure center show the slot label, not the marker name.
  fireEvent.change(screen.getByLabelText("Competición y temporada para cierre"), { target: { value: created.id } });
  const center = screen.getByRole("region", { name: "Revisar y cerrar temporada" });
  await within(center).findByRole("region", { name: "Cupos de la Copa Libertadores 2027" });
  expect(within(center).getAllByText("Campeón de la Libertadores 2026 · Por definir").length).toBeGreaterThan(0);

  // Tabla of the edition: the slot label, never the marker name.
  fireEvent.click(within(center).getByRole("button", { name: "Abrir Copa Libertadores 2027" }));
  await screen.findByRole("heading", { level: 1, name: "Copa Libertadores 2027" });
  fireEvent.click(within(screen.getByRole("navigation", { name: "Secciones del torneo" })).getByRole("button", { name: "Tabla" }));
  const standing = await screen.findByRole("rowheader", { name: "Campeón de la Libertadores 2026 · Por definir" });
  expect(standing).toBeInTheDocument();
  expect(screen.queryByText(/Campeón CL 2026/)).not.toBeInTheDocument();
});

it("asigna a mano un cupo «Por definir» y registra el partido por Chile 4", async () => {
  const repo = seed();
  await renderApplication(<App />);
  const panel = await openClosure();
  fireEvent.click(within(panel).getByRole("button", { name: "Preparar Libertadores 2027" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Crear Copa Libertadores 2027" }));
  await within(panel).findByRole("status");

  const form = within(panel).getByRole("form", { name: "Asignar un cupo por definir" });
  fireEvent.change(within(form).getByLabelText("Cupo"), { target: { value: "libertadores-uruguay-1" } });
  fireEvent.change(within(form).getByLabelText("Club"), { target: { value: "Peñarol" } });
  fireEvent.change(within(form).getByLabelText("Nota de la asignación"), { target: { value: "Campeón uruguayo 2026" } });
  fireEvent.change(within(form).getByLabelText("Referencia de la asignación (HTTPS, opcional)"), { target: { value: "http://auf.org.uy" } });
  fireEvent.click(within(form).getByRole("button", { name: "Asignar cupo" }));
  expect(await within(panel).findByRole("alert")).toHaveTextContent("HTTPS");
  fireEvent.change(within(form).getByLabelText("Referencia de la asignación (HTTPS, opcional)"), { target: { value: "https://www.auf.org.uy/" } });
  fireEvent.click(within(form).getByRole("button", { name: "Asignar cupo" }));
  expect(await within(panel).findByRole("status")).toHaveTextContent("Cupo Uruguay 1 asignado a Peñarol.");
  expect(slot(edition(repo), "libertadores-uruguay-1")).toMatchObject({ name: "Peñarol",
    continentalSlot: { status: "provisional", manual: { note: "Campeón uruguayo 2026", sourceUrl: "https://www.auf.org.uy/" } } });

  const match = within(panel).getByRole("form", { name: "Partido por Chile 4" });
  fireEvent.click(within(match).getByRole("radio", { name: "Andino 8" }));
  fireEvent.change(within(match).getByLabelText("Nota del partido por Chile 4"), { target: { value: "Ganó 2–1" } });
  fireEvent.click(within(match).getByRole("button", { name: "Registrar partido por Chile 4" }));
  await waitFor(() => expect(within(panel).getByRole("status")).toHaveTextContent("Andino 8 va a la Libertadores y Andino 3 a la Sudamericana."));
  expect(slot(edition(repo), "libertadores-chile-4")).toMatchObject({ name: "Andino 8", continentalSlot: { match: { loser: { teamId: "official-andino-3" } } } });
  expect(within(match).getByText("Registrado: Andino 8 ganó el partido.")).toBeInTheDocument();
});

it("prepara la Sudamericana 2027 con el mismo panel: cupos «Por definir», partido por Chile 4 y la Libertadores creada después", async () => {
  const repo = seed();
  await renderApplication(<App />);
  await openClosure();
  const center = screen.getByRole("region", { name: "Revisar y cerrar temporada" });
  const panel = within(center).getByRole("region", { name: "Cupos de la Copa Sudamericana 2027" });
  fireEvent.click(within(panel).getByRole("button", { name: "Preparar Sudamericana 2027" }));
  const review = within(panel).getByLabelText("Revisión de cupos de la Copa Sudamericana 2027");
  expect(within(review).getByText("3 verificados · 0 provisionales · 13 por definir.")).toBeInTheDocument();
  const table = within(review).getByRole("table", { name: "Cupos revisados de la Copa Sudamericana 2027" });
  expect(within(table).getByRole("rowheader", { name: "Chile 4" }).closest("tr")).toHaveTextContent("Por definir");
  fireEvent.click(within(review).getByRole("button", { name: "Crear Copa Sudamericana 2027" }));
  expect(await within(panel).findByRole("status")).toHaveTextContent("Se creó la Copa Sudamericana 2027 con 3 clubes y 13 cupos por definir.");
  const sud = () => repo.findAll().find(t => t.competitionId === "conmebol-sudamericana")!;
  expect(sud().teams).toHaveLength(16);

  // Chile 4 de la Sudamericana sale del partido: no se asigna a mano.
  const form = within(panel).getByRole("form", { name: "Asignar un cupo por definir" });
  expect(within(within(form).getByLabelText("Cupo")).queryByRole("option", { name: "Chile 4" })).not.toBeInTheDocument();
  fireEvent.change(within(form).getByLabelText("Cupo"), { target: { value: "sudamericana-argentina-1" } });
  fireEvent.change(within(form).getByLabelText("Club"), { target: { value: "Club del Sur" } });
  fireEvent.change(within(form).getByLabelText("Nota de la asignación"), { target: { value: "Tabla General 2026" } });
  fireEvent.click(within(form).getByRole("button", { name: "Asignar cupo" }));
  expect(await within(panel).findByRole("status")).toHaveTextContent("Cupo Argentina 1 asignado a Club del Sur.");

  const match = within(panel).getByRole("form", { name: "Partido por Chile 4" });
  fireEvent.click(within(match).getByRole("radio", { name: "Andino 8" }));
  fireEvent.change(within(match).getByLabelText("Nota del partido por Chile 4"), { target: { value: "Ganó 2–1" } });
  fireEvent.click(within(match).getByRole("button", { name: "Registrar partido por Chile 4" }));
  await waitFor(() => expect(within(panel).getByRole("status")).toHaveTextContent("Andino 8 va a la Libertadores y Andino 3 a la Sudamericana."));
  expect(slot(sud(), "sudamericana-chile-4").name).toBe("Andino 3");
  expect(within(match).getByText("Registrado: Andino 3 perdió el partido y juega la Sudamericana.")).toBeInTheDocument();

  // La Libertadores creada después recibe al ganador con el registro del partido.
  const lib = within(center).getByRole("region", { name: "Cupos de la Copa Libertadores 2027" });
  fireEvent.click(within(lib).getByRole("button", { name: "Preparar Libertadores 2027" }));
  fireEvent.click(within(lib).getByRole("button", { name: "Crear Copa Libertadores 2027" }));
  expect(await within(lib).findByRole("status")).toHaveTextContent("Se creó la Copa Libertadores 2027");
  expect(slot(edition(repo), "libertadores-chile-4")).toMatchObject({ name: "Andino 8", continentalSlot: { status: "provisional", match: {} } });
  expect(within(within(lib).getByRole("form", { name: "Partido por Chile 4" })).getByText("Registrado: Andino 8 ganó el partido.")).toBeInTheDocument();
});
