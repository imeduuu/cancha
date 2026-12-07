import type { Tournament } from "../../domain/entities/tournament";
import type { ContinentalSlotRegulation } from "../../domain/entities/continental-slot-regulation";
import {
  allocateContinentalSlots,
  type ContinentalSlotAllocation,
  type ContinentalSlotInputs,
  type CupFinal,
  type SlotAssignment,
} from "../../domain/services/continental-slot-allocation";
import { continentalSlotRegulationFor } from "../../domain/services/continental-slot-regulations";
import { calculateStandings, getUnresolvedStandingsTieGroups, type TeamStanding } from "../../domain/services/standings";
import { isValidFixtureResult } from "../../domain/services/match-result-validation";
import { getKnockoutRounds } from "../../domain/services/knockout-rounds";
import { argentinaGeneralTableTournament, isArgentinaAnnualLeague } from "../../domain/services/argentina-league-champion";
import { getArgentinaHalfChampions } from "../../domain/services/argentina-half-champions";
import { getArgentinaRelegations } from "../../domain/services/argentina-division-transition";
import { normalizeTeamName } from "../../domain/services/team-name";
import { buildClubProfiles, clubOccurrenceKey } from "./club-history";
import { competitionIdentity } from "./competition-center";

/** Competitions read for each qualifying season (by competition identity, never by tournament id or year). */
export const continentalSourceCompetitions = {
  chile: { league: "anfp-liga-primera", copaDeLaLiga: "anfp-copa-de-la-liga", copaChile: "anfp-copa-chile" },
  argentina: { league: "arg-liga-profesional", copaArgentina: "afa-copa-argentina" },
  brasil: { league: "brasileirao-serie-a", copaDoBrasil: "cbf-copa-do-brasil" },
  defending: { libertadores: "conmebol-libertadores", sudamericana: "conmebol-sudamericana" },
} as const;

export type ContinentalSourceCountry = "chile" | "argentina" | "brasil";

export interface ContinentalClub {
  readonly key: string;
  readonly name: string;
  /** Appearances in the source tournaments: where the club came from. */
  readonly occurrences: readonly { readonly tournamentId: string; readonly teamId: string }[];
}

export interface ContinentalSlotProjection {
  readonly regulation: ContinentalSlotRegulation;
  readonly allocation: ContinentalSlotAllocation;
  readonly clubs: ReadonlyMap<string, ContinentalClub>;
  /** Source tournaments read, by country. */
  readonly sources: Readonly<Record<ContinentalSourceCountry | "defending", readonly string[]>>;
  /** Why an input could not be read, by country. */
  readonly reasons: Readonly<Record<ContinentalSourceCountry | "defending", readonly string[]>>;
}

function isComplete(t: Tournament): boolean {
  const fixtures = t.matchdays.flatMap(day => day.fixtures.map(fixture => ({ day, fixture })));
  return fixtures.length > 0 && fixtures.every(({ day, fixture }) => isValidFixtureResult(t, day, fixture));
}

/** A table is usable only when complete and without unresolved ties among the positions that grant slots. */
function finalTable(t: Tournament, table: readonly TeamStanding[], decisive: number, label: string, reasons: string[]): string[] | undefined {
  if (!isComplete(t)) { reasons.push(`${label}: hay partidos sin resultado.`); return undefined; }
  const tied = getUnresolvedStandingsTieGroups(t, table)
    .filter(group => group.some(row => table.indexOf(row) < decisive));
  if (tied.length) {
    reasons.push(`${label}: empate sin resolver entre ${tied.map(g => g.map(r => r.teamName).join(", ")).join("; ")}.`);
    return undefined;
  }
  return table.map(row => row.teamId);
}

/**
 * Reads the qualifying season of each country and the defending champions from the library, then
 * applies the registered slot sheet. Club identity across tournaments follows the club profiles
 * (stable ids and explicit identity tokens); clubs with the same name but no shared identity are flagged.
 */
export function projectContinentalSlots(edition: number, tournaments: readonly Tournament[]): ContinentalSlotProjection | undefined {
  const regulation = continentalSlotRegulationFor(edition);
  if (!regulation) return undefined;
  const season = regulation.qualifyingSeason;
  const profiles = buildClubProfiles(tournaments);
  const keyOf = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const profile of profiles) for (const o of profile.occurrences) {
    keyOf.set(o.key, profile.key);
    if (profile.warning) ambiguous.add(profile.key);
  }
  const clubs = new Map<string, ContinentalClub>();
  const sources: Record<ContinentalSourceCountry | "defending", string[]> = { chile: [], argentina: [], brasil: [], defending: [] };
  const reasons: Record<ContinentalSourceCountry | "defending", string[]> = { chile: [], argentina: [], brasil: [], defending: [] };

  const find = (scope: ContinentalSourceCountry | "defending", competitionId: string, label: string, required = true) => {
    const found = tournaments.filter(t => competitionIdentity(t) === competitionId && t.season === season);
    if (found.length > 1) { reasons[scope].push(`${label} ${season}: hay ${found.length} temporadas guardadas; abre la que corresponda.`); return undefined; }
    if (!found.length) { if (required) reasons[scope].push(`${label} ${season}: no está en la biblioteca.`); return undefined; }
    sources[scope].push(found[0].id);
    return found[0];
  };
  const club = (t: Tournament, teamId: string) => {
    const key = keyOf.get(clubOccurrenceKey(t.id, teamId)) ?? clubOccurrenceKey(t.id, teamId);
    const name = t.teams.find(team => team.id === teamId)?.name ?? teamId;
    const previous = clubs.get(key);
    const occurrence = { tournamentId: t.id, teamId };
    clubs.set(key, { key, name: previous?.name ?? name,
      occurrences: [...(previous?.occurrences ?? []).filter(o => o.tournamentId !== t.id), occurrence] });
    return key;
  };
  const cupFinal = (scope: ContinentalSourceCountry | "defending", t: Tournament | undefined, label: string): CupFinal | undefined => {
    if (!t) return undefined;
    const rounds = getKnockoutRounds(t);
    if (!rounds) { reasons[scope].push(`${label} ${season}: falta resolver la final.`); return undefined; }
    return { champion: club(t, rounds.champion), runnerUp: club(t, rounds.runnerUp) };
  };

  const inputs: { -readonly [K in keyof ContinentalSlotInputs]: ContinentalSlotInputs[K] } = {};

  // Chile: Liga de Primera, Copa de la Liga and Copa Chile 2026.
  const chile = continentalSourceCompetitions.chile;
  const primera = find("chile", chile.league, "Liga de Primera");
  const chileTable = primera && finalTable(primera, calculateStandings(primera), 10, `Liga de Primera ${season}`, reasons.chile);
  inputs.chile = {
    ...(chileTable ? { table: chileTable.map(id => club(primera!, id)) } : {}),
    ...withFinal("copaDeLaLiga", cupFinal("chile", find("chile", chile.copaDeLaLiga, "Copa de la Liga"), "Copa de la Liga")),
    ...withFinal("copaChile", cupFinal("chile", find("chile", chile.copaChile, "Copa Chile"), "Copa Chile")),
  };
  if (chileTable) reasons.chile.push("El partido único por Chile 4 no se registra en la biblioteca: asigna el resultado a mano en la edición.");

  // Argentina: Liga Profesional (Apertura, Clausura, Tabla General) and Copa Argentina 2026.
  const arg = continentalSourceCompetitions.argentina;
  const lpf = find("argentina", arg.league, "Liga Profesional");
  if (lpf && !isArgentinaAnnualLeague(lpf)) reasons.argentina.push(`Liga Profesional ${season}: no tiene Apertura y Clausura registrados.`);
  else if (lpf) {
    const general = argentinaGeneralTableTournament(lpf);
    const table = finalTable(general, calculateStandings(general), 16, `Tabla General ${season}`, reasons.argentina);
    const halves = getArgentinaHalfChampions(lpf);
    if (!halves.Apertura) reasons.argentina.push("Falta el campeón del Apertura.");
    if (!halves.Clausura) reasons.argentina.push("Falta el campeón del Clausura.");
    const relegations = getArgentinaRelegations(lpf, tournaments);
    if (relegations.pending.length) reasons.argentina.push(...relegations.pending.map(r => `Descensos: ${r}`));
    const copa = find("argentina", arg.copaArgentina, "Copa Argentina");
    const copaRounds = copa && getKnockoutRounds(copa);
    if (copa && !copaRounds) reasons.argentina.push(`Copa Argentina ${season}: falta resolver la final.`);
    inputs.argentina = {
      ...(table ? { generalTable: table.map(id => club(lpf, id)) } : {}),
      ...(halves.Apertura ? { apertura: club(lpf, halves.Apertura) } : {}),
      ...(halves.Clausura ? { clausura: club(lpf, halves.Clausura) } : {}),
      ...(relegations.pending.length ? {} : { relegated: relegations.relegated.map(id => club(lpf, id)) }),
      ...(copa && copaRounds ? { copaArgentina: { champion: club(copa, copaRounds.champion),
        rounds: copaRounds.rounds.map(round => round.map(id => club(copa, id))) } } : {}),
    };
  }

  // Brasil: Série A and Copa do Brasil 2026.
  const br = continentalSourceCompetitions.brasil;
  const serieA = find("brasil", br.league, "Série A");
  const brTable = serieA && finalTable(serieA, calculateStandings(serieA), 14, `Série A ${season}`, reasons.brasil);
  inputs.brasil = {
    ...(brTable ? { table: brTable.map(id => club(serieA!, id)) } : {}),
    ...withFinal("copaDoBrasil", cupFinal("brasil", find("brasil", br.copaDoBrasil, "Copa do Brasil"), "Copa do Brasil")),
  };

  // Defending champions: unknown (undefined) when the 2026 edition is not in the library.
  const def = continentalSourceCompetitions.defending;
  const libertadores = cupFinal("defending", find("defending", def.libertadores, "Copa Libertadores", false), "Copa Libertadores");
  const sudamericana = cupFinal("defending", find("defending", def.sudamericana, "Copa Sudamericana", false), "Copa Sudamericana");
  inputs.defending = {
    ...(libertadores ? { libertadores: libertadores.champion } : {}),
    ...(sudamericana ? { sudamericana: sudamericana.champion } : {}),
  };

  const allocation = allocateContinentalSlots(regulation, inputs);
  return { regulation, allocation: flagIdentity(allocation, clubs, ambiguous), clubs, sources, reasons };
}

function withFinal<K extends string>(key: K, final: CupFinal | undefined): Partial<Record<K, CupFinal>> {
  return final ? { [key]: final } as Record<K, CupFinal> : {};
}

/** Same normalized name under different identities, or an ambiguous profile: the club cannot be confirmed. */
function flagIdentity(allocation: ContinentalSlotAllocation, clubs: ReadonlyMap<string, ContinentalClub>,
  ambiguous: ReadonlySet<string>): ContinentalSlotAllocation {
  const assigned = [...allocation.libertadores, ...allocation.sudamericana].flatMap(a => a.club ? [a.club] : []);
  const byName = new Map<string, Set<string>>();
  for (const key of assigned) {
    const name = normalizeTeamName(clubs.get(key)?.name ?? key);
    byName.set(name, new Set([...(byName.get(name) ?? []), key]));
  }
  const flag = (a: SlotAssignment): SlotAssignment => {
    if (!a.club) return a;
    const name = normalizeTeamName(clubs.get(a.club)?.name ?? a.club);
    if (ambiguous.has(a.club)) return { ...a, status: "pending", reasons: [...a.reasons, "La identidad del club es ambigua entre temporadas: revisa sus registros."] };
    if ((byName.get(name)?.size ?? 0) > 1)
      return { ...a, status: "pending", reasons: [...a.reasons, "Hay clubes con el mismo nombre sin una identidad compartida: no se fusionan por nombre. Revisa la identidad del club."] };
    return a;
  };
  return { ...allocation, libertadores: allocation.libertadores.map(flag), sudamericana: allocation.sudamericana.map(flag) };
}
