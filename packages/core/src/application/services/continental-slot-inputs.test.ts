import { describe, expect, it } from "vitest";
import type { Tournament } from "../../domain/entities/tournament";
import { projectContinentalSlots } from "./continental-slot-inputs";
import { clubNames, knockoutCup, rankedLeague } from "../../test-utils/continental-slot-fixtures";

const chileNames = clubNames("Chile", 16), brasilNames = clubNames("Brasil", 20);
const chileLibrary = (): Tournament[] => [
  rankedLeague("primera-2026", "anfp-liga-primera", chileNames),
  knockoutCup("liga-2026", "anfp-copa-de-la-liga", ["Chile 1", "Chile 9", "Chile 12", "Chile 13"]),
  knockoutCup("copa-chile-2026", "anfp-copa-chile", ["Chile 8", "Chile 10", "Chile 14", "Chile 15"]),
];
const brasilLibrary = (): Tournament[] => [
  rankedLeague("serie-a-2026", "brasileirao-serie-a", brasilNames),
  knockoutCup("copa-do-brasil-2026", "cbf-copa-do-brasil", ["Brasil 2", "Brasil 12", "Brasil 15", "Brasil 16"]),
];
const names = (projection: ReturnType<typeof projectContinentalSlots>, country: string, cup: "libertadores" | "sudamericana") =>
  projection!.allocation[cup].filter(a => a.slot.country === country).map(a => a.club ? projection!.clubs.get(a.club)?.name : undefined);

describe("projectContinentalSlots", () => {
  it("solo conoce las ediciones con ficha registrada", () => {
    expect(projectContinentalSlots(2028, [])).toBeUndefined();
    expect(projectContinentalSlots(2027, [])?.allocation.libertadores).toHaveLength(47);
  });

  it("Chile: lee la tabla y las dos copas de 2026 y aplica las bases (art. 87.1)", () => {
    const p = projectContinentalSlots(2027, chileLibrary())!;
    expect(names(p, "chile", "libertadores")).toEqual(["Chile 1", "Chile 2", "Chile 9", undefined]);
    expect(names(p, "chile", "sudamericana")).toEqual(["Chile 4", "Chile 5", "Chile 6", undefined]);
    expect(p.reasons.chile.join(" ")).toContain("Chile 4");
    expect(p.sources.chile).toEqual(["primera-2026", "liga-2026", "copa-chile-2026"]);
    const chile3 = p.allocation.libertadores.find(a => a.slot.label === "Chile 3")!;
    expect(p.clubs.get(chile3.club!)?.occurrences).toEqual([{ tournamentId: "primera-2026", teamId: "official-chile-9" },
      { tournamentId: "liga-2026", teamId: "official-chile-9" }]);
  });

  it("Brasil: lee la Série A y la Copa do Brasil 2026 (art. 6.º §§ 4.º–5.º)", () => {
    const p = projectContinentalSlots(2027, brasilLibrary())!;
    expect(names(p, "brasil", "libertadores")).toEqual(["Brasil 1", "Brasil 2", "Brasil 3", "Brasil 4", "Brasil 5", "Brasil 12", "Brasil 6"]);
    // Defending champions are not in the library: provisional.
    expect(p.allocation.libertadores.filter(a => a.slot.country === "brasil").every(a => a.status === "provisional")).toBe(true);
  });

  it("los campeones vigentes salen de las ediciones 2026 guardadas", () => {
    const p = projectContinentalSlots(2027, [...brasilLibrary(),
      { ...knockoutCup("lib-2026", "conmebol-libertadores", ["Brasil 1", "Rival 1", "Rival 2", "Rival 3"]) },
      { ...knockoutCup("sud-2026", "conmebol-sudamericana", ["Rival 4", "Rival 5", "Rival 6", "Rival 7"]) }])!;
    expect(names(p, "conmebol", "libertadores")).toEqual(["Brasil 1", "Rival 4"]);
    // REC art. 6.º § 2.º: the Série A slot of the champion passes to the next club.
    expect(names(p, "brasil", "libertadores")[0]).toBe("Brasil 6");
    expect(p.allocation.libertadores.find(a => a.slot.label === "Brasil 2")?.status).toBe("verified");
  });

  it("no usa una temporada con partidos pendientes ni temporadas duplicadas", () => {
    const [league, ...cups] = chileLibrary();
    const pending: Tournament = { ...league, matchdays: league.matchdays.map((d, i) => i ? d : { ...d, fixtures: d.fixtures.map(f => ({ ...f, result: undefined })) }) };
    const p = projectContinentalSlots(2027, [pending, ...cups])!;
    expect(p.reasons.chile.join(" ")).toContain("partidos sin resultado");
    expect(p.allocation.libertadores.filter(a => a.slot.country === "chile").every(a => a.status === "pending")).toBe(true);
    const twice = projectContinentalSlots(2027, [league, { ...league, id: "primera-2026-copia" }, ...cups])!;
    expect(twice.reasons.chile.join(" ")).toContain("hay 2 temporadas");
  });

  it("no fusiona clubes por nombre: un mismo nombre con otra identidad queda pendiente", () => {
    const [league, liga, copa] = chileLibrary();
    const renamed: Tournament = { ...liga, teams: liga.teams.map(t => t.name === "Chile 1" ? { ...t, id: "otro-id" } : t),
      matchdays: liga.matchdays.map(d => ({ ...d, fixtures: d.fixtures.map(f => ({ ...f,
        homeTeamId: f.homeTeamId === "official-chile-1" ? "otro-id" : f.homeTeamId,
        awayTeamId: f.awayTeamId === "official-chile-1" ? "otro-id" : f.awayTeamId })) })) };
    const p = projectContinentalSlots(2027, [league, renamed, copa])!;
    const flagged = p.allocation.libertadores.filter(a => a.slot.country === "chile" && a.club && p.clubs.get(a.club)?.name === "Chile 1");
    expect(flagged).toHaveLength(2);
    expect(flagged.every(a => a.status === "pending" && a.reasons.some(r => r.includes("no se fusionan por nombre")))).toBe(true);
  });

  it("Argentina: avisa si la Liga Profesional guardada no tiene Apertura y Clausura", () => {
    const p = projectContinentalSlots(2027, [rankedLeague("lpf-2026", "arg-liga-profesional", clubNames("Arg", 30))])!;
    expect(p.reasons.argentina.join(" ")).toContain("Apertura y Clausura");
    expect(p.allocation.libertadores.filter(a => a.slot.country === "argentina").every(a => a.status === "pending")).toBe(true);
  });
});
