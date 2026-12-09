import { describe, expect, it } from "vitest";
import type { Tournament } from "../../domain/entities/tournament";
import { projectContinentalSlots } from "./continental-slot-inputs";
import { annualLpf, clubId, clubNames, knockoutCup, rankedLeague } from "../../test-utils/continental-slot-fixtures";
import { lpfRelegationContext } from "../../domain/services/lpf-relegation-resolution";
import type { OfficialResolution } from "../../domain/entities/official-resolution";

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
  it("un empate que no cruza ningún cupo no bloquea la tabla: queda como orden provisional", () => {
    const [league, ...cups] = chileLibrary();
    const pair = [clubId("Chile 15"), clubId("Chile 16")].sort().join();
    const drawn: Tournament = { ...league, matchdays: league.matchdays.map(d => ({ ...d, fixtures: d.fixtures.map(f =>
      [f.homeTeamId, f.awayTeamId].sort().join() === pair ? { ...f, result: { homeGoals: 0, awayGoals: 0 } } : f) })) };
    const p = projectContinentalSlots(2027, [drawn, ...cups])!;
    expect(names(p, "chile", "libertadores")).toEqual(["Chile 1", "Chile 2", "Chile 9", undefined]);
    expect(p.reasons.chile.join(" ")).toContain("orden provisional entre Chile 15, Chile 16 (15.º–16.º); el empate no cambia ningún cupo");
  });
});

describe("projectContinentalSlots · Argentina sin promedios 2024–2025", () => {
  const argNames = clubNames("Arg", 30);
  const lpf = () => annualLpf(argNames, "Arg 1", "Arg 2");
  const copa = knockoutCup("copa-argentina-2026", "afa-copa-argentina", ["Arg 12", "Arg 20", "Arg 3", "Arg 7"]);

  it("asigna Argentina 1–3 como provisionales y dice qué temporadas faltan", () => {
    const p = projectContinentalSlots(2027, [lpf(), copa])!;
    expect(names(p, "argentina", "libertadores")).toEqual(["Arg 1", "Arg 2", "Arg 12", undefined, undefined, undefined]);
    const rows = p.allocation.libertadores.filter(a => a.slot.country === "argentina");
    expect(rows.slice(0, 3).every(a => a.status === "provisional")).toBe(true);
    expect(rows[3].reasons.join(" ")).toContain("Falta la temporada 2024 de la Liga Profesional para los promedios: no está en la biblioteca.");
    expect(rows[3].reasons.join(" ")).toContain("Para calcular los promedios faltan las temporadas 2024 y 2025 de la Liga Profesional.");
    expect(names(p, "argentina", "sudamericana").every(name => name === undefined)).toBe(true);
  });

  it("con los descensos oficiales registrados reparte todos los cupos argentinos", () => {
    const league = lpf();
    const context = lpfRelegationContext(league)!;
    const record: OfficialResolution = { schemaVersion: 1, id: "descensos-2026", scope: "lpf-relegations", key: context.key,
      participantIds: context.participantIds, participantNames: league.teams.map(t => ({ teamId: t.id, name: t.name })),
      dependencySnapshot: context.dependencySnapshot, verification: "verified", recordedAt: "2026-12-08T12:00:00.000Z",
      source: { url: "https://www.afa.com.ar/boletines/descensos-2026", reference: "Boletín AFA de descensos 2026" },
      orderedTeamIds: [clubId("Arg 4"), clubId("Arg 30")] };
    const p = projectContinentalSlots(2027, [{ ...league, officialResolutions: [record] }, copa])!;
    // Arg 4 relegated (art. 28.2): the Tabla General skips it.
    expect(names(p, "argentina", "libertadores")).toEqual(["Arg 1", "Arg 2", "Arg 12", "Arg 3", "Arg 5", "Arg 6"]);
    expect(names(p, "argentina", "sudamericana")).toEqual(["Arg 7", "Arg 8", "Arg 9", "Arg 10", "Arg 11", "Arg 13"]);
    expect(p.reasons.argentina.join(" ")).toContain("según la resolución registrada (Boletín AFA de descensos 2026)");
    expect(p.allocation.libertadores.filter(a => a.slot.country === "argentina").every(a => a.status !== "pending")).toBe(true);
  });
});
