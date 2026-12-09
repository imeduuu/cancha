// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createTournament } from "@cancha/core/application/use-cases/create-tournament";
import { samplePlayedMatchdays, sampleTournamentInput } from "@cancha/core/application/use-cases/create-sample-tournament";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { App } from "./app";
import { homeCopy } from "./copy";

beforeEach(() => {
  installTestWebLocks();
  localStorage.clear();
});
afterEach(() => cleanup());

function seedLeague(name: string) {
  const repository = new LocalStorageTournamentRepository(false);
  const saved = createTournament({ name, teamNames: ["Club A", "Club B", "Club C", "Club D"], legs: 1, tieBreakers: ["goalDifference"] }, repository);
  repository.setActiveTournamentId(saved.id);
  return saved;
}

describe("inicio en la primera visita", () => {
  it("muestra un título, qué es Cancha, tres caminos y los tres pasos, con una sola acción primaria", async () => {
    await renderApplication(<App />, { start: "home" });

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(homeCopy.welcomeTitle);
    expect(screen.getByText(homeCopy.welcomeLead)).toBeInTheDocument();
    for (const title of [homeCopy.importTitle, homeCopy.createTitle, homeCopy.sampleTitle]) {
      expect(screen.getByRole("heading", { level: 3, name: title })).toBeInTheDocument();
    }
    const countries = screen.getByRole("group", { name: homeCopy.importGroup });
    expect(within(countries).getAllByRole("button").map(button => button.textContent))
      .toEqual(["Chile", "Argentina", "Brasil", "Conmebol"]);
    const steps = within(screen.getByRole("region", { name: homeCopy.stepsTitle })).getAllByRole("listitem");
    expect(steps.map(step => within(step).getByRole("heading").textContent))
      .toEqual(["Elige o crea", "Simula o ingresa resultados", "Mira la tabla"]);
    expect(document.querySelectorAll(".primary-button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: homeCopy.sampleAction })).toHaveClass("primary-button");
    expect(screen.queryByRole("region", { name: "Torneo activo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Biblioteca de torneos" })).not.toBeInTheDocument();
  });

  it("«Probar con un ejemplo» guarda una liga ya armada y la abre en su resumen", async () => {
    await renderApplication(<App />, { start: "home" });
    fireEvent.click(screen.getByRole("button", { name: homeCopy.sampleAction }));

    expect(await screen.findByRole("heading", { level: 1, name: sampleTournamentInput.name })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Torneo activo" })).toBeInTheDocument();
    const [saved] = new LocalStorageTournamentRepository(false).findAll();
    expect(saved.name).toBe(sampleTournamentInput.name);
    expect(saved.matchdays.slice(0, samplePlayedMatchdays).every(day => day.fixtures.every(({ result }) => result))).toBe(true);
    expect(saved.matchdays.slice(samplePlayedMatchdays).some(day => day.fixtures.some(({ result }) => !result))).toBe(true);
    expect(window.location.pathname).toBe(`/torneos/${encodeURIComponent(saved.id)}/resumen`);
  });

  it("«Importar una liga real» abre el importador con el país elegido", async () => {
    await renderApplication(<App />, { start: "home" });
    fireEvent.click(within(screen.getByRole("group", { name: homeCopy.importGroup })).getByRole("button", { name: "Conmebol" }));

    const importer = await screen.findByRole("region", { name: "Importar campeonatos" });
    expect(within(screen.getByRole("group", { name: "País o categoría" })).getByRole("button", { name: "Conmebol" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(within(importer).getByRole("heading", { name: "Conmebol · Temporada 2026" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/torneos/nuevo");
  });

  it("«Crear mi propio torneo» lleva al formulario personalizado", async () => {
    await renderApplication(<App />, { start: "home" });
    fireEvent.click(screen.getByRole("button", { name: homeCopy.createAction }));

    expect(screen.getByRole("textbox", { name: /Nombre del campeonato/ })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toHaveTextContent("Equipos"));
    expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent("Equipos");
  });

  it("ofrece restaurar una copia de seguridad desde la biblioteca", async () => {
    await renderApplication(<App />, { start: "home" });
    fireEvent.click(screen.getByRole("button", { name: homeCopy.restoreAction }));

    expect(await screen.findByRole("heading", { level: 1, name: "Mis torneos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Copias y recuperación$/ })).toBeInTheDocument();
  });
});

describe("inicio con torneos guardados", () => {
  it("ofrece «Continuar con» el último torneo abierto y muestra la biblioteca", async () => {
    seedLeague("Liga anterior");
    const last = seedLeague("Liga reciente");
    await renderApplication(<App />, { start: "home" });

    expect(screen.getByRole("heading", { level: 1, name: homeCopy.returningTitle })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: homeCopy.welcomeTitle })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Biblioteca de torneos" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Torneo activo" })).not.toBeInTheDocument();
    const resume = screen.getByRole("button", { name: homeCopy.continueAction("Liga reciente") });
    expect(resume).toHaveClass("primary-button");
    expect(document.querySelectorAll(".primary-button")).toHaveLength(1);

    fireEvent.click(resume);
    expect(await screen.findByRole("heading", { level: 1, name: "Liga reciente" })).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/torneos/${encodeURIComponent(last.id)}/resumen`);
  });

  it("volver al inicio desde un torneo vuelve a ofrecer continuar", async () => {
    seedLeague("Liga única");
    await renderApplication(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Liga única" })).toBeInTheDocument();

    window.history.pushState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(await screen.findByRole("button", { name: homeCopy.continueAction("Liga única") })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Torneo activo" })).not.toBeInTheDocument();
  });
});

describe("rutas directas", () => {
  async function openAt(path: string) {
    window.history.replaceState(null, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
    const headings: string[] = [];
    // Records every h1 painted while the library loads.
    const observer = new MutationObserver(() => {
      document.querySelectorAll("h1").forEach(heading => headings.push(heading.textContent ?? ""));
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const view = render(<App />);
    await waitFor(() => {
      if (view.container.querySelector("main")?.getAttribute("aria-busy") !== "false") throw new Error("pending");
    });
    return { headings, stop: () => observer.disconnect() };
  }

  it("/torneos/ (con barra final) muestra la biblioteca, igual que /torneos", async () => {
    seedLeague("Liga guardada");
    const { headings, stop } = await openAt("/torneos/");
    expect(await screen.findByRole("heading", { level: 1, name: "Mis torneos" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/torneos");
    stop();
    expect(headings).not.toContain("Liga guardada");
  });

  it("un enlace directo abre su torneo sin pintar antes el encabezado del torneo activo", async () => {
    const linked = seedLeague("Liga enlazada");
    await new Promise(resolve => setTimeout(resolve, 2));
    seedLeague("Liga activa");
    const { headings, stop } = await openAt(`/torneos/${encodeURIComponent(linked.id)}/resumen`);
    expect(await screen.findByRole("heading", { level: 1, name: "Liga enlazada" })).toBeInTheDocument();
    stop();
    expect(headings).not.toContain("Liga activa");
    expect(screen.queryByText("Liga activa", { selector: "h1, h2" })).toBeNull();
  });
});
