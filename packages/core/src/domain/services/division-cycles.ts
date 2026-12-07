import type { CompetitionRulesConfiguration, Tournament, TournamentPlacementRules } from "../entities/tournament";
import type { TieBreaker } from "../value-objects/tie-breaker";
import { isChileanAscenso } from "./chilean-ascenso-playoff-progression";
import { getChileanDivisionTransition, isChileanPrimera } from "./chilean-division-transition";
import { getBrazilDivisionTransition, getBrazilUpperOnlyTransition } from "./brazil-division-transition";
import { getArgentinaDivisionTransition, getArgentinaUpperOnlyTransition } from "./argentina-division-transition";
import {
  argentinaLeagueFormat, generateArgentinaAnnualCalendar, isLigaProfesional, LPF_TOURNAMENT_TIE_BREAKERS,
  provisionalLigaProfesionalRules, repeatArgentinaAnnualCalendar, sameRivalries, suggestNextRivalries, type RivalryPair,
} from "./argentina-league-format";
import { normalizeTeamName } from "./team-name";
import type { DivisionTransition } from "./division-season-transition";
import {
  isBrazilianSerieA, secondDivisionKind, SERIE_A_CLUBS, SERIE_A_RELEGATION_PLACES, SERIE_A_ROUNDS, SERIE_A_RULES_URL,
  SERIE_A_TIE_BREAKERS,
} from "./second-division-rules";

export type DivisionCycleId = "chile" | "argentina" | "brasil";
export type DivisionRole = "upper" | "lower";

/** What the next season inherits from its source division. Absent fields keep the pending planning defaults. */
export interface DivisionSeasonBlueprint {
  /** Rounds of the local round-robin calendar generated with the season (`local-generated`, never official). */
  readonly rounds?: number;
  readonly tieBreakers?: readonly TieBreaker[];
  readonly placementRules?: TournamentPlacementRules;
  readonly competitionRules?: CompetitionRulesConfiguration;
  /** Calendar built by the country itself (Argentina), instead of a plain round robin. */
  readonly calendar?: (next: Tournament, createId: () => string) => Tournament;
  /** Sentence of the planning note that describes the calendar and the rules of the new season. */
  readonly note: string;
}

/** What the creation knows about the movements, by club name and in the transition's order. */
export interface DivisionSeasonContext {
  readonly relegated: readonly string[];
  readonly promoted: readonly string[];
  /** «Clásicos» chosen by the user (Argentina); absent, the suggestion is used. */
  readonly rivalries?: readonly RivalryPair[];
}

export interface DivisionCycleProfile {
  readonly id: DivisionCycleId;
  isUpper(tournament: Tournament): boolean;
  isLower(tournament: Tournament): boolean;
  /** Movements between both divisions of the same season. */
  transition(upper: Tournament, lower: Tournament, history: readonly Tournament[]): DivisionTransition;
  /**
   * Only where the regulations allow planning Primera without its second division (Brazil): the clubs that
   * come up are written by the user, exactly `promotedCount` of them.
   */
  readonly upperOnly?: {
    readonly promotedCount: number;
    /** How people call both divisions, for the planning messages. */
    readonly upperName: string;
    readonly lowerName: string;
    transition(upper: Tournament, history: readonly Tournament[]): DivisionTransition;
  };
  /** Chile asks for confirmed closures of both divisions before planning the next season. */
  readonly requiresConfirmedClosure: boolean;
  nextSeason(source: Tournament, role: DivisionRole, season: number, rounds: number,
    context: DivisionSeasonContext): DivisionSeasonBlueprint;
}

const pendingCalendar = (season: number) => `Calendario, zonas y reglamento ${season} pendientes; no es un fixture oficial.`;

const chile: DivisionCycleProfile = {
  id: "chile",
  isUpper: isChileanPrimera,
  isLower: isChileanAscenso,
  transition: (upper, lower) => getChileanDivisionTransition(upper, lower),
  requiresConfirmedClosure: true,
  // Chile keeps its tie-breakers (without criteria every points tie would block the next closure) and its
  // single-table placement zones; the calendar repeats the rounds of the source's regular phase.
  nextSeason: (source, _role, season, rounds) => ({
    rounds, tieBreakers: source.tieBreakers,
    ...(source.placementRules ? { placementRules: source.placementRules } : {}),
    note: `Calendario local generado (todos contra todos, ${rounds} ruedas, sin fechas); reglamento ${season} pendiente; no es un fixture oficial.`,
  }),
};

const argentina: DivisionCycleProfile = {
  id: "argentina",
  isUpper: isLigaProfesional,
  isLower: t => secondDivisionKind(t) === "argentina",
  transition: getArgentinaDivisionTransition,
  upperOnly: { promotedCount: 2, upperName: "Liga Profesional", lowerName: "Primera Nacional", transition: getArgentinaUpperOnlyTransition },
  requiresConfirmedClosure: false,
  nextSeason: (source, role, season, _rounds, context) => role === "lower" ? { note: pendingCalendar(season) } : {
    tieBreakers: LPF_TOURNAMENT_TIE_BREAKERS,
    competitionRules: provisionalLigaProfesionalRules(season),
    calendar: (next, createId) => ({ ...next, format: "staged", legs: 2,
      matchdays: argentinaNextCalendar(source, next, context, createId),
      calendarProvenance: "local-generated", sourceName: "Calendario local generado por usuario" }),
    note: `Datos no oficiales: calendario local de 30 fechas sin zonas (Apertura 1–15 y Clausura 16–30, con el clásico repetido y la localía invertida) según el formato aprobado por la LPF el 29-10-2026; clásicos provisionales hasta que la LPF publique el fixture ${season}; desempates, playoffs y descensos con el reglamento 2026 como base provisional; no es un fixture oficial.`,
  },
};

/** Clásicos of the next Liga Profesional: the user's, or the source's with each club that comes up in a relegated club's place. */
export function nextArgentinaRivalries(source: Tournament, context: DivisionSeasonContext): readonly RivalryPair[] {
  return context.rivalries ?? suggestNextRivalries(source, context.relegated, context.promoted);
}

function argentinaNextCalendar(source: Tournament, next: Tournament, context: DivisionSeasonContext, createId: () => string) {
  const suggested = suggestNextRivalries(source, context.relegated, context.promoted);
  const rivalries = nextArgentinaRivalries(source, context);
  // One table already (2027 → 2028): the fixture repeats with the home teams inverted, unless the user changed the clásicos.
  if (argentinaLeagueFormat(source) === "single-table" && suggested.length === next.teams.length / 2 && sameRivalries(rivalries, suggested)) {
    const replacements = new Map(context.relegated.map((name, index) => [normalizeTeamName(name), context.promoted[index]]));
    return repeatArgentinaAnnualCalendar(source, next.teams, replacements, createId);
  }
  return generateArgentinaAnnualCalendar(next.teams, rivalries, createId);
}

/** Série A from 2027: the 2026 REC is the provisional base until the CBF publishes the new regulations. */
function provisionalSerieARules(season: number): CompetitionRulesConfiguration {
  return {
    season, points: { win: 3, draw: 1, loss: 0 }, tieBreakers: [...SERIE_A_TIE_BREAKERS],
    verification: { standings: "provisional", placements: "provisional" },
    sourceUrls: [SERIE_A_RULES_URL],
    standingsNote: `Provisional: criterios del REC Série A 2026 (art. 15) hasta que la CBF publique el reglamento ${season}.`,
    placementsNote: `Provisional según el REC Série A 2026: ${SERIE_A_CLUBS} clubes, ${SERIE_A_ROUNDS} fechas y ${SERIE_A_RELEGATION_PLACES} descensos (arts. 3, 8 y 14). Los cupos internacionales no se calculan.`,
  };
}

const brasil: DivisionCycleProfile = {
  id: "brasil",
  isUpper: isBrazilianSerieA,
  isLower: t => secondDivisionKind(t) === "brasil",
  transition: (upper, lower) => getBrazilDivisionTransition(upper, lower),
  upperOnly: { promotedCount: SERIE_A_RELEGATION_PLACES, upperName: "Série A", lowerName: "Série B", transition: upper => getBrazilUpperOnlyTransition(upper) },
  requiresConfirmedClosure: false,
  nextSeason: (source, role, season) => role === "lower" ? { note: pendingCalendar(season) } : {
    rounds: 2, tieBreakers: SERIE_A_TIE_BREAKERS,
    ...(source.placementRules ? { placementRules: source.placementRules } : {}),
    competitionRules: provisionalSerieARules(season),
    note: `Calendario local generado (todos contra todos, 2 ruedas, ${SERIE_A_ROUNDS} fechas, sin fechas de juego); formato ${season} provisional según el REC Série A 2026; no es un fixture oficial.`,
  },
};

export const divisionCycles: readonly DivisionCycleProfile[] = [chile, argentina, brasil];

export function divisionCycleOfLower(lower: Tournament): DivisionCycleProfile | undefined {
  return divisionCycles.find(profile => profile.isLower(lower));
}

export function divisionCycleOfUpper(upper: Tournament): DivisionCycleProfile | undefined {
  return divisionCycles.find(profile => profile.isUpper(upper));
}
