import type { Tournament, TournamentPlacementRules } from "../entities/tournament";
import { getUnresolvedStandingsTieGroups, type TeamStanding } from "./standings";

/** Sporting decisions a final table settles. */
export type StandingsDecision = "title" | "libertadores" | "libertadores-qualifying" | "sudamericana" | "playoff" | "relegation-playoff" | "relegation";

export const standingsDecisionLabels: Readonly<Record<StandingsDecision, string>> = {
  title: "el título",
  libertadores: "los cupos a la Copa Libertadores",
  "libertadores-qualifying": "los cupos a la fase previa de la Libertadores",
  sudamericana: "los cupos a la Copa Sudamericana",
  playoff: "los cupos de playoffs",
  "relegation-playoff": "la promoción",
  relegation: "el descenso",
};

export interface ScopedStandingsTie {
  readonly teams: readonly TeamStanding[];
  /** 1-based positions the tied clubs occupy, ascending. */
  readonly positions: readonly number[];
  /** Decisions whose boundary the tie crosses; empty when only the order inside one zone is provisional. */
  readonly decisions: readonly StandingsDecision[];
}

const inRange = (position: number, range?: { readonly from: number; readonly to: number }) =>
  !!range && position >= range.from && position <= range.to;

/** Zones of a final table: position 1 always decides the title; the rest come from the placement rules. */
function zones(teamCount: number, rules?: TournamentPlacementRules): readonly [StandingsDecision, (position: number) => boolean][] {
  const relegation = rules?.relegationPlaces;
  return [
    ["title", position => position <= Math.max(1, rules?.championPlaces ?? 1)],
    ["libertadores", position => inRange(position, rules?.libertadoresPlaces)],
    ["libertadores-qualifying", position => inRange(position, rules?.libertadoresQualifyingPlaces)],
    ["sudamericana", position => inRange(position, rules?.sudamericanaPlaces)],
    ["playoff", position => inRange(position, rules?.playoffPlaces)],
    ["relegation-playoff", position => inRange(position, rules?.relegationPlayoffPlaces)],
    ["relegation", position => !!relegation && relegation > 0 && position > teamCount - relegation],
  ];
}

/**
 * Each unresolved tie of a table with the decisions it blocks: a decision is open only when the tied
 * clubs sit on both sides of its boundary (some inside the zone, some outside).
 */
export function scopeUnresolvedTies(
  tournament: Tournament,
  table: readonly TeamStanding[],
  rules: TournamentPlacementRules | undefined = tournament.placementRules,
): ScopedStandingsTie[] {
  const zoneList = zones(table.length, rules);
  return getUnresolvedStandingsTieGroups(tournament, table).map(group => {
    const positionOf = (row: TeamStanding) => table.findIndex(item => item.teamId === row.teamId) + 1;
    const positions = group.map(positionOf).filter(position => position > 0).sort((a, b) => a - b);
    const decisions = zoneList.filter(([, contains]) => {
      const inside = positions.filter(contains).length;
      return inside > 0 && inside < positions.length;
    }).map(([decision]) => decision);
    return { teams: [...group].sort((a, b) => positionOf(a) - positionOf(b)), positions, decisions };
  });
}

export function describeDecisions(decisions: readonly StandingsDecision[]): string {
  const labels = decisions.map(decision => standingsDecisionLabels[decision]);
  return labels.length < 2 ? labels.join("") : `${labels.slice(0, -1).join(", ")} y ${labels.at(-1)}`;
}

export function describePositions(positions: readonly number[]): string {
  return positions.map(position => `${position}.º`).join("–");
}
