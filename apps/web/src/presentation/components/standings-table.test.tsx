// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { TeamStanding } from "@cancha/core/domain/services/standings";
import { StandingsTable } from "./standings-table";

function standing(teamId: string, teamName: string, points: number): TeamStanding {
  return {
    teamId, teamName, played: 2, wins: 1, draws: 1, losses: 0,
    goalsFor: 3, goalsAgainst: 1, goalDifference: 2, points,
  };
}

const standings = [standing("a", "Alfa", 4), standing("b", "Beta", 4), standing("c", "Gamma", 1)];

afterEach(cleanup);

describe("StandingsTable", () => {
  it("muestra los puntos y pliega la leyenda de zonas", () => {
    const { container } = render(<StandingsTable
      standings={standings}
      tieBreakers={[]}
      placementRules={{ championPlaces: 1, relegationPlaces: 1 }}
    />);
    expect(screen.getByRole("columnheader", { name: "Pts" })).toBeInTheDocument();
    const legend = container.querySelector(".standings-legend-disclosure") as HTMLDetailsElement;
    expect(legend.open).toBe(false);
    expect(within(legend).getByText("Zonas de la tabla")).toBeInTheDocument();
    expect(within(legend).getByText(/Descenso \(1 puesto\)/)).toBeInTheDocument();
  });

  it("explica los empates sin resolver con un ícono y marca las filas afectadas", () => {
    const { container } = render(<StandingsTable
      standings={standings}
      tieBreakers={[]}
      unresolvedTies={[{
        criterion: "headToHead",
        reason: "falta el partido entre ambos.",
        teams: [standings[0], standings[1]],
      }]}
    />);
    const info = container.querySelector(".standings-tie-info") as HTMLDetailsElement;
    expect(info.open).toBe(false);
    expect(within(info).getByText("Orden provisional: ver por qué")).toBeInTheDocument();
    expect(within(info).getByRole("note")).toHaveTextContent("Orden provisional entre Alfa, Beta: falta el partido entre ambos.");
    expect(screen.getByRole("rowheader", { name: "Alfa" })).toHaveClass("standing-tied");
    expect(screen.getByRole("rowheader", { name: "Beta" })).toHaveClass("standing-tied");
    expect(screen.getByRole("rowheader", { name: "Gamma" })).not.toHaveClass("standing-tied");
  });

  it("dice cuántos partidos faltan y deja la lista legible en «Más información», sin identificadores", () => {
    const { container } = render(<StandingsTable
      standings={standings}
      tieBreakers={[]}
      unresolvedTies={[{
        criterion: "redCards",
        reason: "No se puede desempatar por tarjetas rojas: faltan los datos de tarjetas de 2 partidos.",
        teams: [standings[0], standings[1]],
        fixtureIds: ["official-2026-401840813", "official-2026-401840996"],
        missingFixtures: [
          { fixtureId: "official-2026-401840813", homeTeamName: "Alfa", awayTeamName: "Gamma", matchday: 3, date: "2026-04-12" },
          { fixtureId: "official-2026-401840996", homeTeamName: "Gamma", awayTeamName: "Beta", matchday: 7 },
        ],
      }]}
    />);
    const note = within(container.querySelector(".standings-tie-info") as HTMLElement).getByRole("note");
    expect(note).toHaveTextContent("Orden provisional entre Alfa, Beta: No se puede desempatar por tarjetas rojas: faltan los datos de tarjetas de 2 partidos.");
    expect(note).not.toHaveTextContent("official-2026");
    const more = within(note).getByText("Más información").closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(within(more).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Alfa–Gamma, 12/04/2026", "Gamma–Beta, fecha 7"]);
  });

  it("no muestra el ícono de desempate si no hay empates pendientes", () => {
    const { container } = render(<StandingsTable standings={standings} tieBreakers={[]} />);
    expect(container.querySelector(".standings-tie-info")).toBeNull();
  });

  it("ofrece «Descargar imagen» sólo con el nombre del torneo y lo asocia al título de la tabla", () => {
    const { rerender } = render(<StandingsTable standings={standings} tieBreakers={[]} />);
    expect(screen.queryByRole("button", { name: "Descargar imagen" })).toBeNull();
    rerender(<StandingsTable standings={standings} tieBreakers={[]} heading="Zona A · Apertura" imageTitle="Liga" />);
    const button = screen.getByRole("button", { name: "Descargar imagen" });
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleDescription("Zona A · Apertura");
  });
});
