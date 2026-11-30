import {continentalLeague} from "@cancha/core/test-utils/continental-qualification-fixtures";
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { TournamentStatisticsPanel } from "./tournament-statistics-panel";

afterEach(cleanup);

describe("TournamentStatisticsPanel", () => {
  it("explains when invalid match details are excluded from individual statistics", () => {
    const tournament: Tournament = {
      id: "season",
      name: "Temporada",
      teams: [{ id: "a", name: "Alfa" }, { id: "b", name: "Bravo" }],
      legs: 1,
      tieBreakers: [],
      matchdays: [{
        number: 1,
        leg: 1,
        fixtures: [{
          id: "match",
          homeTeamId: "a",
          awayTeamId: "b",
          result: { homeGoals: 1, awayGoals: 0 },
          events: [{
            id: "invalid-card",
            type: "yellow-card",
            teamId: "a",
            playerId: "missing-player",
            playerName: "Jugador",
          }],
        }],
      }],
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    render(
      <TournamentStatisticsPanel
        tournament={tournament}
        tournaments={[tournament]}
        onSelectTournament={vi.fn()}
        onSaveTournament={vi.fn()}
        onSaveRegulations={vi.fn()}
      />,
    );

    const diagnostics = screen.getByText(/^Diagnóstico de datos/).closest("details")!;
    expect(diagnostics).not.toHaveAttribute("open");
    expect(diagnostics.querySelector("summary")).toHaveTextContent("Diagnóstico de datos (2 avisos)");
    expect(diagnostics).toHaveTextContent("detalles individuales de 1 partido(s)");
    expect(diagnostics).toHaveTextContent("Partidos con detalles inválidos: 1");
    expect(diagnostics).toHaveTextContent("Estado de los partidos:");
    expect(screen.getByText("Partidos jugados").parentElement?.querySelector("strong"))
      .toHaveTextContent("1");
  });

  it("keeps fan statistics visible and technical indicators inside the closed diagnostics", () => {
    const tournament: Tournament = {
      id: "fans",
      name: "Temporada",
      teams: [{ id: "a", name: "Alfa" }, { id: "b", name: "Bravo" }],
      legs: 1,
      tieBreakers: [],
      matchdays: [{
        number: 1,
        leg: 1,
        fixtures: [{ id: "m1", homeTeamId: "a", awayTeamId: "b", result: { homeGoals: 2, awayGoals: 1 } }],
      }, {
        number: 2,
        leg: 1,
        fixtures: [{ id: "m2", homeTeamId: "b", awayTeamId: "a" }],
      }],
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const onOpenMatches = vi.fn();
    render(
      <TournamentStatisticsPanel
        view="statistics"
        tournament={tournament}
        tournaments={[tournament]}
        onSelectTournament={vi.fn()}
        onSaveTournament={vi.fn()}
        onSaveRegulations={vi.fn()}
        onOpenMatches={onOpenMatches}
      />,
    );

    const cards = document.querySelector(".statistics-cards")!;
    for (const label of ["Partidos jugados", "Pendientes", "Goles", "Victorias locales", "Empates", "Victorias visitantes", "Avance"]) {
      expect(within(cards as HTMLElement).getByText(label)).toBeInTheDocument();
    }
    expect(cards).not.toHaveTextContent("inválidos");
    expect(within(cards as HTMLElement).getByText("Victorias locales").parentElement?.querySelector("strong"))
      .toHaveTextContent("1");

    const diagnostics = screen.getByText(/^Diagnóstico de datos/).closest("details")!;
    expect(diagnostics).not.toHaveAttribute("open");
    expect(diagnostics).toHaveTextContent("Resultados incompletos / inválidos: 0");
    expect(diagnostics).toHaveTextContent("Cálculo sobre datos guardados");
    fireEvent.click(diagnostics.querySelector("summary")!);
    expect(diagnostics).toHaveAttribute("open");

    const scorers = screen.getByRole("region", { name: "Tabla de goleadores" });
    expect(scorers).toHaveTextContent("Aún no hay goleadores registrados.");
    fireEvent.click(within(scorers).getByRole("button", { name: "Registra los autores de los goles en un partido" }));
    expect(onOpenMatches).toHaveBeenCalledTimes(1);
  });
});

it("keeps the existing champion highlight pending when published coverage is partial",()=>{
 const t={...continentalLeague(),importCoverage:"partial" as const};
 const {container}=render(<TournamentStatisticsPanel tournament={t} tournaments={[t]} onSelectTournament={vi.fn()} onSaveTournament={vi.fn()} onSaveRegulations={vi.fn()}/>);
 expect(container.querySelector(".statistics-highlights")!).toHaveTextContent("Aún no determinado");
});
