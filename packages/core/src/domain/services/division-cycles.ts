import type { CompetitionRulesConfiguration, Tournament, TournamentPlacementRules } from "../entities/tournament";
import type { TieBreaker } from "../value-objects/tie-breaker";
import { getTournamentCompetitionId } from "./tournament-history";
import { isChileanAscenso } from "./chilean-ascenso-playoff-progression";
import { getChileanDivisionTransition, isChileanPrimera } from "./chilean-division-transition";
import { getBrazilDivisionTransition, getBrazilUpperOnlyTransition } from "./brazil-division-transition";
import { getArgentinaDivisionTransition } from "./argentina-division-transition";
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
  /** Sentence of the planning note that describes the calendar and the rules of the new season. */
  readonly note: string;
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
    transition(upper: Tournament, history: readonly Tournament[]): DivisionTransition;
  };
  /** Chile asks for confirmed closures of both divisions before planning the next season. */
  readonly requiresConfirmedClosure: boolean;
  nextSeason(source: Tournament, role: DivisionRole, season: number, rounds: number): DivisionSeasonBlueprint;
}

const identity = (t: Tournament) => t.competitionId ?? getTournamentCompetitionId(t.id) ?? t.id;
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
  isUpper: t => identity(t) === "arg-liga-profesional",
  isLower: t => secondDivisionKind(t) === "argentina",
  transition: getArgentinaDivisionTransition,
  requiresConfirmedClosure: false,
  nextSeason: (_source, _role, season) => ({ note: pendingCalendar(season) }),
};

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
  upperOnly: { promotedCount: SERIE_A_RELEGATION_PLACES, transition: upper => getBrazilUpperOnlyTransition(upper) },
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
