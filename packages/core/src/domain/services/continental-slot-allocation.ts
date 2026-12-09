import type {
  ContinentalSlot,
  ContinentalSlotRegulation,
  CountrySlotRegulation,
} from "../entities/continental-slot-regulation";

/**
 * Pure allocation of the continental slots of one edition. Clubs are opaque keys: the caller decides
 * club identity across tournaments (stable ids or explicit identity tokens), never this module.
 */
export type SlotAssignmentStatus = "verified" | "provisional" | "pending";

export interface SlotAssignment {
  readonly slot: ContinentalSlot;
  /** Club key; undefined means «Por definir». */
  readonly club?: string;
  readonly status: SlotAssignmentStatus;
  readonly reasons: readonly string[];
  /** The club received a slot vacated by another club (corrimiento). */
  readonly reassigned?: boolean;
  /** Chile 4: the two clubs of the single match, once known. */
  readonly contenders?: readonly [string, string];
}

export interface CupFinal { readonly champion: string; readonly runnerUp: string }

/**
 * `undefined`: the champion is unknown; `null`: known not to be relevant (e.g. not modelled);
 * a string: the champion's club key.
 */
export interface DefendingChampions {
  readonly libertadores?: string | null;
  readonly sudamericana?: string | null;
}

export interface ChileSlotInputs {
  /** Final table of the Liga de Primera 2026 (art. 82), best first. */
  readonly table?: readonly string[];
  readonly copaDeLaLiga?: CupFinal;
  readonly copaChile?: CupFinal;
  /** Result of the single match for Chile 4 (art. 85.4). */
  readonly chile4?: { readonly winner: string; readonly loser: string };
}

export interface ArgentinaSlotInputs {
  /** Tabla General 2026 (art. 24), best first. */
  readonly generalTable?: readonly string[];
  readonly apertura?: string;
  readonly clausura?: string;
  /** Copa Argentina 2026: champion and clubs grouped by the round they reached, best first (champion group first). */
  readonly copaArgentina?: { readonly champion: string; readonly rounds: readonly (readonly string[])[] };
  /** Clubs relegated at the end of 2026; undefined while relegation is unresolved. */
  readonly relegated?: readonly string[];
  /** Every club of the Liga Profesional 2026: membership is known even without a final Tabla General. */
  readonly clubs?: readonly string[];
  /** Why the relegations are unresolved (e.g. which seasons the averages lack), shown on each slot they block. */
  readonly relegationPending?: readonly string[];
  /** Why the Tabla General cannot be used yet, shown on each slot it blocks. */
  readonly generalTablePending?: readonly string[];
}

export interface BrasilSlotInputs {
  /** Final table of the Série A 2026, best first. */
  readonly table?: readonly string[];
  readonly copaDoBrasil?: CupFinal;
}

export interface ContinentalSlotInputs {
  readonly chile?: ChileSlotInputs;
  readonly argentina?: ArgentinaSlotInputs;
  readonly brasil?: BrasilSlotInputs;
  readonly defending?: DefendingChampions;
}

export interface ContinentalSlotAllocation {
  readonly edition: number;
  readonly qualifyingSeason: number;
  readonly libertadores: readonly SlotAssignment[];
  readonly sudamericana: readonly SlotAssignment[];
}

const rank: Record<SlotAssignmentStatus, number> = { verified: 0, provisional: 1, pending: 2 };
const worst = (...statuses: SlotAssignmentStatus[]): SlotAssignmentStatus =>
  statuses.reduce((a, b) => rank[b] > rank[a] ? b : a, "verified");

/** Status implied by the rule's own evidence: a press-only rule is provisional, a missing one pending. */
function ruleStatus(slot: ContinentalSlot): SlotAssignmentStatus {
  return !slot.routeEvidence ? "pending" : slot.routeEvidence.status === "verified" ? "verified" : "provisional";
}

class Assignments {
  private readonly items = new Map<string, { club?: string; status: SlotAssignmentStatus; reasons: string[]; reassigned?: boolean; contenders?: readonly [string, string] }>();
  constructor(private readonly regulation: CountrySlotRegulation) {}
  slot(cup: ContinentalSlot["cup"], label: string): ContinentalSlot {
    const found = this.regulation.slots.find(s => s.cup === cup && s.label === label);
    if (!found) throw new Error(`Cupo no registrado: ${label}.`);
    return found;
  }
  set(cup: ContinentalSlot["cup"], label: string, club: string | undefined, reason?: string,
    status: SlotAssignmentStatus = "verified", reassigned = false) {
    const id = this.slot(cup, label).id;
    const previous = this.items.get(id);
    this.items.set(id, { club, status: club === undefined ? "pending" : status,
      reasons: [...(previous?.reasons ?? []), ...(reason ? [reason] : [])], ...(reassigned ? { reassigned } : {}),
      ...(previous?.contenders ? { contenders: previous.contenders } : {}) });
  }
  setContenders(cup: ContinentalSlot["cup"], label: string, contenders: readonly [string, string]) {
    const item = this.items.get(this.slot(cup, label).id);
    if (item) item.contenders = contenders;
  }
  noteAll(reason: string, status: SlotAssignmentStatus) {
    for (const item of this.items.values()) { item.reasons.push(reason); item.status = worst(item.status, status); }
  }
  clubs(cup?: ContinentalSlot["cup"]): Set<string> {
    return new Set(this.regulation.slots.filter(s => !cup || s.cup === cup)
      .flatMap(s => { const club = this.items.get(s.id)?.club; return club ? [club] : []; }));
  }
  result(): SlotAssignment[] {
    return this.regulation.slots.map(slot => {
      const item = this.items.get(slot.id);
      if (!item) return { slot, status: "pending", reasons: ["Por definir."] };
      const status = item.club === undefined ? "pending" : worst(item.status, ruleStatus(slot));
      return { slot, ...(item.club !== undefined ? { club: item.club } : {}), status,
        reasons: [...new Set(item.reasons)], ...(item.reassigned ? { reassigned: true } : {}),
        ...(item.contenders ? { contenders: item.contenders } : {}) };
    });
  }
}

function pendingAll(regulation: CountrySlotRegulation, reason: string): SlotAssignment[] {
  return regulation.slots.map(slot => ({ slot, status: "pending", reasons: [reason] }));
}

const first = (table: readonly string[], excluded: ReadonlySet<string>, from = 0) =>
  table.slice(from).find(club => !excluded.has(club));

/** Chile: Bases ANFP Primera División 2026, arts. 85–87. */
export function allocateChile(regulation: CountrySlotRegulation, input: ChileSlotInputs | undefined,
  defending: DefendingChampions = {}): SlotAssignment[] {
  const table = input?.table;
  if (!table || table.length < 6) return pendingAll(regulation, "Falta la tabla final de la Liga de Primera 2026.");
  const a = new Assignments(regulation);
  a.set("libertadores", "Chile 1", table[0]);
  a.set("libertadores", "Chile 2", table[1]);
  const lib = new Set([table[0], table[1]]);

  // Chile 3 and the table side of the Chile 4 match (arts. 85.3, 87.1, 87.2).
  const liga = input.copaDeLaLiga;
  let tableSide: string | undefined;
  let tableSideStatus: SlotAssignmentStatus = "verified";
  let tableSideReason: string | undefined;
  if (!liga) {
    a.set("libertadores", "Chile 3", undefined, "Falta la final de la Copa de la Liga 2026.");
  } else if (!lib.has(liga.champion)) {
    a.set("libertadores", "Chile 3", liga.champion);
    lib.add(liga.champion);
  } else if (!lib.has(liga.runnerUp)) {
    a.set("libertadores", "Chile 3", liga.runnerUp, "El campeón de la Copa de la Liga ya era Chile 1 o 2: Chile 3 pasa al otro finalista (art. 87.1).", "verified", true);
    lib.add(liga.runnerUp);
  } else {
    a.set("libertadores", "Chile 3", table[2], "Los dos finalistas de la Copa de la Liga ya eran Chile 1 y 2: Chile 3 pasa al 3.º de la tabla (art. 87.2).", "verified", true);
    lib.add(table[2]);
    tableSide = table[3];
    tableSideReason = "El 4.º de la tabla juega el partido por Chile 4 (art. 87.2).";
  }
  if (liga && !tableSide) {
    if (!lib.has(table[2])) tableSide = table[2];
    else {
      tableSide = first(table, lib, 3);
      tableSideStatus = "provisional";
      tableSideReason = "El 3.º de la tabla ya es Chile 3: juega el partido el siguiente de la tabla. Las bases no regulan este caso; se aplica el criterio de no contar al club ya clasificado (art. 87).";
    }
  }

  // Copa Chile side of the Chile 4 match (arts. 85.4, 87.3, 87.4).
  const cup = input.copaChile;
  let cupSide: string | undefined;
  let cupSideReason: string | undefined;
  let contendersOpen: string | undefined = !liga ? "Depende de Chile 3." : !cup ? "Falta la final de la Copa Chile 2026." : undefined;
  if (liga && cup && tableSide) {
    if (cup.champion === tableSide) contendersOpen = "El campeón de la Copa Chile es el mismo club que juega el partido por la tabla: las bases no regulan este caso.";
    else if (!lib.has(cup.champion)) cupSide = cup.champion;
    else if (cup.runnerUp === tableSide) contendersOpen = "El otro finalista de la Copa Chile es el club que juega por la tabla: las bases no regulan este caso.";
    else if (!lib.has(cup.runnerUp)) {
      cupSide = cup.runnerUp;
      cupSideReason = "El campeón de la Copa Chile ya clasificó a la Libertadores: juega el partido el otro finalista (art. 87.3).";
    } else {
      cupSide = first(table, new Set([...lib, tableSide]), 3);
      cupSideReason = "Los dos finalistas de la Copa Chile ya clasificaron a la Libertadores: juega el partido el siguiente de la tabla (art. 87.4).";
    }
  }

  const match = input.chile4;
  const contenders = tableSide && cupSide ? [tableSide, cupSide] : undefined;
  if (!contenders) {
    const reason = contendersOpen ?? "Por definir.";
    a.set("libertadores", "Chile 4", undefined, reason);
    a.set("sudamericana", "Chile 4", undefined, reason);
    for (const n of [1, 2, 3]) a.set("sudamericana", `Chile ${n}`, undefined, `Depende de quiénes juegan el partido por Chile 4. ${reason}`);
  } else {
    const matchReason = [tableSideReason, cupSideReason].filter(Boolean).join(" ");
    const matchStatus = worst(tableSideStatus);
    if (!match) {
      const reason = `Falta el partido único por Chile 4 (art. 85.4).${matchReason ? ` ${matchReason}` : ""}`;
      a.set("libertadores", "Chile 4", undefined, reason);
      a.set("sudamericana", "Chile 4", undefined, reason);
    } else if (new Set([match.winner, match.loser]).size !== 2 || !contenders.includes(match.winner) || !contenders.includes(match.loser)) {
      const reason = "El resultado registrado del partido por Chile 4 no corresponde a los clubes que deben jugarlo.";
      a.set("libertadores", "Chile 4", undefined, reason);
      a.set("sudamericana", "Chile 4", undefined, reason);
    } else {
      a.set("libertadores", "Chile 4", match.winner, matchReason || undefined, matchStatus);
      a.set("sudamericana", "Chile 4", match.loser, matchReason || undefined, matchStatus);
    }
    a.setContenders("libertadores", "Chile 4", [tableSide!, cupSide!]);
    a.setContenders("sudamericana", "Chile 4", [tableSide!, cupSide!]);
    // Arts. 86 and 87: clubs already qualified or in the Chile 4 match are not counted.
    const excluded = new Set([...lib, ...contenders]);
    for (const n of [1, 2, 3]) {
      const club = first(table, excluded);
      if (club) excluded.add(club);
      const natural = table[2 + n];
      a.set("sudamericana", `Chile ${n}`, club,
        club !== natural ? "No se cuentan los clubes ya clasificados ni los del partido por Chile 4 (arts. 86 y 87.5)." : undefined,
        matchStatus, club !== natural);
    }
  }

  // The bases do not regulate a Chilean defending continental champion.
  for (const champion of [defending.libertadores, defending.sudamericana]) {
    if (!champion) continue;
    for (const assignment of a.result()) if (assignment.club === champion)
      a.set(assignment.slot.cup, assignment.slot.label, undefined,
        "Este club ya clasificó como campeón continental 2026 y las bases de la ANFP no regulan qué pasa con su cupo nacional.");
  }
  return a.result();
}

/**
 * Argentina: Reglamento LPF Primera División 2026, arts. 24, 27 y 28. Each slot is settled as soon as its own
 * inputs are: Argentina 1–3 (Apertura, Clausura, Copa Argentina) do not wait for the Tabla General or the
 * relegations, but stay provisional while a relegation could still vacate them (art. 28.2.1).
 */
export function allocateArgentina(regulation: CountrySlotRegulation, input: ArgentinaSlotInputs | undefined,
  defending: DefendingChampions = {}): SlotAssignment[] {
  if (!input) return pendingAll(regulation, "Falta la Liga Profesional 2026.");
  const table = input.generalTable, relegatedKnown = !!input.relegated;
  const members = new Set(input.clubs ?? table ?? []), relegated = new Set(input.relegated ?? []);
  const noTable = `Falta la Tabla General 2026.${input.generalTablePending?.length ? ` ${input.generalTablePending.join(" ")}` : ""}`;
  const noRelegations = `Faltan los descensos de 2026 (art. 26).${input.relegationPending?.length ? ` ${input.relegationPending.join(" ")}` : ""}`;
  const relegationRisk = "Provisional hasta conocer los descensos de 2026: si este club descendiera, no podría jugar la copa y su plaza pasaría a la Tabla General (art. 28.2.1).";
  // Arts. 27.9 and 27.10: an Argentine defending champion takes its own extra slot.
  const continental = new Set([defending.libertadores, defending.sudamericana].filter((c): c is string => !!c && members.has(c)));
  const a = new Assignments(regulation);
  const taken = new Set<string>(continental);
  const vacant: string[] = [];
  const vacatedReasons = new Map<string, string>();
  const assign = (label: string, club: string, reason?: string, reassigned = false) => {
    a.set("libertadores", label, club, relegatedKnown ? reason : [reason, relegationRisk].filter(Boolean).join(" "),
      relegatedKnown ? "verified" : "provisional", reassigned);
    taken.add(club);
  };
  const half = (label: string, club: string | undefined, name: string) => {
    if (!club) { a.set("libertadores", label, undefined, `Falta el campeón del ${name}.`); return; }
    const reason = relegated.has(club) ? "El campeón descendió: no puede jugar la copa (art. 28.2.1); su plaza pasa a la Tabla General."
      : continental.has(club) ? "El campeón ya clasificó como campeón continental 2026: su plaza pasa a la Tabla General (art. 27.9/27.10)."
        : taken.has(club) ? "El mismo club ganó el Apertura y el Clausura: la plaza pasa a la Tabla General (art. 27.7)." : undefined;
    if (!reason) { assign(label, club); return; }
    vacant.push(label); vacatedReasons.set(label, reason);
  };
  half("Argentina 1", input.apertura, "Apertura");
  half("Argentina 2", input.clausura, "Clausura");

  // Argentina 3 always belongs to the Copa Argentina (arts. 27.3, 27.8, 27.8.1, 27.9.b, 28.2.2).
  const copa = input.copaArgentina;
  if (!copa) a.set("libertadores", "Argentina 3", undefined, "Falta el campeón de la Copa Argentina 2026.");
  else if (!members.size) a.set("libertadores", "Argentina 3", undefined, "Faltan los clubes de la Liga Profesional 2026 para saber si el campeón de la Copa Argentina es de Primera (art. 28.2.2).");
  else {
    const eligible = (club: string) => members.has(club) && !relegated.has(club) && !taken.has(club);
    if (eligible(copa.champion)) assign("Argentina 3", copa.champion);
    else {
      const why = !members.has(copa.champion) ? "el campeón no es de Primera División (art. 28.2.2)"
        : relegated.has(copa.champion) ? "el campeón descendió (art. 28.2.2)"
          : continental.has(copa.champion) ? "el campeón ya clasificó como campeón continental (art. 27.9.b/27.10.b)"
            : "el campeón ya ocupa Argentina 1 o 2 (art. 27.8)";
      const reason = `Argentina 3 pasa al club de Primera mejor ubicado en la Copa Argentina: ${why}. Empates de ronda por Tabla General (art. 27.8.1).`;
      // The best round with an eligible club; several of them are ordered by the Tabla General.
      const round = copa.rounds.map(r => r.filter(club => club !== copa.champion && eligible(club))).find(r => r.length);
      if (!round) a.set("libertadores", "Argentina 3", undefined, `${reason} Ningún club de Primera de la Copa Argentina puede ocuparla.`);
      else if (round.length === 1) assign("Argentina 3", round[0], reason, true);
      else if (!table) a.set("libertadores", "Argentina 3", undefined, `${reason} ${noTable}`);
      else assign("Argentina 3", [...round].sort((x, y) => table.indexOf(x) - table.indexOf(y))[0], reason, true);
    }
  }

  // Tabla General fills Argentina 4–6 and any vacated champion slot, in label order (arts. 27.4–27.7, 27.9.a, 28.2.1).
  const labels = [...vacant, "Argentina 4", "Argentina 5", "Argentina 6"];
  // Any unknown champion could be one of the best of the table: the table slots wait for all three.
  const copaSettled = a.result().some(x => x.slot.cup === "libertadores" && x.slot.label === "Argentina 3" && !!x.club);
  const championsOpen = !input.apertura || !input.clausura || !copaSettled;
  const blocked = [!table && noTable, !relegatedKnown && noRelegations,
    championsOpen && "Depende de los campeones del Apertura, el Clausura y la Copa Argentina (art. 27)."].filter(Boolean).join(" ") || undefined;
  if (blocked) {
    for (const label of labels) a.set("libertadores", label, undefined, [vacatedReasons.get(label), blocked].filter(Boolean).join(" "));
    for (let n = 1; n <= 6; n++) a.set("sudamericana", `Argentina ${n}`, undefined, blocked);
  } else {
    const excluded = new Set([...taken, ...relegated]);
    for (const label of labels) {
      const club = first(table!, excluded);
      if (club) excluded.add(club);
      const reason = vacatedReasons.get(label);
      a.set("libertadores", label, club, reason ? `${reason} Se reordenan las plazas según la Tabla General (art. 27.7).` : undefined, "verified", !!reason);
    }
    // Sudamericana: six best of the Tabla General without Libertadores clubs nor relegated clubs (arts. 28.1, 28.2).
    for (let n = 1; n <= 6; n++) {
      const club = first(table!, excluded);
      if (club) excluded.add(club);
      a.set("sudamericana", `Argentina ${n}`, club);
    }
  }
  if (defending.libertadores === undefined || defending.sudamericana === undefined)
    a.noteAll("Falta confirmar los campeones de la Libertadores y la Sudamericana 2026: si alguno es argentino, obtiene una plaza adicional y los cupos se corren (arts. 27.9 y 27.10).", "provisional");
  return a.result();
}

/** Brasil: REC Brasileirão Série A 2026, arts. 6.º y 7.º. */
export function allocateBrasil(regulation: CountrySlotRegulation, input: BrasilSlotInputs | undefined,
  defending: DefendingChampions = {}): SlotAssignment[] {
  const table = input?.table;
  if (!table || table.length < 12) return pendingAll(regulation, "Falta la tabla final de la Série A 2026.");
  const cup = input.copaDoBrasil;
  const a = new Assignments(regulation);
  const continental = new Set([defending.libertadores, defending.sudamericana].filter((c): c is string => !!c));
  const top4 = new Set(table.slice(0, 4)), fifth = table[4];
  type Seat = { label: string; club?: string; reason?: string; status?: SlotAssignmentStatus };
  const seats: Seat[] = [1, 2, 3, 4, 5].map(n => {
    const club = table[n - 1];
    return continental.has(club)
      ? { label: `Brasil ${n}`, reason: "El club ocupa la plaza de campeón continental 2026: su vaga se repasa al mejor ubicado de la Série A (art. 6.º § 2.º)." }
      : { label: `Brasil ${n}`, club };
  });
  if (!cup) {
    seats.push({ label: "Brasil 6", reason: "Falta la final de la Copa do Brasil 2026." }, { label: "Brasil 7", reason: "Falta la final de la Copa do Brasil 2026." });
  } else {
    const { champion: c, runnerUp: v } = cup;
    let direct: Seat, preliminary: Seat;
    if (continental.has(c) || top4.has(c)) {
      // §§ 2.º, 4.º and 5.º: the direct slot goes to the runner-up; its preliminary slot returns to the league.
      const why = continental.has(c) ? "ya clasificó como campeón continental (§ 2.º y § 5.º)" : "ya está en la fase de grupos por la Série A (§§ 4.º y 5.º)";
      if (continental.has(v) || top4.has(v)) {
        direct = { label: "Brasil 6", reason: `El campeón de la Copa do Brasil ${why} y el subcampeón también tiene plaza de fase de grupos: el REC no regula a quién pasa la vaga directa; se repasa a la Série A.`, status: "provisional" };
      } else {
        direct = { label: "Brasil 6", club: v, reason: `El campeón de la Copa do Brasil ${why}: la vaga directa pasa al subcampeón (art. 6.º § 5.º).` };
        if (v === fifth) {
          const five = seats[4];
          seats[4] = { label: five.label, reason: "El 5.º ocupa la vaga directa de la Copa do Brasil (más beneficiosa, art. 6.º § 3.º): su vaga se repasa." };
        }
      }
      preliminary = { label: "Brasil 7", reason: "La vaga preliminar del subcampeón vuelve a la Série A (art. 6.º § 5.º)." };
    } else {
      direct = { label: "Brasil 6", club: c };
      if (c === fifth) seats[4] = { label: "Brasil 5", reason: "El 5.º es campeón de la Copa do Brasil y ocupa su vaga de fase de grupos (art. 6.º § 3.º): la vaga preliminar se repasa." };
      if (continental.has(v)) preliminary = { label: "Brasil 7", reason: "El subcampeón ya clasificó como campeón continental: su vaga se repasa a la Série A (art. 6.º § 2.º)." };
      else if (top4.has(v)) preliminary = { label: "Brasil 7", reason: "El subcampeón ya está en la fase de grupos por la Série A (vaga más beneficiosa, art. 6.º § 3.º): la vaga preliminar se repasa." };
      else if (v === fifth) preliminary = { label: "Brasil 7", reason: "El subcampeón ya tiene la vaga preliminar de la Série A (vagas idénticas, art. 6.º § 4.º): la de la copa se repasa." };
      else preliminary = { label: "Brasil 7", club: v };
    }
    seats.push(direct, preliminary);
  }
  const qualified = new Set([...continental, ...seats.flatMap(s => s.club ? [s.club] : [])]);
  for (const seat of seats) {
    if (seat.club) { a.set("libertadores", seat.label, seat.club, seat.reason, seat.status ?? "verified"); continue; }
    if (!cup && (seat.label === "Brasil 6" || seat.label === "Brasil 7")) { a.set("libertadores", seat.label, undefined, seat.reason); continue; }
    const club = first(table, qualified);
    if (club) qualified.add(club);
    a.set("libertadores", seat.label, club,
      `${seat.reason ?? ""} Recibe la vaga el mejor ubicado de la Série A sin clasificar; el REC no dice si la fase se reordena, se conserva la de la vaga.`.trim(),
      "provisional", true);
  }
  // Art. 7.º: six best of the Série A not qualified for the Libertadores.
  const excluded = new Set(qualified);
  for (let n = 1; n <= 6; n++) {
    const club = cup ? first(table, excluded) : undefined;
    if (club) excluded.add(club);
    a.set("sudamericana", `Brasil ${n}`, club, cup ? undefined : "Depende de la Copa do Brasil 2026.");
  }
  if (defending.libertadores === undefined || defending.sudamericana === undefined)
    a.noteAll("Falta confirmar los campeones de la Libertadores y la Sudamericana 2026: si alguno es brasileño, ocupa la plaza de la CONMEBOL y su vaga nacional se repasa (art. 6.º § 2.º).", "provisional");
  return a.result();
}

const allocators = {
  "chile-anfp-2026": (r: CountrySlotRegulation, i: ContinentalSlotInputs) => allocateChile(r, i.chile, i.defending),
  "argentina-lpf-2026": (r: CountrySlotRegulation, i: ContinentalSlotInputs) => allocateArgentina(r, i.argentina, i.defending),
  "brasil-cbf-2026": (r: CountrySlotRegulation, i: ContinentalSlotInputs) => allocateBrasil(r, i.brasil, i.defending),
} as const;

/** All slots of an edition: simulated countries by their regulation, the rest «Por definir». */
export function allocateContinentalSlots(regulation: ContinentalSlotRegulation, inputs: ContinentalSlotInputs): ContinentalSlotAllocation {
  const national = regulation.countries.flatMap(country => country.allocation
    ? allocators[country.allocation](country, inputs)
    : pendingAll(country, "Por definir: país sin temporada simulada. Asigna el club a mano."));
  const champions = regulation.defendingChampionSlots.map((slot): SlotAssignment => {
    const club = slot.id.endsWith("campeon-libertadores") ? inputs.defending?.libertadores : inputs.defending?.sudamericana;
    return club
      ? { slot, club, status: ruleStatus(slot), reasons: [] }
      : { slot, status: "pending", reasons: [club === null ? "Por definir: copa sin simular." : "Falta el campeón de la edición 2026."] };
  });
  // A club can hold only one slot across both cups (ANFP art. 87; LPF art. 28.1; REC art. 7.º).
  const all = [...champions, ...national];
  const seen = new Map<string, number>();
  for (const x of all) if (x.club) seen.set(x.club, (seen.get(x.club) ?? 0) + 1);
  const checked = all.map(x => x.club && (seen.get(x.club) ?? 0) > 1
    ? { ...x, status: "pending" as const, reasons: [...x.reasons, "El mismo club aparece en más de un cupo; revisa los orígenes."] }
    : x);
  return {
    edition: regulation.edition,
    qualifyingSeason: regulation.qualifyingSeason,
    libertadores: checked.filter(x => x.slot.cup === "libertadores"),
    sudamericana: checked.filter(x => x.slot.cup === "sudamericana"),
  };
}
