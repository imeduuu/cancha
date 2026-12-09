import { DomainError } from "../../domain/domain-error.js";
import type { ActivityEvent } from "../../domain/entities/activity-event";
import type { Fixture, MatchResult, MatchSchedule, Tournament } from "../../domain/entities/tournament";
import type { OfficialLeagueSeason } from "../ports/official-league-source";
import type { TournamentRepository } from "../ports/tournament-repository";
import { createActivityEvent, saveWithActivity } from "../services/activity-log";
import { officialRefreshTarget } from "../services/official-refresh-target";
import { describeRulesDrift, rulesUpdateImpact, type RulesDrift, type RulesUpdateImpact } from "../services/official-rules-drift";
import { recordSourceRejection } from "../services/source-incidents";
import {
  buildOfficialSeasonImport, correctedIncidentRevisions, type OfficialSeasonBuildOptions, type OfficialSeasonImportBuild,
} from "./import-official-tournament";

/**
 * «Actualizar con resultados oficiales»: compares a saved official tournament with a new
 * reading of its source. It reuses the «update preserving results» import, so documented
 * corrections, supplements and official-import fixtures behave exactly as on import; what it
 * adds is a preview and an explicit choice for local results the source now contradicts.
 */

export interface OfficialRefreshFixture {
  readonly fixtureId: string;
  /** "Fecha 3" or "Apertura, fecha 3". */
  readonly round: string;
  readonly homeTeamName: string;
  readonly awayTeamName: string;
}

export interface OfficialRefreshResult extends OfficialRefreshFixture {
  readonly official: MatchResult;
}

export type LocalResultOrigin = "simulated" | "edited" | "earlier-import" | "unknown";

export interface OfficialRefreshConflict extends OfficialRefreshResult {
  readonly stored: MatchResult;
  readonly origin: LocalResultOrigin;
  /** Local scorers or events that replacing the result would delete. */
  readonly hasLocalDetails: boolean;
}

export interface OfficialRefreshReschedule extends OfficialRefreshFixture {
  readonly before?: MatchSchedule;
  readonly after?: MatchSchedule;
  /** Official postponement, suspension or cancellation newly published. */
  readonly status?: "postponed" | "suspended" | "cancelled";
}

export interface OfficialRefreshPreview {
  readonly tournamentId: string;
  readonly tournamentName: string;
  readonly sourceName?: string;
  readonly sourceUrl: string;
  /** Fingerprint of the reviewed tournament: applying fails if it changed since. */
  readonly basis: string;
  readonly newFixtures: readonly OfficialRefreshFixture[];
  readonly newResults: readonly OfficialRefreshResult[];
  readonly rescheduled: readonly OfficialRefreshReschedule[];
  readonly conflicts: readonly OfficialRefreshConflict[];
  /** Fixtures without local data the source no longer publishes. */
  readonly removed: readonly OfficialRefreshFixture[];
  /** Local results for matches the source has not played yet; they are kept. */
  readonly keptLocalResults: number;
  readonly hasChanges: boolean;
  /**
   * Why the conflicting local results cannot be kept (e.g. the published promotion rounds
   * only fit the official table); then applying requires replacing them.
   */
  readonly conflictsMustBeReplaced?: string;
  /**
   * The saved rules differ from the current sheet. They are only updated if the person
   * chooses so; results never change because of it.
   */
  readonly rulesUpdate?: OfficialRulesUpdate;
}

export interface OfficialRulesUpdate extends RulesDrift, RulesUpdateImpact {}

export interface ApplyOfficialRefreshOptions {
  readonly expectedBasis: string;
  /** Replace the conflicting local results with the official ones. */
  readonly replaceConflicts: boolean;
  /** Update the rules to the current sheet (only if the preview offers it). */
  readonly updateRules?: boolean;
}

export interface OfficialRefreshOutcome {
  readonly tournament: Tournament;
  readonly applied: boolean;
  readonly preview: OfficialRefreshPreview;
}

const disruptedStatuses = new Set(["postponed", "suspended", "cancelled"] as const);

/** Deterministic fingerprint (two 32-bit FNV-1a passes) of a tournament as stored. */
export function tournamentFingerprint(tournament: Tournament): string {
  const text = JSON.stringify(tournament);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ text.length;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

function findTournament(repository: TournamentRepository, tournamentId: string): Tournament {
  const tournament = repository.findAll().find(({ id }) => id === tournamentId);
  if (!tournament) throw new DomainError("No se encontró el torneo que quieres actualizar.");
  return tournament;
}

function assertRefreshable(tournament: Tournament, season: OfficialLeagueSeason) {
  const target = officialRefreshTarget(tournament);
  if (!target) throw new DomainError("Este torneo no se importó desde una fuente oficial que se pueda volver a consultar.");
  if (!season || typeof season !== "object" || season.id !== tournament.id) {
    const published = season && typeof season === "object" && typeof season.name === "string"
      ? `${season.name} ${season.season}` : "otra competición";
    throw new DomainError(`La fuente publica ${published}, que no corresponde a ${tournament.name}. No se cambió nada.`);
  }
  return target;
}

/** Lets the import run as a dry run: reads go through, nothing is written. */
function readOnly(repository: TournamentRepository): TournamentRepository {
  return {
    findAll: () => repository.findAll(),
    findActivity: () => repository.findActivity?.() ?? [],
    save: () => { throw new DomainError("La vista previa no puede guardar cambios."); },
    saveWithActivity: () => { throw new DomainError("La vista previa no puede guardar cambios."); },
    recordActivity: () => undefined,
  };
}

function sameResult(left: MatchResult, right: MatchResult): boolean {
  const score = (value?: { homeGoals: number; awayGoals: number }) => value ? `${value.homeGoals}-${value.awayGoals}` : "";
  return score(left) === score(right) && score(left.extraTime) === score(right.extraTime)
    && score(left.penalties) === score(right.penalties);
}

function sameSchedule(before: MatchSchedule | undefined, after: MatchSchedule): boolean {
  return before?.date === after.date && before?.time === after.time && before?.venue === after.venue;
}

function indexFixtures(tournament: Tournament): Map<string, { fixture: Fixture; round: string }> {
  return new Map(tournament.matchdays.flatMap(day => day.fixtures.map(fixture => [fixture.id, {
    fixture, round: day.phaseName ? `${day.phaseName}, fecha ${day.number}` : `Fecha ${day.number}`,
  }] as const)));
}

function resultOrigin(tournament: Tournament, fixtureId: string, activity: readonly ActivityEvent[]): LocalResultOrigin {
  // The latest event that set this result; on equal times the one recorded later wins.
  let latest: ActivityEvent | undefined;
  for (const event of activity) {
    const relevant = event.tournamentId === tournament.id && (
      event.action === "tournament-imported"
      || event.action === "match-result-updated" && event.entityId === fixtureId
      || event.action === "matches-simulated" && !!event.after && typeof event.after === "object"
        && Object.prototype.hasOwnProperty.call(event.after, fixtureId));
    if (relevant && (!latest || Date.parse(event.occurredAt) >= Date.parse(latest.occurredAt))) latest = event;
  }
  if (!latest) return "unknown";
  return latest.action === "matches-simulated" ? "simulated" : latest.action === "match-result-updated" ? "edited" : "earlier-import";
}

function describe(
  build: OfficialSeasonImportBuild, officialFixtures: readonly Fixture[], existing: Tournament,
  activity: readonly ActivityEvent[], conflictsMustBeReplaced?: string,
): OfficialRefreshPreview {
  const before = indexFixtures(existing);
  const after = indexFixtures(build.tournament);
  const names = new Map(build.tournament.teams.map(team => [team.id, team.name]));
  for (const team of existing.teams) if (!names.has(team.id)) names.set(team.id, team.name);
  const reference = (fixture: Fixture, round: string): OfficialRefreshFixture => ({
    fixtureId: fixture.id, round,
    homeTeamName: names.get(fixture.homeTeamId) ?? fixture.homeTeamId,
    awayTeamName: names.get(fixture.awayTeamId) ?? fixture.awayTeamId,
  });
  const newFixtures: OfficialRefreshFixture[] = [];
  const newResults: OfficialRefreshResult[] = [];
  const rescheduled: OfficialRefreshReschedule[] = [];
  const conflicts: OfficialRefreshConflict[] = [];
  let keptLocalResults = 0;
  for (const official of officialFixtures) {
    const round = after.get(official.id)?.round ?? "";
    const previous = before.get(official.id)?.fixture;
    if (!previous || previous.homeTeamId !== official.homeTeamId || previous.awayTeamId !== official.awayTeamId) {
      newFixtures.push(reference(official, round));
      continue;
    }
    if (official.result && !previous.result) newResults.push({ ...reference(official, round), official: official.result });
    if (official.result && previous.result && !sameResult(previous.result, official.result)) {
      conflicts.push({
        ...reference(official, round), official: official.result, stored: previous.result,
        origin: resultOrigin(existing, official.id, activity),
        hasLocalDetails: Boolean(previous.goalScorers?.length || previous.events?.length),
      });
    }
    if (!official.result && previous.result) keptLocalResults += 1;
    const status = official.operationalState?.status;
    const disrupted = status && disruptedStatuses.has(status as never) && previous.operationalState?.status !== status
      ? status as OfficialRefreshReschedule["status"] : undefined;
    const moved = official.schedule && !sameSchedule(previous.schedule, official.schedule);
    if (moved || disrupted) {
      rescheduled.push({
        ...reference(official, round),
        ...(previous.schedule ? { before: previous.schedule } : {}),
        ...(official.schedule ? { after: official.schedule } : {}),
        ...(disrupted ? { status: disrupted } : {}),
      });
    }
  }
  const removed = [...before.values()].filter(({ fixture }) => !after.has(fixture.id))
    .map(({ fixture, round }) => reference(fixture, round));
  return {
    tournamentId: existing.id,
    tournamentName: existing.name,
    ...(build.season.sourceName ? { sourceName: build.season.sourceName } : {}),
    sourceUrl: build.season.sourceUrl,
    basis: tournamentFingerprint(existing),
    newFixtures, newResults, rescheduled, conflicts, removed, keptLocalResults,
    hasChanges: newFixtures.length + newResults.length + rescheduled.length + conflicts.length + removed.length > 0,
    ...(conflictsMustBeReplaced && conflicts.length ? { conflictsMustBeReplaced } : {}),
  };
}

/**
 * Reviews what a new reading of the source would change, without writing anything.
 * Any problem with the source (or a match with local data it dropped) is thrown.
 */
export function previewOfficialRefresh(
  tournamentId: string,
  publishedSeason: OfficialLeagueSeason,
  repository: TournamentRepository,
  now: () => Date = () => new Date(),
): OfficialRefreshPreview {
  const existing = findTournament(repository, tournamentId);
  const target = assertRefreshable(existing, publishedSeason);
  const view = readOnly(repository);
  const build = (options: OfficialSeasonBuildOptions) =>
    buildOfficialSeasonImport(publishedSeason, view, now, options, target.league, () => undefined);
  // The source's own view decides which local results it contradicts.
  const officialFixtures = build({ conflictResolution: "replace" }).officialFixtures;
  const activity = view.findActivity?.() ?? [];
  let described: { preview: OfficialRefreshPreview; officialResultsFor?: ReadonlySet<string> };
  try {
    described = { preview: describe(build({ conflictResolution: "update-preserving-results", rules: "keep" }), officialFixtures, existing, activity) };
  } catch (keepingError) {
    const conflicts = conflictingFixtureIds(existing, officialFixtures);
    if (!conflicts.length) throw keepingError;
    const officialResultsFor = new Set(conflicts);
    const replacing = build({ conflictResolution: "update-preserving-results", rules: "keep", officialResultsFor });
    described = { officialResultsFor, preview: describe(replacing, officialFixtures, existing, activity,
      keepingError instanceof Error ? keepingError.message : String(keepingError)) };
  }
  const rulesUpdate = describeRulesUpdate(existing, view, activity, () => build({
    conflictResolution: "update-preserving-results", rules: "refresh",
    ...(described.officialResultsFor ? { officialResultsFor: described.officialResultsFor } : {}),
  }).tournament);
  return rulesUpdate ? { ...described.preview, rulesUpdate } : described.preview;
}

/**
 * Compares the saved rules with the current sheet. Only the rules of the updated build
 * are taken: the results of the saved tournament stay, so the impact is the rules' own.
 */
function describeRulesUpdate(
  existing: Tournament, view: TournamentRepository, activity: readonly ActivityEvent[], refreshed: () => Tournament,
): OfficialRulesUpdate | undefined {
  let current: Tournament;
  try { current = refreshed(); } catch { return undefined; }
  const drift = describeRulesDrift(existing, current);
  if (!drift) return undefined;
  const updated = withRulesOf(existing, current);
  return { ...drift, ...rulesUpdateImpact(existing, updated, view.findAll(), activity) };
}

/** `tournament` with the rule fields of `source`. */
function withRulesOf(tournament: Tournament, source: Tournament): Tournament {
  const { placementRules: _zones, rulesNote: _note, competitionRules: _rules, pointsSystem: _points, ...rest } = tournament;
  return {
    ...rest,
    tieBreakers: source.tieBreakers,
    ...(source.pointsSystem ? { pointsSystem: source.pointsSystem } : {}),
    ...(source.competitionRules ? { competitionRules: source.competitionRules } : {}),
    ...(source.placementRules ? { placementRules: source.placementRules } : {}),
    ...(source.rulesNote !== undefined ? { rulesNote: source.rulesNote } : {}),
  };
}

function conflictingFixtureIds(existing: Tournament, officialFixtures: readonly Fixture[]): string[] {
  const before = indexFixtures(existing);
  return officialFixtures.filter(official => {
    const previous = before.get(official.id)?.fixture;
    return official.result && previous?.result && previous.homeTeamId === official.homeTeamId
      && previous.awayTeamId === official.awayTeamId && !sameResult(previous.result, official.result);
  }).map(official => official.id);
}

/** Applies a reviewed refresh in one write. Run it inside a coordinated library write. */
export function applyOfficialRefresh(
  tournamentId: string,
  publishedSeason: OfficialLeagueSeason,
  repository: TournamentRepository,
  options: ApplyOfficialRefreshOptions,
  now: () => Date = () => new Date(),
): OfficialRefreshOutcome {
  const existing = findTournament(repository, tournamentId);
  if (tournamentFingerprint(existing) !== options.expectedBasis) {
    throw new DomainError("El torneo cambió después de la revisión. Vuelve a revisar los cambios oficiales antes de aplicarlos.");
  }
  const preview = previewOfficialRefresh(tournamentId, publishedSeason, repository, now);
  const rulesUpdate = options.updateRules ? preview.rulesUpdate : undefined;
  if (!preview.hasChanges && !rulesUpdate) return { tournament: existing, applied: false, preview };
  if (preview.conflictsMustBeReplaced && !options.replaceConflicts) {
    throw new DomainError(`${preview.conflictsMustBeReplaced} Para aplicar la actualización hay que reemplazar los resultados propios en conflicto.`);
  }
  const target = assertRefreshable(existing, publishedSeason);
  const otherChanges = preview.newFixtures.length + preview.newResults.length + preview.rescheduled.length + preview.removed.length
    + (rulesUpdate ? 1 : 0);
  // Keeping every conflicting local result with nothing else new leaves the tournament as it is.
  if (!options.replaceConflicts && otherChanges === 0) return { tournament: existing, applied: false, preview };
  const replaced = options.replaceConflicts ? preview.conflicts.map(conflict => conflict.fixtureId) : [];
  const build = buildOfficialSeasonImport(publishedSeason, repository, now, {
    conflictResolution: "update-preserving-results",
    rules: rulesUpdate ? "refresh" : "keep",
    ...(replaced.length ? { officialResultsFor: new Set(replaced) } : {}),
  }, target.league, reason => recordSourceRejection(repository, publishedSeason, reason));
  const kept = options.replaceConflicts ? [] : preview.conflicts.map(conflict => conflict.fixtureId);
  const source = build.season.sourceName ?? "la fuente oficial";
  const parts = [
    preview.newFixtures.length && `${preview.newFixtures.length} partidos nuevos`,
    preview.newResults.length && `${preview.newResults.length} resultados nuevos`,
    preview.rescheduled.length && `${preview.rescheduled.length} reprogramaciones`,
    replaced.length && `${replaced.length} resultados propios reemplazados`,
    kept.length && `${kept.length} resultados propios conservados`,
    preview.removed.length && `${preview.removed.length} partidos retirados`,
    rulesUpdate && "reglas actualizadas a la ficha vigente",
  ].filter(Boolean);
  saveWithActivity(repository, build.tournament, createActivityEvent(build.tournament, {
    action: "tournament-imported",
    entityType: "tournament",
    summary: `Se actualizó "${build.tournament.name}" con resultados oficiales de ${source}: ${parts.join(", ")}.`,
    after: {
      mode: "official-refresh",
      source: build.season.sourceName ?? "external-provider",
      sourceUrl: build.season.sourceUrl,
      season: build.tournament.season ?? null,
      newFixtures: preview.newFixtures.length,
      newResults: preview.newResults.length,
      rescheduled: preview.rescheduled.length,
      removed: preview.removed.length,
      conflictsReplaced: replaced,
      conflictsKept: kept,
      ...(rulesUpdate ? { rulesUpdated: JSON.parse(JSON.stringify(rulesUpdate)) as OfficialRulesUpdate } : {}),
      ...(build.corrected ? { sourceIncidentRevisions: correctedIncidentRevisions(repository, build.season) } : {}),
    },
  }, now));
  return { tournament: build.tournament, applied: true, preview };
}
