import { describe, expect, it } from "vitest";
import type { Tournament } from "../../domain/entities/tournament";
import { evaluateSeasonClosure } from "./season-closure";
import { nationalQualification, slotSheetCountry } from "./national-qualification";
import { annualLpf, clubNames, knockoutCup, rankedLeague } from "../../test-utils/continental-slot-fixtures";

const brasilNames = clubNames("Brasil", 20);
/** A Série A saved with the old base places (5.º–6.º preliminary, 7.º–12.º Sudamericana), contrary to the REC 2026. */
const serieA = (): Tournament => ({ ...rankedLeague("serie-a-2026", "brasileirao-serie-a", brasilNames),
  placementRules: { championPlaces: 1, libertadoresPlaces: { from: 1, to: 4 }, libertadoresQualifyingPlaces: { from: 5, to: 6 },
    sudamericanaPlaces: { from: 7, to: 12 }, relegationPlaces: 4 } });
const copaDoBrasil = knockoutCup("copa-do-brasil-2026", "cbf-copa-do-brasil", ["Brasil 10", "Brasil 12", "Brasil 15", "Brasil 16"]);
const destinations = (q: ReturnType<typeof nationalQualification>, destination: string) =>
  q.entries.filter(e => e.destination === destination).map(e => e.teamName);

describe("clasificación internacional del cierre según la ficha de cupos", () => {
  it("solo las ligas 2026 que alimentan la ficha 2027 la usan", () => {
    expect(slotSheetCountry(serieA())).toBe("brasil");
    expect(slotSheetCountry({ ...serieA(), season: 2025 })).toBeUndefined();
    expect(slotSheetCountry(copaDoBrasil)).toBeUndefined();
  });

  it("Série A: sigue el REC (1.º–4.º grupos, 5.º y subcampeón de copa a la fase previa, Sudamericana sin clasificados), no las reglas guardadas", () => {
    const q = nationalQualification(serieA(), [serieA(), copaDoBrasil], []);
    expect(destinations(q, "libertadores")).toEqual(["Brasil 1", "Brasil 2", "Brasil 3", "Brasil 4", "Brasil 10"]);
    expect(destinations(q, "libertadores-qualifying")).toEqual(["Brasil 5", "Brasil 12"]);
    expect(destinations(q, "sudamericana")).toEqual(["Brasil 6", "Brasil 7", "Brasil 8", "Brasil 9", "Brasil 11", "Brasil 13"]);
    expect(q.dependencyIds).toEqual(["serie-a-2026", "copa-do-brasil-2026"]);
    // The Copa do Brasil champion comes from the league appearance, so the closure names it by its own team.
    expect(q.entries.every(e => e.originTournamentId === "serie-a-2026")).toBe(true);
    expect(q.qualificationRoutes.find(r => r.teamName === "Brasil 10")?.source).toContain("Brasil 6 de la ficha de cupos 2027");
  });

  it("el Centro de cierre muestra la misma clasificación", () => {
    const evaluation = evaluateSeasonClosure(serieA(), [serieA(), copaDoBrasil], [], null);
    expect(evaluation.international?.entries.filter(e => e.destination === "libertadores-qualifying").map(e => e.teamName))
      .toEqual(["Brasil 5", "Brasil 12"]);
    expect(evaluation.international?.entries.some(e => e.teamName === "Brasil 7" && e.destination !== "sudamericana")).toBe(false);
  });

  it("Liga Profesional sin promedios: Argentina 1–3 provisionales y el resto explicado", () => {
    const lpf = annualLpf(clubNames("Arg", 30), "Arg 1", "Arg 2");
    const copa = knockoutCup("copa-argentina-2026", "afa-copa-argentina", ["Arg 12", "Arg 20", "Arg 3", "Arg 7"]);
    const q = nationalQualification(lpf, [lpf, copa], []);
    expect(q.entries.map(e => [e.teamName, e.status])).toEqual([["Arg 1", "provisional"], ["Arg 2", "provisional"], ["Arg 12", "provisional"]]);
    expect(q.reasons.join(" ")).toContain("Argentina 4 (Libertadores 2027): Faltan los descensos de 2026 (art. 26).");
    expect(q.reasons.join(" ")).toContain("faltan las temporadas 2024 y 2025 de la Liga Profesional");
  });

  it("otras temporadas siguen con la proyección por posiciones", () => {
    const older = { ...serieA(), id: "serie-a-2025", season: 2025 };
    const q = nationalQualification(older, [older], []);
    expect(destinations(q, "libertadores-qualifying")).toEqual(["Brasil 5", "Brasil 6"]);
  });
});
