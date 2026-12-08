import type {
  ContinentalSlot,
  ContinentalSlotRegulation,
  CountrySlotRegulation,
  SlotCountry,
  SlotEvidence,
} from "../entities/continental-slot-regulation";
import type { ContinentalCup } from "../entities/continental-plan";
import { LPF_RULES_URL, SERIE_A_RULES_URL } from "./second-division-rules";

/**
 * Slot sheets for CONMEBOL Libertadores and Sudamericana 2027 (qualifying season 2026).
 * Every rule cites what was read; nothing here is inferred. See docs/continental-qualification.md.
 */
export const ANFP_PRIMERA_2026_BASES_URL = "https://www.anfp.cl/?jet_download=52fbfdcaf815f14368bd4dd66b095f04f533b6cc";
export const LIBERTADORES_2027_DISTRIBUTION_URL = "https://es.wikipedia.org/wiki/Anexo:Equipos_participantes_en_la_Copa_Libertadores_2027";

const anfp = (articles: string): SlotEvidence =>
  ({ status: "verified", reference: `Bases Campeonato Nacional de Primera División 2026 (ANFP), ${articles}`, url: ANFP_PRIMERA_2026_BASES_URL });
const lpf = (articles: string): SlotEvidence =>
  ({ status: "verified", reference: `Reglamento Torneos Primera División 2026 (LPF), ${articles}`, url: LPF_RULES_URL });
const cbf = (articles: string): SlotEvidence =>
  ({ status: "verified", reference: `REC Brasileirão Série A 2026 (CBF), ${articles}`, url: SERIE_A_RULES_URL });
const distribution: SlotEvidence = {
  status: "provisional",
  reference: "Fuente secundaria (Wikipedia, con notas de prensa): 47 equipos; Brasil 7, Argentina 6, los demás países 4 y dos cupos para los campeones de Libertadores y Sudamericana 2026. El sitio de la CONMEBOL no pudo consultarse.",
  url: LIBERTADORES_2027_DISTRIBUTION_URL,
};

function slot(cup: ContinentalCup, country: SlotCountry, label: string, route: string,
  extra: Partial<Pick<ContinentalSlot, "routeEvidence" | "phase" | "phaseEvidence" | "shortLabel">> = {}, id?: string): ContinentalSlot {
  const key = id ?? label.toLocaleLowerCase("es").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-");
  return { id: `${cup}-${key}`, label, cup, country, route, ...extra };
}

const chile: CountrySlotRegulation = {
  country: "chile", name: "Chile", allocation: "chile-anfp-2026",
  libertadoresCountEvidence: anfp("art. 85"), sudamericanaCountEvidence: anfp("art. 86"),
  slots: [
    slot("libertadores", "chile", "Chile 1", "1.º de la tabla de la Liga de Primera 2026", { routeEvidence: anfp("art. 85.1") }),
    slot("libertadores", "chile", "Chile 2", "2.º de la tabla de la Liga de Primera 2026", { routeEvidence: anfp("art. 85.2") }),
    slot("libertadores", "chile", "Chile 3", "Campeón de la Copa de la Liga 2026", { routeEvidence: anfp("arts. 85.3 y 87.1–87.2") }),
    slot("libertadores", "chile", "Chile 4", "Ganador del partido único entre el 3.º de la tabla y el campeón de la Copa Chile 2026", { routeEvidence: anfp("arts. 85.4 y 87.3–87.4") }),
    slot("sudamericana", "chile", "Chile 1", "4.º de la tabla, sin contar a los ya clasificados", { routeEvidence: anfp("arts. 86.1 y 87") }),
    slot("sudamericana", "chile", "Chile 2", "5.º de la tabla, sin contar a los ya clasificados", { routeEvidence: anfp("arts. 86.2 y 87") }),
    slot("sudamericana", "chile", "Chile 3", "6.º de la tabla, sin contar a los ya clasificados", { routeEvidence: anfp("arts. 86.3 y 87") }),
    slot("sudamericana", "chile", "Chile 4", "Perdedor del partido único por Chile 4", { routeEvidence: anfp("art. 86.4") }),
  ],
  openQuestions: [
    "Fase de entrada de cada cupo chileno: no está en las bases de la ANFP y no se pudo leer en una fuente de la CONMEBOL.",
    "Qué pasa con el cupo nacional de un club chileno que además es campeón de la Libertadores o la Sudamericana 2026: las bases no lo regulan.",
    "Qué pasa si el campeón de la Copa de la Liga es el 3.º de la tabla (quién juega el partido por Chile 4) o si el club del partido por tabla es también el finalista de la Copa Chile: las bases no lo regulan.",
    "Sede, prórroga y penales del partido por Chile 4: no están en los artículos de clasificación.",
  ],
};

const argentina: CountrySlotRegulation = {
  country: "argentina", name: "Argentina", allocation: "argentina-lpf-2026",
  libertadoresCountEvidence: lpf("art. 27"), sudamericanaCountEvidence: lpf("art. 28.1"),
  slots: [
    slot("libertadores", "argentina", "Argentina 1", "Campeón del Torneo Apertura 2026", { routeEvidence: lpf("arts. 27.1, 27.9 y 28.2.1") }),
    slot("libertadores", "argentina", "Argentina 2", "Campeón del Torneo Clausura 2026", { routeEvidence: lpf("arts. 27.2, 27.7, 27.9 y 28.2.1") }),
    slot("libertadores", "argentina", "Argentina 3", "Campeón de la Copa Argentina 2026 (si no puede, el club de Primera mejor ubicado en la copa)", { routeEvidence: lpf("arts. 27.3, 27.8, 27.8.1, 27.9.b y 28.2.2") }),
    slot("libertadores", "argentina", "Argentina 4", "Mejor ubicado en la Tabla General 2026 sin los anteriores", { routeEvidence: lpf("arts. 24 y 27.4") }),
    slot("libertadores", "argentina", "Argentina 5", "Siguiente de la Tabla General 2026", { routeEvidence: lpf("art. 27.5") }),
    slot("libertadores", "argentina", "Argentina 6", "Siguiente de la Tabla General 2026", { routeEvidence: lpf("art. 27.6") }),
    ...[1, 2, 3, 4, 5, 6].map(n => slot("sudamericana", "argentina", `Argentina ${n}`, "Tabla General 2026, sin los clasificados a la Libertadores ni los descendidos", { routeEvidence: lpf("arts. 28.1 y 28.2") })),
  ],
  openQuestions: [
    "Fase de entrada de cada cupo argentino: el reglamento LPF no la fija. La prensa (ESPN, 5-3-2026) dice que el último clasificado por la Tabla General juega la Fase 2, pero también que ese cambio se aplicaría a la edición 2028.",
    "El «Campeón de Liga 2026» (art. 24.2) no tiene un cupo propio: entra por la Tabla General (art. 27.4) si no clasificó antes.",
    "Edición 2028 (temporada 2027): no hay reglamento LPF 2027 registrado; sus cupos, incluido el «Campeón de Liga» de la tabla de 30, quedan por definir.",
  ],
};

const brasil: CountrySlotRegulation = {
  country: "brasil", name: "Brasil", allocation: "brasil-cbf-2026",
  libertadoresCountEvidence: cbf("art. 6.º y § 1.º"), sudamericanaCountEvidence: cbf("art. 7.º"),
  slots: [
    ...[1, 2, 3, 4].map(n => slot("libertadores", "brasil", `Brasil ${n}`, `${n}.º de la Série A 2026`, { routeEvidence: cbf("art. 6.º, a–d, y §§ 2.º–5.º"), phase: "groups", phaseEvidence: cbf("art. 6.º, a–d") })),
    slot("libertadores", "brasil", "Brasil 5", "5.º de la Série A 2026", { routeEvidence: cbf("art. 6.º, e, y §§ 2.º–5.º"), phase: "preliminary", phaseEvidence: cbf("art. 6.º, e") }),
    slot("libertadores", "brasil", "Brasil 6", "Campeón de la Copa do Brasil 2026", { routeEvidence: cbf("art. 6.º § 1.º, a, y §§ 2.º–5.º"), phase: "groups", phaseEvidence: cbf("art. 6.º § 1.º, a") }),
    slot("libertadores", "brasil", "Brasil 7", "Subcampeón de la Copa do Brasil 2026", { routeEvidence: cbf("art. 6.º § 1.º, b, y §§ 2.º–5.º"), phase: "preliminary", phaseEvidence: cbf("art. 6.º § 1.º, b") }),
    ...[1, 2, 3, 4, 5, 6].map(n => slot("sudamericana", "brasil", `Brasil ${n}`, "Série A 2026, sin los clasificados a la Libertadores", { routeEvidence: cbf("art. 7.º") })),
  ],
  openQuestions: [
    "«Fase Preliminar» de Brasil 5 y Brasil 7: el REC no dice si es la Fase 1, 2 o 3.",
    "Si una vaga se repasa a un club peor ubicado, el REC no dice si conserva su fase o si la tabla se reordena; se conserva la fase de la vaga y se marca como provisional.",
    "Si el subcampeón de la Copa do Brasil ya entra a la fase de grupos por la Série A o por un título continental cuando el campeón también clasificó por otra vía: el REC no lo regula.",
    "Fase de entrada de los cupos de la Sudamericana: no está en el REC.",
  ],
};

const otherCountries: readonly [Exclude<SlotCountry, "conmebol" | "chile" | "argentina" | "brasil">, string][] = [
  ["bolivia", "Bolivia"], ["colombia", "Colombia"], ["ecuador", "Ecuador"], ["paraguay", "Paraguay"],
  ["peru", "Perú"], ["uruguay", "Uruguay"], ["venezuela", "Venezuela"],
];

const notSimulated = "Por definir: país sin reglamento registrado ni temporada simulada";

export const continentalSlotRegulation2027: ContinentalSlotRegulation = {
  edition: 2027,
  qualifyingSeason: 2026,
  distributionEvidence: distribution,
  countries: [
    argentina, brasil, chile,
    ...otherCountries.map(([country, name]): CountrySlotRegulation => ({
      country, name, libertadoresCountEvidence: distribution,
      slots: [1, 2, 3, 4].map(n => slot("libertadores", country, `${name} ${n}`, notSimulated)),
      openQuestions: [`Cupos de ${name} en la Sudamericana 2027 y fase de entrada de sus cupos de Libertadores: no registrados.`],
    })),
  ],
  defendingChampionSlots: [
    slot("libertadores", "conmebol", "Campeón de la Libertadores 2026", "Campeón de la CONMEBOL Libertadores 2026", { routeEvidence: distribution, shortLabel: "Campeón CL 2026" }, "campeon-libertadores"),
    slot("libertadores", "conmebol", "Campeón de la Sudamericana 2026", "Campeón de la CONMEBOL Sudamericana 2026", { routeEvidence: distribution, shortLabel: "Campeón CS 2026" }, "campeon-sudamericana"),
  ],
  openQuestions: [
    "Reglamento CONMEBOL de la Libertadores y la Sudamericana 2027: el sitio de la CONMEBOL rechazó la consulta (403). El número de cupos por país sale de una fuente secundaria y las fases de entrada, salvo las de Brasil, quedan por definir.",
    "Fase de entrada de los campeones de Libertadores y Sudamericana 2026: no registrada.",
  ],
};

export const continentalSlotRegulations: readonly ContinentalSlotRegulation[] = [continentalSlotRegulation2027];

export function continentalSlotRegulationFor(edition: number): ContinentalSlotRegulation | undefined {
  return continentalSlotRegulations.find(r => r.edition === edition);
}

export const continentalEntryPhaseLabels: Readonly<Record<NonNullable<ContinentalSlot["phase"]>, string>> = {
  groups: "Fase de grupos", "phase-3": "Fase 3", "phase-2": "Fase 2", "phase-1": "Fase 1", preliminary: "Fase preliminar",
};
