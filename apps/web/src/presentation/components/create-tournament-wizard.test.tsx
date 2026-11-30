// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InMemoryTournamentRepository } from "@cancha/core/application/services/in-memory-library";
import { SessionDraftProvider } from "../session-drafts";
import { CreateTournamentWizard, type CreateWizardEntry } from "./create-tournament-wizard";
import { parseTeamList } from "./setup-tournament-form";

afterEach(cleanup);

const idle: CreateWizardEntry = { country: "chile", focus: null, request: 0 };

function renderWizard(entry: CreateWizardEntry = idle) {
  const repository = new InMemoryTournamentRepository();
  const onCreated = vi.fn();
  const renderImporter = vi.fn((country: string) => <section aria-label="Importar campeonatos">Ligas de {country}</section>);
  const ui = (value: CreateWizardEntry, show = true) => (
    <SessionDraftProvider>
      {show && <CreateTournamentWizard repository={repository} onCreated={onCreated} draftScope="setup:test"
        entry={value} renderImporter={renderImporter} />}
    </SessionDraftProvider>
  );
  const view = render(ui(entry));
  return { repository, onCreated, renderImporter, rerender: (value: CreateWizardEntry, show = true) => view.rerender(ui(value, show)) };
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const currentStep = () => screen.getByRole("listitem", { current: "step" });

describe("CreateTournamentWizard", () => {
  it("muestra el progreso y empieza preguntando cómo empezar, con tarjetas por país", () => {
    const { renderImporter } = renderWizard();
    expect(screen.getByRole("navigation", { name: "Pasos para crear el torneo" })).toHaveTextContent("Paso 1 de 4");
    expect(currentStep()).toHaveTextContent("Cómo empezar");
    expect(screen.getByRole("heading", { name: "¿Cómo quieres empezar?" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Importar campeonatos" })).not.toBeInTheDocument();

    const countries = screen.getByRole("group", { name: "País o categoría" });
    expect(within(countries).getAllByRole("button").map(button => button.textContent)).toEqual(["Chile", "Argentina", "Brasil", "Conmebol"]);
    fireEvent.click(within(countries).getByRole("button", { name: "Brasil" }));
    expect(within(countries).getByRole("button", { name: "Brasil" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Importar campeonatos" })).toHaveTextContent("Ligas de brasil");
    expect(renderImporter).toHaveBeenLastCalledWith("brasil");
  });

  it("avanza por los pasos, conserva lo ingresado al volver atrás y crea el torneo", () => {
    const { repository, onCreated } = renderWizard();
    click("Crear desde cero");
    expect(currentStep()).toHaveTextContent("Equipos");
    fireEvent.change(screen.getByLabelText("Nombre del campeonato"), { target: { value: "Liga del barrio" } });
    fireEvent.change(screen.getByLabelText("Equipo 1"), { target: { value: "Club Norte" } });
    click("Siguiente");

    expect(currentStep()).toHaveTextContent("Formato y desempates");
    expect(screen.getByText(/Por defecto: dos ruedas/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Ruedas (veces que se enfrentan entre sí)"), { target: { value: "1" } });
    click("Atrás");
    expect(screen.getByLabelText("Nombre del campeonato")).toHaveValue("Liga del barrio");
    expect(screen.getByLabelText("Equipo 1")).toHaveValue("Club Norte");
    click("Siguiente");
    expect(screen.getByLabelText("Ruedas (veces que se enfrentan entre sí)")).toHaveValue(1);
    click("Siguiente");

    expect(currentStep()).toHaveTextContent("Revisar y crear");
    expect(screen.getByText("Liga del barrio")).toBeInTheDocument();
    expect(screen.getByText("3 fechas y 6 partidos")).toBeInTheDocument();
    expect(screen.getByText("Diferencia de goles → Goles a favor → Partidos ganados")).toBeInTheDocument();
    click("Cambiar equipos");
    expect(currentStep()).toHaveTextContent("Equipos");
    click("Siguiente"); click("Siguiente");
    click(/Crear campeonato/);

    expect(onCreated).toHaveBeenCalledOnce();
    const [created] = repository.findAll();
    expect(created).toMatchObject({ name: "Liga del barrio", legs: 1 });
    expect(created.teams.map(({ name }) => name)).toEqual(["Club Norte", "Universidad de Chile", "Universidad Católica", "Cobreloa"]);
  });

  it("restablece el formato por defecto y no deja avanzar con equipos inválidos", () => {
    renderWizard({ country: "chile", focus: "custom", request: 1 });
    expect(currentStep()).toHaveTextContent("Equipos");
    fireEvent.change(screen.getByLabelText("Equipo 2"), { target: { value: "Colo-Colo" } });
    expect(screen.getByRole("button", { name: /Siguiente/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Equipo 2"), { target: { value: "Everton" } });
    click(/Siguiente/);
    fireEvent.change(screen.getByLabelText("Puntos por victoria"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Ruedas (veces que se enfrentan entre sí)"), { target: { value: "4" } });
    click("Volver a los valores por defecto");
    expect(screen.getByLabelText("Puntos por victoria")).toHaveValue(3);
    expect(screen.getByLabelText("Ruedas (veces que se enfrentan entre sí)")).toHaveValue(2);
  });

  it("pega una lista de equipos reemplazando la actual", () => {
    renderWizard({ country: "chile", focus: "custom", request: 1 });
    fireEvent.change(screen.getByLabelText("Lista de equipos"), { target: { value: "1. Alfa\n\nBeta\nalfa\n- Gamma" } });
    click("Usar esta lista");
    expect(screen.getByRole("status")).toHaveTextContent("Lista cargada: 3 equipos.");
    expect([1, 2, 3].map(index => (screen.getByLabelText(`Equipo ${index}`) as HTMLInputElement).value)).toEqual(["Alfa", "Beta", "Gamma"]);
    expect(screen.queryByLabelText("Equipo 4")).not.toBeInTheDocument();
  });

  it("conserva el paso al salir y volver, y sólo una entrada nueva lo cambia", () => {
    const { rerender } = renderWizard();
    click("Crear desde cero");
    fireEvent.change(screen.getByLabelText("Nombre del campeonato"), { target: { value: "Borrador" } });
    rerender(idle, false);
    rerender(idle);
    expect(screen.getByLabelText("Nombre del campeonato")).toHaveValue("Borrador");
    rerender({ country: "argentina", focus: "import", request: 2 });
    expect(currentStep()).toHaveTextContent("Cómo empezar");
    expect(within(screen.getByRole("group", { name: "País o categoría" })).getByRole("button", { name: "Argentina" }))
      .toHaveAttribute("aria-pressed", "true");
  });
});

describe("parseTeamList", () => {
  it("acepta líneas, comas y numeración, y quita vacíos y repetidos", () => {
    expect(parseTeamList("1) Alfa, Beta;\n  \n• Gamma\nBETA\n2. Delta Sur")).toEqual(["Alfa", "Beta", "Gamma", "Delta Sur"]);
  });
});
