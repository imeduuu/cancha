import type { ActivityEvent } from "../../domain/entities/activity-event";
import type { RulesVerificationStatus, Tournament, TournamentPlacementRules } from "../../domain/entities/tournament";
import { isSeasonClosureRecord } from "../../domain/entities/season-closure";
import { canonical } from "../../domain/services/continental-plan";
import { classifyPosition } from "../../domain/services/placement-classification";
import { calculateStandings } from "../../domain/services/standings";
import type { TieBreaker } from "../../domain/value-objects/tie-breaker";
import { continentalPlanState } from "./continental-projection";
import { nationalCupReviewState } from "./national-cup-planning";
import { evaluateSeasonClosure } from "./season-closure";

/**
 * Rules a saved official tournament keeps from an earlier sheet (tie-breakers, points, zones,
 * verification), compared with the current one, and the pieces built on its table that would
 * have to be reviewed again if they are updated. Nothing here writes.
 */

export type RulesDriftKind = "tie-breakers" | "points" | "zones" | "verification" | "notes";

export interface RulesSnapshot {
  readonly tieBreakers: readonly TieBreaker[];
  readonly pointsSystem?: Tournament["pointsSystem"];
  readonly placementRules?: TournamentPlacementRules;
  readonly verification?: { readonly season: number; readonly standings: RulesVerificationStatus; readonly placements: RulesVerificationStatus };
}

export interface RulesDrift {
  /** What differs, in a fixed order. */
  readonly kinds: readonly RulesDriftKind[];
  readonly before: RulesSnapshot;
  readonly after: RulesSnapshot;
}

export type RulesDependentKind = "closure" | "continental" | "national-cup" | "next-season";

export interface RulesDependent {
  readonly kind: RulesDependentKind;
  readonly tournamentId: string;
  readonly tournamentName: string;
}

export interface RulesUpdateImpact {
  /** The order of the table, or the zone of a position, changes. */
  readonly standingsChange: boolean;
  /** Pieces that will be marked for review; none is modified. */
  readonly dependents: readonly RulesDependent[];
}

export function rulesSnapshot(tournament: Tournament): RulesSnapshot {
  const rules = tournament.competitionRules;
  return {
    tieBreakers: tournament.tieBreakers,
    ...(tournament.pointsSystem ?? rules?.points ? { pointsSystem: tournament.pointsSystem ?? rules?.points } : {}),
    ...(tournament.placementRules ? { placementRules: tournament.placementRules } : {}),
    ...(rules ? { verification: { season: rules.season, ...rules.verification } } : {}),
  };
}

function zones(rules: TournamentPlacementRules | undefined): string {
  if (!rules) return canonical(null);
  const { note: _note, ...rest } = rules;
  return canonical(rest);
}

function notes(tournament: Tournament): string {
  const rules = tournament.competitionRules;
  return canonical([tournament.placementRules?.note ?? null, tournament.rulesNote ?? null, rules?.standingsNote ?? null,
    rules?.placementsNote ?? null, rules?.sourceUrls ?? null, rules?.conditionalPlacements ?? null,
    rules?.internationalQualification ?? null, rules?.relegationAverage ?? null]);
}

/** Differences between the saved rules and the current sheet; undefined if they match. */
export function describeRulesDrift(saved: Tournament, current: Tournament): RulesDrift | undefined {
  const before = rulesSnapshot(saved);
  const after = rulesSnapshot(current);
  const kinds: RulesDriftKind[] = [];
  if (canonical(before.tieBreakers) !== canonical(after.tieBreakers)) kinds.push("tie-breakers");
  if (canonical(before.pointsSystem ?? null) !== canonical(after.pointsSystem ?? null)) kinds.push("points");
  if (zones(before.placementRules) !== zones(after.placementRules)) kinds.push("zones");
  if (canonical(before.verification ?? null) !== canonical(after.verification ?? null)) kinds.push("verification");
  if (notes(saved) !== notes(current)) kinds.push("notes");
  return kinds.length ? { kinds, before, after } : undefined;
}

function tableShape(tournament: Tournament): string {
  const standings = calculateStandings(tournament);
  return canonical(standings.map((row, index) => [row.teamId,
    tournament.placementRules ? classifyPosition(index + 1, standings.length, tournament.placementRules) ?? null : null]));
}

function confirmedClosureUniverse(tournament: Tournament, activity: readonly ActivityEvent[]): string | null | undefined {
  const latest = activity.filter(event => event.action === "season-closure-confirmed" && event.tournamentId === tournament.id).at(-1);
  return latest && isSeasonClosureRecord(latest.after) ? latest.after.universeId : undefined;
}

/**
 * What updating the rules of `saved` to `updated` would leave to review: its confirmed closure,
 * the continental editions and national cups prepared from it (the dependency snapshots of
 * continentalPlanState and nationalCupReviewState) and, when the table changes, the next seasons
 * prepared from it (`seasonPreparation`).
 */
export function rulesUpdateImpact(
  saved: Tournament, updated: Tournament, tournaments: readonly Tournament[], activity: readonly ActivityEvent[],
): RulesUpdateImpact {
  const after = tournaments.map(item => item.id === saved.id ? updated : item);
  const standingsChange = tableShape(saved) !== tableShape(updated);
  const dependents: RulesDependent[] = [];
  const universeId = confirmedClosureUniverse(saved, activity);
  if (universeId !== undefined) {
    const before = evaluateSeasonClosure(saved, tournaments, activity, universeId).confirmed;
    if (before && !evaluateSeasonClosure(updated, after, activity, universeId).confirmed)
      dependents.push({ kind: "closure", tournamentId: saved.id, tournamentName: saved.name });
  }
  for (const target of tournaments) {
    if (target.id === saved.id) continue;
    const plan = target.continentalPlans?.at(-1);
    if (plan?.dependencies.some(d => d.tournamentId === saved.id)
      && !continentalPlanState(plan, tournaments, activity).startsWith("Desactualizada")
      && continentalPlanState(plan, after, activity).startsWith("Desactualizada")) {
      dependents.push({ kind: "continental", tournamentId: target.id, tournamentName: target.name });
    }
    const review = target.nationalCupPlanning?.reviews.at(-1);
    if (review?.dependencies.some(d => d.tournamentId === saved.id)
      && nationalCupReviewState(review, tournaments, activity) !== "Dependencia desactualizada"
      && nationalCupReviewState(review, after, activity) === "Dependencia desactualizada") {
      dependents.push({ kind: "national-cup", tournamentId: target.id, tournamentName: target.name });
    }
    if (standingsChange && target.seasonPreparation?.sourceTournamentIds.includes(saved.id)
      && !dependents.some(d => d.tournamentId === target.id)) {
      dependents.push({ kind: "next-season", tournamentId: target.id, tournamentName: target.name });
    }
  }
  const order: readonly RulesDependentKind[] = ["closure", "continental", "national-cup", "next-season"];
  return { standingsChange, dependents: dependents.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)) };
}

/** Recorded by «Actualizar con resultados oficiales» in `after.rulesUpdated`. */
export interface RulesUpdateRecord extends RulesDrift, RulesUpdateImpact {}

function isRulesUpdateRecord(value: unknown): value is RulesUpdateRecord {
  return typeof value === "object" && value !== null && Array.isArray((value as RulesUpdateRecord).dependents);
}

/**
 * Sources of a prepared season whose rules were updated afterwards in a way that changed
 * their table: its participants have to be reviewed. Derived from the activity history,
 * so nothing in the prepared season is rewritten.
 */
export function seasonPreparationRulesReviews(target: Tournament, tournaments: readonly Tournament[], activity: readonly ActivityEvent[]) {
  return activity.flatMap(event => {
    const after = event.after as { mode?: unknown; rulesUpdated?: unknown } | undefined;
    if (event.action !== "tournament-imported" || after?.mode !== "official-refresh" || !isRulesUpdateRecord(after.rulesUpdated)) return [];
    if (!after.rulesUpdated.dependents.some(d => d.kind === "next-season" && d.tournamentId === target.id)) return [];
    const source = tournaments.find(item => item.id === event.tournamentId);
    return [{ sourceTournamentId: event.tournamentId, sourceName: source?.name ?? event.tournamentId, at: event.occurredAt }];
  });
}
