import { DomainError } from "../domain-error.js";
import type { CompetitionRulesConfiguration, Fixture, Matchday, Tournament } from "../entities/tournament";
import type { Team } from "../entities/team";
import type { TieBreaker } from "../value-objects/tie-breaker";
import { generateRoundRobinSchedule } from "./round-robin-scheduler";
import { normalizeTeamName } from "./team-name";
import { LPF_RULES_URL } from "./second-division-rules";

/**
 * Liga Profesional (Argentina) as an annual league with Apertura and Clausura.
 * - 2026, Reglamento LPF 2026 (arts. 8, 14, 24): two zones of 15, 16 fechas per tournament, octavos 1.º A–8.º B…
 * - From 2027 (LPF, «Alternativa superadora anual», 29-10-2026): 30 clubs in one table, 30 fechas (Apertura 1–15,
 *   Clausura 16–30), each club meets the other 29 once and its «clásico» twice (the Clausura repeats it with the
 *   home team inverted); the 16 best of each tournament table play the playoffs (1.º–16.º, 2.º–15.º…).
 * No 2027 regulation has been published: what the note leaves open follows the 2026 regulation as a provisional base.
 */
export const LPF_IDENTITY = "arg-liga-profesional";
export const LPF_2027_FORMAT_URL = "https://www.ligaprofesional.ar/notas/institucional/2026/10/29/alternativa-superadora-anual/";
export const LPF_CLUBS = 30;
export const argentinaHalfNames = ["Apertura", "Clausura"] as const;
export type ArgentinaHalfName = typeof argentinaHalfNames[number];
export type ArgentinaLeagueFormat = "zones" | "single-table";
/** Fecha of each half that gathers the 15 «clásicos» (the note does not fix it; local, provisional). */
const CLASICO_FECHA_IN_HALF = 8;
const FECHAS_PER_HALF = 15;
/** Art. 10 Reglamento LPF 2026: goal difference, goals for, head-to-head (points, GD, GF); fair play and draw not computed. */
export const LPF_TOURNAMENT_TIE_BREAKERS: readonly TieBreaker[] = ["goalDifference", "goalsFor", "headToHead"];

export function regularPhaseName(half: ArgentinaHalfName): string {
  return `Torneo ${half} · Fase regular`;
}

export function isLigaProfesional(t: Pick<Tournament, "id" | "competitionId">): boolean {
  return (t.competitionId ?? t.id.replace(/-(?:19|20)\d{2}$/, "")) === LPF_IDENTITY;
}

/**
 * Zones (2026) when the clubs carry «Zona A»/«Zona B» or the Apertura has 16 fechas (art. 8.1); otherwise one table
 * (from 2027, 15 fechas per tournament). Recognised by the data, not by the year.
 */
export function argentinaLeagueFormat(t: Pick<Tournament, "teams" | "matchdays">): ArgentinaLeagueFormat {
  if (t.teams.some(team => team.groupName === "Zona A" || team.groupName === "Zona B")) return "zones";
  return t.matchdays.filter(day => day.phaseName === regularPhaseName("Apertura")).length === 16 ? "zones" : "single-table";
}

/** Single-table Liga Profesional whose rules are not verified yet: its tables and bracket are not official data. */
export function isProvisionalLigaProfesional(t: Tournament): boolean {
  return isLigaProfesional(t) && argentinaLeagueFormat(t) === "single-table"
    && t.matchdays.some(day => day.phaseName === regularPhaseName("Apertura"))
    && t.competitionRules?.verification.standings !== "verified";
}

/** Matches of each team in the regular phases of a whole season: 32 with zones (2026), 30 in one table. */
export function argentinaRegularMatchesPerTeam(t: Pick<Tournament, "teams" | "matchdays">): number {
  return argentinaLeagueFormat(t) === "zones" ? 32 : 30;
}

export function provisionalLigaProfesionalRules(season: number): CompetitionRulesConfiguration {
  return {
    season, points: { win: 3, draw: 1, loss: 0 }, tieBreakers: [...LPF_TOURNAMENT_TIE_BREAKERS],
    verification: { standings: "provisional", placements: "provisional" },
    sourceUrls: [LPF_2027_FORMAT_URL, LPF_RULES_URL],
    standingsNote: `Datos no oficiales: formato aprobado por la LPF el 29-10-2026 (30 clubes sin zonas, Apertura y Clausura de 15 fechas). Desempates del reglamento 2026 (art. 10: diferencia de goles, goles a favor y enfrentamiento directo; fair play y sorteo no se calculan) hasta que exista el reglamento ${season}.`,
    placementsNote: `Datos no oficiales: pasan a playoffs los 16 mejores de cada torneo (1.º–16.º, 2.º–15.º…); desde cuartos, cuadro fijo, partido único en cancha del mejor ubicado, prórroga y penales según el reglamento 2026. Campeón de Liga: primero de la tabla anual de 30 fechas. Dos descensos: uno por promedios y otro por la tabla anual (art. 26 del reglamento 2026).`,
  };
}

export type RivalryPair = readonly [string, string];

/** «Club A vs Club B», one pair per line. */
export function formatRivalries(pairs: readonly RivalryPair[]): string {
  return pairs.map(([home, away]) => `${home} vs ${away}`).join("\n");
}

export function parseRivalries(text: string): RivalryPair[] {
  return text.split("\n").map(line => line.trim()).filter(Boolean).map(line => {
    const parts = line.split(/\s+vs\.?\s+/i).map(part => part.trim());
    return [parts[0] ?? "", parts.length === 2 ? parts[1] : ""] as const;
  });
}

/** Problems of a set of «clásicos» for the given participants: every club exactly once, 15 pairs. */
export function validateRivalries(pairs: readonly RivalryPair[], participants: readonly string[]): string[] {
  const issues: string[] = [];
  const known = new Map(participants.map(name => [normalizeTeamName(name), name]));
  const seen = new Map<string, number>();
  pairs.forEach(([home, away], index) => {
    if (!home || !away) { issues.push(`Línea ${index + 1}: escribe dos clubes separados por «vs».`); return; }
    for (const name of [home, away]) {
      const key = normalizeTeamName(name);
      if (!known.has(key)) issues.push(`Línea ${index + 1}: ${name} no participa en la temporada nueva.`);
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    if (normalizeTeamName(home) === normalizeTeamName(away)) issues.push(`Línea ${index + 1}: un club no puede ser su propio clásico.`);
  });
  for (const [key, count] of seen) if (count > 1 && known.has(key)) issues.push(`${known.get(key)} aparece en ${count} clásicos; debe tener uno solo.`);
  const missing = participants.filter(name => !seen.has(normalizeTeamName(name)));
  if (missing.length) issues.push(`Sin clásico: ${missing.join(", ")}.`);
  if (pairs.length !== participants.length / 2) issues.push(`Se necesitan ${participants.length / 2} clásicos (hay ${pairs.length}).`);
  return [...new Set(issues)];
}

const pairKey = (a: string, b: string) => [normalizeTeamName(a), normalizeTeamName(b)].sort().join("|");

/**
 * «Clásicos» of a season, by team name:
 * - zones (2026, art. 8.1): the interzonal game of the two clubs left «libres» in a fecha of the Apertura (fechas with a
 *   single interzonal game; the fecha of interzonales is excluded);
 * - one table: the pair that meets twice (once per tournament).
 * Only complete sets are returned (each club once); otherwise the clubs found so far.
 */
export function seasonRivalries(t: Tournament): RivalryPair[] {
  const name = new Map(t.teams.map(team => [team.id, team.name]));
  const pairs: RivalryPair[] = [];
  if (argentinaLeagueFormat(t) === "zones") {
    const zone = new Map(t.teams.map(team => [team.id, team.groupName]));
    for (const day of t.matchdays.filter(item => item.phaseName === regularPhaseName("Apertura"))) {
      const interzonal = day.fixtures.filter(f => zone.get(f.homeTeamId) !== zone.get(f.awayTeamId));
      if (interzonal.length === 1) pairs.push([name.get(interzonal[0].homeTeamId)!, name.get(interzonal[0].awayTeamId)!]);
    }
  } else {
    const counts = new Map<string, { pair: RivalryPair; count: number }>();
    for (const day of t.matchdays.filter(item => item.phaseName?.endsWith("Fase regular"))) for (const f of day.fixtures) {
      const pair: RivalryPair = [name.get(f.homeTeamId)!, name.get(f.awayTeamId)!];
      const key = pairKey(...pair);
      counts.set(key, { pair: counts.get(key)?.pair ?? pair, count: (counts.get(key)?.count ?? 0) + 1 });
    }
    for (const { pair, count } of counts.values()) if (count === 2) pairs.push(pair);
  }
  const used = new Set<string>();
  return pairs.filter(([a, b]) => {
    const keys = [normalizeTeamName(a), normalizeTeamName(b)];
    if (keys.some(key => used.has(key))) return false;
    keys.forEach(key => used.add(key));
    return true;
  });
}

/**
 * Suggested «clásicos» for the next season: the source season's pairs, where each club that comes up takes the place
 * of the relegated club in the same position (`relegated[i]` → `promoted[i]`). Provisional until the LPF publishes the
 * fixture; the user can edit them.
 */
export function suggestNextRivalries(source: Tournament, relegatedNames: readonly string[],
  promotedNames: readonly string[]): RivalryPair[] {
  const replacement = new Map(relegatedNames.map((relegated, index) => [normalizeTeamName(relegated), promotedNames[index]]));
  return seasonRivalries(source).map(([a, b]) => [
    replacement.get(normalizeTeamName(a)) ?? a,
    replacement.get(normalizeTeamName(b)) ?? b,
  ] as const).filter((pair): pair is RivalryPair => pair.every(Boolean));
}

function byName(teams: readonly Team[], teamName: string): Team {
  const team = teams.find(item => normalizeTeamName(item.name) === normalizeTeamName(teamName));
  if (!team) throw new DomainError(`${teamName} no participa en la temporada nueva.`);
  return team;
}

function halfMatchdays(rounds: readonly Matchday[], clasicos: Matchday, half: ArgentinaHalfName, createId: () => string): Matchday[] {
  const days = [...rounds];
  days.splice(CLASICO_FECHA_IN_HALF - 1, 0, clasicos);
  const offset = half === "Apertura" ? 0 : FECHAS_PER_HALF;
  return days.map((day, index) => ({ number: offset + index + 1, leg: half === "Apertura" ? 1 : 2, phaseName: regularPhaseName(half),
    fixtures: day.fixtures.map(f => ({ id: createId(), homeTeamId: f.homeTeamId, awayTeamId: f.awayTeamId, calendarProvenance: "local-generated" as const })) }));
}

/**
 * Local 30-fecha calendar of the single table: a one-leg round robin whose first round is exactly the 15 «clásicos»
 * (teams ordered so that the circle method pairs each clásico in round 0). Apertura: 14 rounds plus the clásicos
 * (fecha 8); Clausura: the other 14 rounds plus the clásicos with the home team inverted (fecha 23).
 */
export function generateArgentinaAnnualCalendar(teams: readonly Team[], rivalries: readonly RivalryPair[],
  createId: () => string): Matchday[] {
  const issues = validateRivalries(rivalries, teams.map(team => team.name));
  if (issues.length) throw new DomainError(`Revisa los clásicos: ${issues.join(" ")}`);
  const pairs = rivalries.map(([a, b]) => [byName(teams, a), byName(teams, b)] as const);
  const ordered = [...pairs.map(([a]) => a), ...pairs.map(([, b]) => b).reverse()];
  const rounds = generateRoundRobinSchedule(ordered, 1);
  const clasicos: Matchday = { number: 0, leg: 1, fixtures: pairs.map(([a, b], index) =>
    ({ id: `clasico-${index}`, homeTeamId: a.id, awayTeamId: b.id })) };
  const revancha: Matchday = { ...clasicos, fixtures: clasicos.fixtures.map(f => ({ ...f, homeTeamId: f.awayTeamId, awayTeamId: f.homeTeamId })) };
  const rest = rounds.slice(1);
  return [...halfMatchdays(rest.slice(0, FECHAS_PER_HALF - 1), clasicos, "Apertura", createId),
    ...halfMatchdays(rest.slice(FECHAS_PER_HALF - 1), revancha, "Clausura", createId)];
}

/**
 * The next season repeats the source's single-table fixture with the home teams inverted (LPF: «el fixture 2027 tendrá
 * continuidad en 2028, alternando las localías»); each club that comes up takes the place of a relegated club.
 */
export function repeatArgentinaAnnualCalendar(source: Tournament, teams: readonly Team[],
  replacements: ReadonlyMap<string, string>, createId: () => string): Matchday[] {
  const nextId = new Map(source.teams.map(team => [team.id, byName(teams, replacements.get(normalizeTeamName(team.name)) ?? team.name).id]));
  return source.matchdays.filter(day => day.phaseName?.endsWith("Fase regular")).map(day => ({
    number: day.number, leg: day.leg, phaseName: day.phaseName,
    fixtures: day.fixtures.map((f): Fixture => ({ id: createId(), homeTeamId: nextId.get(f.awayTeamId)!, awayTeamId: nextId.get(f.homeTeamId)!,
      calendarProvenance: "local-generated" })),
  }));
}

export function sameRivalries(first: readonly RivalryPair[], second: readonly RivalryPair[]): boolean {
  const keys = (pairs: readonly RivalryPair[]) => pairs.map(pair => pairKey(...pair)).sort().join(";");
  return first.length === second.length && keys(first) === keys(second);
}
