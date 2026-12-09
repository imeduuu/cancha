import { describe, expect, it } from "vitest";
import {
  allocateArgentina,
  allocateBrasil,
  allocateChile,
  allocateContinentalSlots,
  type SlotAssignment,
} from "./continental-slot-allocation";
import { continentalSlotRegulation2027 as regulation } from "./continental-slot-regulations";

const country = (id: string) => regulation.countries.find(c => c.country === id)!;
const chile = country("chile"), argentina = country("argentina"), brasil = country("brasil");
const clubs = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const pick = (result: readonly SlotAssignment[], cup: "libertadores" | "sudamericana", label: string) =>
  result.find(a => a.slot.cup === cup && a.slot.label === label)!;
const lib = (result: readonly SlotAssignment[], label: string) => pick(result, "libertadores", label);
const sud = (result: readonly SlotAssignment[], label: string) => pick(result, "sudamericana", label);
const holders = (result: readonly SlotAssignment[], cup: "libertadores" | "sudamericana") =>
  result.filter(a => a.slot.cup === cup).map(a => a.club);
const none = { libertadores: null, sudamericana: null };

describe("fichas de cupos 2027", () => {
  it("registra 47 cupos de Libertadores: Brasil 7, Argentina 6, los demás 4 y dos campeones", () => {
    const count = (id: string) => country(id).slots.filter(s => s.cup === "libertadores").length;
    expect(count("brasil")).toBe(7);
    expect(count("argentina")).toBe(6);
    for (const id of ["chile", "bolivia", "colombia", "ecuador", "paraguay", "peru", "uruguay", "venezuela"]) expect(count(id)).toBe(4);
    expect(regulation.defendingChampionSlots).toHaveLength(2);
    expect(regulation.distributionEvidence?.status).toBe("provisional");
  });

  it("las vías nacionales de Chile, Argentina y Brasil citan su reglamento oficial", () => {
    for (const c of [chile, argentina, brasil]) for (const s of c.slots) {
      expect(s.routeEvidence?.status).toBe("verified");
      expect(s.routeEvidence?.url).toMatch(/^https:\/\//);
    }
  });

  it("solo Brasil tiene fases de entrada verificadas; el resto queda por definir", () => {
    expect(brasil.slots.filter(s => s.cup === "libertadores").map(s => s.phase))
      .toEqual(["groups", "groups", "groups", "groups", "preliminary", "groups", "preliminary"]);
    expect([...chile.slots, ...argentina.slots].every(s => s.phase === undefined)).toBe(true);
    expect(argentina.openQuestions?.join(" ")).toContain("Campeón de Liga");
  });
});

describe("Chile (bases ANFP 2026, arts. 85–87)", () => {
  const table = clubs("c", 16);

  it("reparte Chile 1–4 y la Sudamericana sin corrimientos", () => {
    const r = allocateChile(chile, { table, copaDeLaLiga: { champion: "c7", runnerUp: "c9" },
      copaChile: { champion: "c8", runnerUp: "c10" }, chile4: { winner: "c3", loser: "c8" } }, none);
    expect(holders(r, "libertadores")).toEqual(["c1", "c2", "c7", "c3"]);
    expect(holders(r, "sudamericana")).toEqual(["c4", "c5", "c6", "c8"]);
    expect(r.every(a => a.status === "verified")).toBe(true);
  });

  it("art. 87.1: si el campeón de la Copa de la Liga ya es Chile 1, Chile 3 pasa al otro finalista", () => {
    const r = allocateChile(chile, { table, copaDeLaLiga: { champion: "c1", runnerUp: "c5" },
      copaChile: { champion: "c9", runnerUp: "c10" }, chile4: { winner: "c9", loser: "c3" } }, none);
    expect(lib(r, "Chile 3")).toMatchObject({ club: "c5", reassigned: true, status: "verified" });
    expect(holders(r, "sudamericana")).toEqual(["c4", "c6", "c7", "c3"]);
  });

  it("art. 87.2: si los dos finalistas ya son Chile 1 y 2, Chile 3 es el 3.º y el 4.º juega por Chile 4", () => {
    const r = allocateChile(chile, { table, copaDeLaLiga: { champion: "c1", runnerUp: "c2" },
      copaChile: { champion: "c9", runnerUp: "c10" }, chile4: { winner: "c4", loser: "c9" } }, none);
    expect(holders(r, "libertadores")).toEqual(["c1", "c2", "c3", "c4"]);
    expect(holders(r, "sudamericana")).toEqual(["c5", "c6", "c7", "c9"]);
  });

  it("art. 87.3: si el campeón de la Copa Chile ya clasificó, juega el otro finalista", () => {
    const r = allocateChile(chile, { table, copaDeLaLiga: { champion: "c7", runnerUp: "c9" },
      copaChile: { champion: "c2", runnerUp: "c11" } }, none);
    expect(lib(r, "Chile 4")).toMatchObject({ status: "pending" });
    expect(lib(r, "Chile 4").reasons.join(" ")).toContain("art. 87.3");
    expect(holders(r, "sudamericana").slice(0, 3)).toEqual(["c4", "c5", "c6"]);
  });

  it("art. 87.4: si los dos finalistas de la Copa Chile ya clasificaron, juega el 4.º de la tabla", () => {
    const r = allocateChile(chile, { table, copaDeLaLiga: { champion: "c7", runnerUp: "c9" },
      copaChile: { champion: "c1", runnerUp: "c2" }, chile4: { winner: "c4", loser: "c3" } }, none);
    expect(holders(r, "libertadores")).toEqual(["c1", "c2", "c7", "c4"]);
    expect(holders(r, "sudamericana")).toEqual(["c5", "c6", "c8", "c3"]);
  });

  it("sin el partido por Chile 4, sus dos cupos quedan por definir y el resto se reparte", () => {
    const r = allocateChile(chile, { table, copaDeLaLiga: { champion: "c7", runnerUp: "c9" },
      copaChile: { champion: "c8", runnerUp: "c10" } }, none);
    expect(lib(r, "Chile 4")).toMatchObject({ status: "pending" });
    expect(lib(r, "Chile 4").club).toBeUndefined();
    expect(sud(r, "Chile 4").status).toBe("pending");
    expect(holders(r, "sudamericana").slice(0, 3)).toEqual(["c4", "c5", "c6"]);
  });

  it("rechaza un resultado del partido por Chile 4 entre clubes que no lo juegan", () => {
    const r = allocateChile(chile, { table, copaDeLaLiga: { champion: "c7", runnerUp: "c9" },
      copaChile: { champion: "c8", runnerUp: "c10" }, chile4: { winner: "c5", loser: "c8" } }, none);
    expect(lib(r, "Chile 4").status).toBe("pending");
  });

  it("si el campeón de la Copa de la Liga es el 3.º, el siguiente juega por Chile 4 como interpretación provisional", () => {
    const r = allocateChile(chile, { table, copaDeLaLiga: { champion: "c3", runnerUp: "c9" },
      copaChile: { champion: "c8", runnerUp: "c10" }, chile4: { winner: "c4", loser: "c8" } }, none);
    expect(lib(r, "Chile 3").club).toBe("c3");
    expect(lib(r, "Chile 4")).toMatchObject({ club: "c4", status: "provisional" });
  });

  it("deja por definir lo que las bases no regulan", () => {
    const sameClub = allocateChile(chile, { table, copaDeLaLiga: { champion: "c7", runnerUp: "c9" },
      copaChile: { champion: "c3", runnerUp: "c10" } }, none);
    expect(lib(sameClub, "Chile 4").reasons.join(" ")).toContain("no regulan");
    const champion = allocateChile(chile, { table, copaDeLaLiga: { champion: "c7", runnerUp: "c9" },
      copaChile: { champion: "c8", runnerUp: "c10" } }, { libertadores: "c1", sudamericana: null });
    expect(lib(champion, "Chile 1")).toMatchObject({ status: "pending" });
    expect(lib(champion, "Chile 1").club).toBeUndefined();
  });

  it("sin tabla final todo queda por definir", () => {
    expect(allocateChile(chile, undefined).every(a => a.status === "pending" && !a.club)).toBe(true);
  });
});

describe("Argentina (reglamento LPF 2026, arts. 24, 27 y 28)", () => {
  const table = clubs("a", 30);
  const copa = (champion: string, ...rounds: string[][]) => ({ champion, rounds: [[champion], ...rounds] });
  const base = { generalTable: table, apertura: "a5", clausura: "a10", relegated: ["a29", "a30"],
    copaArgentina: copa("a12", ["a20"], ["a3", "a7"]) };

  it("reparte Argentina 1–6 y la Sudamericana por Tabla General", () => {
    const r = allocateArgentina(argentina, base, none);
    expect(holders(r, "libertadores")).toEqual(["a5", "a10", "a12", "a1", "a2", "a3"]);
    expect(holders(r, "sudamericana")).toEqual(["a4", "a6", "a7", "a8", "a9", "a11"]);
    expect(r.every(a => a.status === "verified")).toBe(true);
  });

  it("el Campeón de Liga no tiene cupo propio: entra por Tabla General si no clasificó antes (art. 27.4)", () => {
    const r = allocateArgentina(argentina, { ...base, apertura: "a1" }, none);
    expect(lib(r, "Argentina 1").club).toBe("a1");
    expect(lib(r, "Argentina 4").club).toBe("a2");
  });

  it("art. 27.7: un mismo campeón de Apertura y Clausura libera Argentina 2 para la Tabla General", () => {
    const r = allocateArgentina(argentina, { ...base, clausura: "a5" }, none);
    expect(lib(r, "Argentina 2")).toMatchObject({ club: "a1", reassigned: true });
    expect(holders(r, "libertadores")).toEqual(["a5", "a1", "a12", "a2", "a3", "a4"]);
  });

  it("arts. 27.8 y 27.8.1: Argentina 3 pasa al club de Primera mejor ubicado en la copa, con empates por Tabla General", () => {
    const r = allocateArgentina(argentina, { ...base, copaArgentina: copa("a5", ["b-ascenso"], ["a7", "a3"]) }, none);
    expect(lib(r, "Argentina 3")).toMatchObject({ club: "a3", reassigned: true });
    expect(lib(r, "Argentina 3").reasons.join(" ")).toContain("art. 27.8");
  });

  it("art. 28.2.2: un campeón de la Copa Argentina del ascenso no juega la Libertadores", () => {
    const r = allocateArgentina(argentina, { ...base, copaArgentina: copa("b-ascenso", ["a20"], ["a3"]) }, none);
    expect(lib(r, "Argentina 3").club).toBe("a20");
  });

  it("art. 28.2.1: un campeón descendido pierde su plaza, que pasa a la Tabla General", () => {
    const r = allocateArgentina(argentina, { ...base, apertura: "a30" }, none);
    expect(lib(r, "Argentina 1")).toMatchObject({ club: "a1", reassigned: true });
    expect(r.some(a => a.club === "a30")).toBe(false);
  });

  it("art. 28.2: los descendidos se saltean en la Tabla General", () => {
    const r = allocateArgentina(argentina, { ...base, relegated: ["a2", "a30"] }, none);
    expect(holders(r, "libertadores").slice(3)).toEqual(["a1", "a3", "a4"]);
    expect(r.some(a => a.club === "a2")).toBe(false);
  });

  it("art. 27.9: un campeón argentino de la Libertadores 2026 ocupa su plaza extra y la tabla se corre", () => {
    const r = allocateArgentina(argentina, base, { libertadores: "a1", sudamericana: "extranjero" });
    expect(holders(r, "libertadores")).toEqual(["a5", "a10", "a12", "a2", "a3", "a4"]);
    expect(r.some(a => a.club === "a1")).toBe(false);
  });

  it("sin los campeones continentales 2026 el reparto es provisional", () => {
    const r = allocateArgentina(argentina, base, {});
    expect(r.every(a => a.status === "provisional")).toBe(true);
    expect(r[0].reasons.join(" ")).toContain("arts. 27.9 y 27.10");
  });

  it("sin descensos: Argentina 1–3 se asignan como provisionales y el resto queda por definir con el motivo exacto", () => {
    const pendingReason = "Para calcular los promedios faltan las temporadas 2024 y 2025 de la Liga Profesional.";
    const r = allocateArgentina(argentina, { ...base, relegated: undefined, clubs: table, relegationPending: [pendingReason] }, none);
    expect(holders(r, "libertadores")).toEqual(["a5", "a10", "a12", undefined, undefined, undefined]);
    expect(["Argentina 1", "Argentina 2", "Argentina 3"].map(label => lib(r, label).status)).toEqual(["provisional", "provisional", "provisional"]);
    expect(lib(r, "Argentina 1").reasons.join(" ")).toContain("art. 28.2.1");
    expect(lib(r, "Argentina 4").reasons.join(" ")).toBe(`Faltan los descensos de 2026 (art. 26). ${pendingReason}`);
    expect(r.filter(a => a.slot.cup === "sudamericana").every(a => a.status === "pending" && a.reasons.join(" ").includes(pendingReason))).toBe(true);
  });

  it("sin Tabla General: Argentina 1–3 no esperan a la tabla; los cupos por tabla dicen por qué faltan", () => {
    const r = allocateArgentina(argentina, { ...base, generalTable: undefined, clubs: table,
      generalTablePending: ["Tabla General 2026: empate sin resolver entre a3, a4."] }, none);
    expect(holders(r, "libertadores")).toEqual(["a5", "a10", "a12", undefined, undefined, undefined]);
    expect(lib(r, "Argentina 1").status).toBe("verified");
    expect(lib(r, "Argentina 5").reasons.join(" ")).toContain("empate sin resolver entre a3, a4");
  });

  it("un cupo de campeón liberado espera a la tabla y a los descensos", () => {
    const r = allocateArgentina(argentina, { ...base, clausura: "a5", relegated: undefined, clubs: table }, none);
    expect(lib(r, "Argentina 2").club).toBeUndefined();
    expect(lib(r, "Argentina 2").reasons.join(" ")).toContain("art. 27.7");
  });

  it("sin la copa ni los campeones: cada cupo dice qué le falta", () => {
    const r = allocateArgentina(argentina, { generalTable: table, relegated: ["a29", "a30"] }, none);
    expect(lib(r, "Argentina 1").reasons).toContain("Falta el campeón del Apertura.");
    expect(lib(r, "Argentina 3").reasons).toContain("Falta el campeón de la Copa Argentina 2026.");
    expect(holders(r, "libertadores")).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
    expect(lib(r, "Argentina 4").reasons.join(" ")).toContain("Depende de los campeones");
  });
});

describe("Brasil (REC Série A 2026, arts. 6.º y 7.º)", () => {
  const table = clubs("b", 20);

  it("reparte cinco vagas de la Série A, dos de la Copa do Brasil y seis de la Sudamericana", () => {
    const r = allocateBrasil(brasil, { table, copaDoBrasil: { champion: "b10", runnerUp: "b12" } }, none);
    expect(holders(r, "libertadores")).toEqual(["b1", "b2", "b3", "b4", "b5", "b10", "b12"]);
    expect(holders(r, "sudamericana")).toEqual(["b6", "b7", "b8", "b9", "b11", "b13"]);
    expect(r.every(a => a.status === "verified")).toBe(true);
  });

  it("§§ 4.º y 5.º: campeón de la copa en el G4, la vaga directa pasa al subcampeón y la preliminar a la Série A", () => {
    const r = allocateBrasil(brasil, { table, copaDoBrasil: { champion: "b2", runnerUp: "b12" } }, none);
    expect(lib(r, "Brasil 6")).toMatchObject({ club: "b12", status: "verified" });
    expect(lib(r, "Brasil 7")).toMatchObject({ club: "b6", status: "provisional", reassigned: true });
    expect(holders(r, "sudamericana")[0]).toBe("b7");
  });

  it("§ 3.º: el 5.º campeón de la copa toma la vaga de grupos y la suya se repasa", () => {
    const r = allocateBrasil(brasil, { table, copaDoBrasil: { champion: "b5", runnerUp: "b12" } }, none);
    expect(lib(r, "Brasil 6").club).toBe("b5");
    expect(lib(r, "Brasil 5")).toMatchObject({ club: "b6", reassigned: true });
  });

  it("§ 3.º: el subcampeón que ya está en el G4 libera la vaga preliminar", () => {
    const r = allocateBrasil(brasil, { table, copaDoBrasil: { champion: "b10", runnerUp: "b3" } }, none);
    expect(lib(r, "Brasil 7")).toMatchObject({ club: "b6", reassigned: true });
  });

  it("§ 4.º: el subcampeón 5.º conserva la vaga de la Série A y la de la copa se repasa", () => {
    const r = allocateBrasil(brasil, { table, copaDoBrasil: { champion: "b10", runnerUp: "b5" } }, none);
    expect(lib(r, "Brasil 5").club).toBe("b5");
    expect(lib(r, "Brasil 7").club).toBe("b6");
  });

  it("§ 2.º: un campeón continental ocupa la plaza de la CONMEBOL y su vaga nacional se repasa", () => {
    const r = allocateBrasil(brasil, { table, copaDoBrasil: { champion: "b10", runnerUp: "b12" } }, { libertadores: "b1", sudamericana: null });
    expect(lib(r, "Brasil 1")).toMatchObject({ club: "b6", reassigned: true, status: "provisional" });
    expect(r.some(a => a.club === "b1")).toBe(false);
  });

  it("deja provisional lo que el REC no regula: campeón y subcampeón de la copa ya en el G4", () => {
    const r = allocateBrasil(brasil, { table, copaDoBrasil: { champion: "b1", runnerUp: "b2" } }, none);
    expect(lib(r, "Brasil 6")).toMatchObject({ club: "b6", status: "provisional" });
    expect(lib(r, "Brasil 6").reasons.join(" ")).toContain("no regula");
  });

  it("sin la final de la Copa do Brasil, sus vagas y la Sudamericana quedan por definir", () => {
    const r = allocateBrasil(brasil, { table }, none);
    expect(holders(r, "libertadores").slice(0, 5)).toEqual(["b1", "b2", "b3", "b4", "b5"]);
    expect(lib(r, "Brasil 6").status).toBe("pending");
    expect(r.filter(a => a.slot.cup === "sudamericana").every(a => a.status === "pending")).toBe(true);
  });
});

describe("edición completa", () => {
  it("los países sin simular y los campeones desconocidos quedan por definir", () => {
    const result = allocateContinentalSlots(regulation, { chile: { table: clubs("c", 16) } });
    expect(result.libertadores).toHaveLength(47);
    const uruguay = result.libertadores.filter(a => a.slot.country === "uruguay");
    expect(uruguay.every(a => a.status === "pending" && !a.club)).toBe(true);
    expect(uruguay[0].reasons[0]).toContain("Por definir");
    expect(result.libertadores.filter(a => a.slot.country === "conmebol").every(a => a.status === "pending")).toBe(true);
  });

  it("los campeones vigentes ocupan su plaza como provisional (reparto de fuente secundaria)", () => {
    const result = allocateContinentalSlots(regulation, { defending: { libertadores: "p1", sudamericana: "p2" } });
    expect(result.libertadores.filter(a => a.slot.country === "conmebol").map(a => [a.club, a.status]))
      .toEqual([["p1", "provisional"], ["p2", "provisional"]]);
  });

  it("un mismo club en dos cupos queda pendiente", () => {
    const result = allocateContinentalSlots(regulation, {
      defending: { libertadores: "x", sudamericana: null },
      brasil: { table: ["x", ...clubs("b", 19)].slice(0, 20), copaDoBrasil: { champion: "b10", runnerUp: "b12" } },
    });
    expect(result.libertadores.filter(a => a.club === "x")).toHaveLength(1);
    const chileDuplicate = allocateContinentalSlots(regulation, {
      chile: { table: clubs("c", 16), copaDeLaLiga: { champion: "c7", runnerUp: "c9" }, copaChile: { champion: "c8", runnerUp: "c10" }, chile4: { winner: "c3", loser: "c8" } },
      brasil: { table: ["c7", ...clubs("b", 19)], copaDoBrasil: { champion: "b10", runnerUp: "b12" } },
      defending: none,
    });
    expect(chileDuplicate.libertadores.filter(a => a.club === "c7").every(a => a.status === "pending")).toBe(true);
  });
});
