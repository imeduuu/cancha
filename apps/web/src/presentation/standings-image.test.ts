import { describe, expect, it } from "vitest";
import type { TeamStanding } from "@cancha/core/domain/services/standings";
import { buildStandingsImageData } from "./standings-image";

function standing(teamId: string, teamName: string, points: number, goalDifference: number): TeamStanding {
  return {
    teamId, teamName, played: 10, wins: 0, draws: 0, losses: 0,
    goalsFor: 0, goalsAgainst: 0, goalDifference, points,
  };
}

const standings = [
  standing("a", "Colo-Colo", 24, 12),
  standing("b", "Unión Española", 20, 0),
  standing("c", "Cobreloa", 15, -3),
  standing("d", "Deportes Iquique", 9, -9),
];
const now = new Date(2026, 11, 8, 15, 30);

describe("buildStandingsImageData", () => {
  it("arma posición, club, PJ, DIF con signo y PTS en el orden de la tabla", () => {
    const data = buildStandingsImageData({ tournamentName: "Liga de prueba", standings, now });
    expect(data.rows).toEqual([
      { position: 1, teamName: "Colo-Colo", played: 10, goalDifference: "+12", points: 24, zone: undefined },
      { position: 2, teamName: "Unión Española", played: 10, goalDifference: "0", points: 20, zone: undefined },
      { position: 3, teamName: "Cobreloa", played: 10, goalDifference: "-3", points: 15, zone: undefined },
      { position: 4, teamName: "Deportes Iquique", played: 10, goalDifference: "-9", points: 9, zone: undefined },
    ]);
    expect(data.zones).toEqual([]);
  });

  it("incluye el nombre del torneo, la tabla elegida y la fecha", () => {
    const data = buildStandingsImageData({
      tournamentName: "Liga Profesional 2026",
      heading: "Zona A · Apertura",
      standings,
      now,
    });
    expect(data.title).toBe("Liga Profesional 2026");
    expect(data.heading).toBe("Zona A · Apertura");
    expect(data.dateLabel).toBe("Actualizada al 8 de diciembre de 2026");
    expect(data.fileName).toBe("tabla-liga-profesional-2026-zona-a-apertura-2026-12-08.png");
  });

  it("sin título de tabla usa «Tabla de posiciones» y un nombre de archivo sin acentos", () => {
    const data = buildStandingsImageData({ tournamentName: "Campeonato Ñuñoa", standings, now });
    expect(data.heading).toBe("Tabla de posiciones");
    expect(data.fileName).toBe("tabla-campeonato-nunoa-2026-12-08.png");
  });

  it("marca las zonas con las mismas reglas que la tabla y lista sólo las presentes", () => {
    const data = buildStandingsImageData({
      tournamentName: "Liga",
      standings,
      placementRules: { championPlaces: 1, sudamericanaPlaces: { from: 2, to: 2 }, relegationPlaces: 1 },
      now,
    });
    expect(data.rows.map(({ zone }) => zone)).toEqual(["champion", "sudamericana", undefined, "relegation"]);
    expect(data.zones).toEqual([
      { zone: "champion", label: "Campeón" },
      { zone: "sudamericana", label: "Sudamericana" },
      { zone: "relegation", label: "Descenso" },
    ]);
  });
});
