import type { KnockoutResolution, Tournament, TournamentPlacementRules } from "../entities/tournament";

export const NACIONAL_ID = "arg-primera-nacional-2026";
export const SERIE_B_ID = "brasileirao-serie-b-2026";
export const REGULAR_PHASE = "Fase regular";
/** Promotion phases of the 2026 regulations, as named by the progression and by importers. */
export const FIRST_PROMOTION_FINAL_PHASE = "Final por el primer ascenso";
export const REDUCIDO_FIRST_ROUND_PHASE = "Reducido · Primera fase";
export const REDUCIDO_QUARTERFINALS_PHASE = "Reducido · Cuartos de final";
export const REDUCIDO_SEMIFINALS_PHASE = "Reducido · Semifinales";
export const REDUCIDO_FINAL_PHASE = "Reducido · Final";
export const SERIE_B_PROMOTION_PLAYOFF_PHASE = "Playoffs de ascenso";
export const FIRST_LEG_SUFFIX = "Ida";
export const SECOND_LEG_SUFFIX = "Vuelta";

export const RELEGATION_PLAYOFF_PHASE_PREFIX = "Desempate descenso";

/**
 * How the 2026 regulations decide a tie in the deciding match of a promotion phase: the first
 * promotion final and the relegation playoffs (art. 111) with extra time and penalties, the Reducido
 * final on aggregate and then penalties. Every other phase goes to the better placed club.
 */
export function secondDivisionKnockoutResolution(phaseName: string | undefined): KnockoutResolution | undefined {
  if (phaseName === FIRST_PROMOTION_FINAL_PHASE || phaseName?.startsWith(`${RELEGATION_PLAYOFF_PHASE_PREFIX} · `)) {
    return "extra-time-then-penalties";
  }
  return phaseName === twoLegPhaseName(REDUCIDO_FINAL_PHASE, 2) ? "aggregate-then-penalties" : undefined;
}

/** Name of one leg of a two-legged phase, e.g. "Reducido · Final · Vuelta". */
export function twoLegPhaseName(phaseName: string, leg: 1 | 2): string {
  return `${phaseName} · ${leg === 1 ? FIRST_LEG_SUFFIX : SECOND_LEG_SUFFIX}`;
}
export const NACIONAL_RULES_URL = "https://assets1.afa.com.ar/2025/LEA-2026/ENERO/Boletin-Especial-6823---Reglamento-del-Campeonato-de-Primera-Nacional-2026.pdf";
export const SERIE_B_RULES_URL = "https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_Serie_B_2026_85d55b9f72.pdf";
/** CBF, «REC - Brasileiro Série A 2026», versión final del 15-12-2025 (arts. 3, 8, 14 y 15). */
export const SERIE_A_RULES_URL = "https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_SA_rie_A_2026_v15_12_2025_final_02692c1077.pdf";
export const LPF_RULES_URL = "https://www.ligaprofesional.ar/wp-content/uploads/2026/01/Reglamento-Torneos-LPF-Primera-2026-1.pdf";

export function secondDivisionKind(tournament: Pick<Tournament, "id" | "competitionId" | "season">): "argentina" | "brasil" | undefined {
  if (tournament.season !== 2026) return undefined;
  const identity = tournament.competitionId ?? tournament.id.replace(/-2026$/, "");
  if (identity === NACIONAL_ID.replace(/-2026$/, "")) return "argentina";
  if (identity === SERIE_B_ID.replace(/-2026$/, "")) return "brasil";
  return undefined;
}

export const SERIE_A_IDENTITY = "brasileirao-serie-a";
/** Single phase under which ESPN publishes the 38 Série A rounds. */
export const SERIE_A_REGULAR_PHASE = "Brasileirão Série A";
/** REC Série A 2026 art. 3, 14 and 8: 20 clubs, home and away (38 rounds), the last 4 go down to Série B. */
export const SERIE_A_CLUBS = 20;
export const SERIE_A_ROUNDS = 38;
export const SERIE_A_RELEGATION_PLACES = 4;
/**
 * Base places of the Série A 2026 table (REC art. 6.º a–e, art. 7.º and art. 8.º): 1.º–4.º Libertadores,
 * 5.º its preliminary phase, 6.º–11.º Sudamericana and the last four relegated. Shifts for cup champions
 * are computed when the continental edition is prepared, not in the table.
 */
export const serieA2026PlacementRules: TournamentPlacementRules = {
  championPlaces: 1,
  libertadoresPlaces: { from: 1, to: 4 },
  libertadoresQualifyingPlaces: { from: 5, to: 5 },
  sudamericanaPlaces: { from: 6, to: 11 },
  relegationPlaces: 4,
};
/**
 * REC Série A 2026 art. 15: wins, goal difference, goals for, head-to-head (§1: points of both legs,
 * then their goal difference; §2: skipped when more than two clubs are tied), fewer red cards, fewer
 * yellow cards and a draw (not computed: the order stays pending).
 */
export const SERIE_A_TIE_BREAKERS = ["wins", "goalDifference", "goalsFor", "headToHeadPoints",
  "headToHeadGoalDifference", "redCards", "yellowCards"] as const;

/** Série A from 2026 on: the 2026 REC applies, and from 2027 it is the provisional base until the CBF publishes a new one. */
export function isBrazilianSerieA(tournament: Pick<Tournament, "id" | "competitionId" | "season">): boolean {
  return (tournament.competitionId ?? tournament.id.replace(/-\d{4}$/, "")) === SERIE_A_IDENTITY
    && Number.isSafeInteger(tournament.season) && tournament.season! >= 2026;
}

export function isSecondDivisionRegularPhase(phaseName?: string): boolean {
  return phaseName === REGULAR_PHASE;
}
