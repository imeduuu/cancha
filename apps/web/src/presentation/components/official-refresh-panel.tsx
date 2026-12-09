import { useRef, useState } from "react";
import { DomainError } from "@cancha/core/domain/domain-error";
import type { MatchResult, MatchSchedule, Tournament, TournamentPlacementRules } from "@cancha/core/domain/entities/tournament";
import type { RulesDependent, RulesSnapshot, RulesDriftKind } from "@cancha/core/application/services/official-rules-drift";
import { tieBreakerOptions } from "@cancha/core/domain/value-objects/tie-breaker";
import type { OfficialLeagueSeason, OfficialLeagueSource, OfficialLeagueId } from "@cancha/core/application/ports/official-league-source";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import { officialRefreshTarget } from "@cancha/core/application/services/official-refresh-target";
import {
  applyOfficialRefresh, previewOfficialRefresh, type OfficialRefreshFixture, type OfficialRefreshPreview, type OfficialRulesUpdate,
} from "@cancha/core/application/use-cases/refresh-official-tournament";
import { loadOfficialLeagueSource } from "../../infrastructure/external-services/load-official-league-source";
import { useLibraryWrite } from "../library-write-context";
import { officialRefreshCopy as copy, toolNames } from "../copy";
import { ConfirmationDialog } from "./confirmation-dialog";

type State =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "notice"; readonly message: string }
  | { readonly kind: "error"; readonly message: string; readonly detail?: string }
  | { readonly kind: "preview"; readonly preview: OfficialRefreshPreview; readonly season: OfficialLeagueSeason };

function score(result: MatchResult): string {
  const base = `${result.homeGoals}–${result.awayGoals}`;
  return result.penalties ? `${base} (${result.penalties.homeGoals}–${result.penalties.awayGoals} pen.)` : base;
}

function schedule(value: MatchSchedule | undefined): string {
  if (!value || (!value.date && !value.time)) return copy.noSchedule;
  return [value.date, value.time, value.venue].filter(Boolean).join(" · ");
}

function sourceLabel(name: string | undefined): string {
  return name?.replace(/\s*\(.*\)$/, "") || "la fuente oficial";
}

function match(fixture: OfficialRefreshFixture): string {
  return `${fixture.round}: ${fixture.homeTeamName} – ${fixture.awayTeamName}`;
}

function errorState(caught: unknown): State {
  const message = caught instanceof Error && caught.message ? caught.message : copy.sourceFailed;
  return {
    kind: "error",
    message,
    ...(caught instanceof DomainError && caught.technicalDetail ? { detail: caught.technicalDetail } : {}),
  };
}

const rulesCopy = copy.rules;

function tieBreakers(snapshot: RulesSnapshot): string {
  return snapshot.tieBreakers.map(value => tieBreakerOptions.find(option => option.value === value)?.label ?? value)
    .join(", ") || rulesCopy.none;
}

function zones(rules: TournamentPlacementRules | undefined): string {
  if (!rules) return rulesCopy.noZones;
  const parts: string[] = [];
  if (rules.championPlaces) parts.push(`${rulesCopy.zone.championPlaces} ${rulesCopy.firstPlaces(rules.championPlaces)}`);
  for (const key of ["libertadoresPlaces", "libertadoresQualifyingPlaces", "sudamericanaPlaces", "playoffPlaces", "relegationPlayoffPlaces"] as const) {
    const range = rules[key];
    if (range) parts.push(`${rulesCopy.zone[key]} ${rulesCopy.places(range.from, range.to)}`);
  }
  if (rules.relegationPlaces) parts.push(`${rulesCopy.zone.relegationPlaces} ${rulesCopy.lastPlaces(rules.relegationPlaces)}`);
  return parts.join(", ") || rulesCopy.noZones;
}

function verification(snapshot: RulesSnapshot): string {
  const value = snapshot.verification;
  if (!value) return rulesCopy.none;
  return `${rulesCopy.standings} ${rulesCopy.verification[value.standings]}, ${rulesCopy.placements} ${rulesCopy.verification[value.placements]}`;
}

function points(snapshot: RulesSnapshot): string {
  const value = snapshot.pointsSystem;
  return value ? rulesCopy.points(value.win, value.draw, value.loss) : rulesCopy.none;
}

/** «Desempates: antes → después», in plain words; notes and sources only by name. */
function ruleChanges(update: OfficialRulesUpdate): string[] {
  const describe: Record<RulesDriftKind, (snapshot: RulesSnapshot) => string | undefined> = {
    "tie-breakers": tieBreakers, points, zones: snapshot => zones(snapshot.placementRules), verification, notes: () => undefined,
  };
  return update.kinds.map(kind => {
    const before = describe[kind](update.before);
    const after = describe[kind](update.after);
    return before === undefined || after === undefined ? rulesCopy.kinds[kind] : `${rulesCopy.kinds[kind]}: ${before} → ${after}`;
  });
}

/** «El cierre confirmado deberá revisarse de nuevo; la Copa Libertadores 2027 quedará marcada como desactualizada». */
function dependentsSentence(dependents: readonly RulesDependent[]): string | undefined {
  if (!dependents.length) return undefined;
  const text = dependents.map(d => rulesCopy.dependents[d.kind](d.tournamentName)).join("; ");
  return `${text.charAt(0).toLocaleUpperCase("es")}${text.slice(1)}.`;
}

function Section({ title, items }: { title: string; items: readonly string[] }) {
  if (!items.length) return null;
  return (
    <details className="official-refresh-section">
      <summary>{title}: {items.length}</summary>
      <ul>{items.map((item, index) => <li key={`${index}:${item}`}>{item}</li>)}</ul>
    </details>
  );
}

export function OfficialRefreshPanel({ tournament, repository, onApplied, loadSource = loadOfficialLeagueSource }: {
  tournament: Tournament;
  repository: TournamentRepository;
  /** `message`: the confirmation to show; without it, the default one. */
  onApplied: (tournament: Tournament, message?: string) => void;
  /** Tests inject a source; the app loads the importer of the tournament's league. */
  loadSource?: (league: OfficialLeagueId) => Promise<OfficialLeagueSource>;
}) {
  const runWrite = useLibraryWrite();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [confirming, setConfirming] = useState<null | "rules" | "conflicts">(null);
  const [updateRules, setUpdateRules] = useState(true);
  /** Chosen in the rules dialog, carried to the conflicts one. */
  const [rulesChosen, setRulesChosen] = useState(false);
  const [applying, setApplying] = useState(false);
  const request = useRef(0);
  const target = officialRefreshTarget(tournament);
  if (!target) {
    return (
      <section className="preview-panel official-refresh-panel" aria-label={toolNames.officialRefresh}>
        <h2>{toolNames.officialRefresh}</h2>
        <p>{copy.notAvailable}</p>
      </section>
    );
  }
  const source = sourceLabel(tournament.sourceName);

  async function review() {
    if (!target) return;
    const current = ++request.current;
    setState({ kind: "loading" });
    try {
      // Reading the source happens before, and outside, any write.
      const officialSource = await loadSource(target.league);
      const season = await officialSource.fetchSeason(target.league, target.zone);
      const preview = previewOfficialRefresh(tournament.id, season, repository);
      if (current === request.current) setState({ kind: "preview", preview, season });
    } catch (caught) {
      if (current === request.current) setState(errorState(caught));
    }
  }

  async function apply(replaceConflicts: boolean, withRules: boolean) {
    if (state.kind !== "preview" || applying) return;
    setConfirming(null);
    setApplying(true);
    try {
      const outcome = await runWrite(() => {
        try {
          const result = applyOfficialRefresh(tournament.id, state.season, repository,
            { expectedBasis: state.preview.basis, replaceConflicts, updateRules: withRules });
          return { ok: true as const, result };
        } catch (error) { return { ok: false as const, error }; }
      });
      if (!outcome.ok) throw outcome.error;
      // Only once the write is confirmed (with an account, by the server).
      if (outcome.result.applied) {
        const rulesOnly = withRules && !state.preview.hasChanges;
        onApplied(outcome.result.tournament, rulesOnly ? rulesCopy.applied : undefined);
        setState({ kind: "idle" });
      } else {
        setState({ kind: "notice", message: copy.keptOnly });
      }
    } catch (caught) {
      setState(errorState(caught));
    } finally {
      setApplying(false);
    }
  }

  const preview = state.kind === "preview" ? state.preview : undefined;
  const conflicts = preview?.conflicts ?? [];
  const mustReplace = Boolean(preview?.conflictsMustBeReplaced);
  const rulesUpdate = preview?.rulesUpdate;
  const offersChanges = Boolean(preview?.hasChanges || rulesUpdate);

  function start() {
    if (!preview) return;
    const withRules = Boolean(rulesUpdate && (updateRules || !preview.hasChanges));
    setRulesChosen(withRules);
    if (withRules) setConfirming("rules");
    else if (conflicts.length) setConfirming("conflicts");
    else void apply(false, false);
  }

  function confirmRules() {
    if (conflicts.length) setConfirming("conflicts");
    else void apply(false, true);
  }

  return (
    <section className="preview-panel official-refresh-panel" aria-label={toolNames.officialRefresh}>
      <h2>{toolNames.officialRefresh}</h2>
      <p>{copy.intro(source)}</p>
      {state.kind === "loading" && <p role="status">{copy.loading}</p>}
      {state.kind === "notice" && <p role="status">{state.message}</p>}
      {state.kind === "error" && (
        <div className="official-refresh-error">
          <p className="field-error" role="alert">{state.message}</p>
          {state.message !== copy.sourceFailed && <p>{copy.sourceFailed}</p>}
          {state.detail && (
            <details>
              <summary>{copy.moreInformation}</summary>
              <p>{state.detail}</p>
            </details>
          )}
        </div>
      )}
      {preview && !offersChanges && <p role="status">{copy.noChanges}</p>}
      {preview?.hasChanges && (
        <div className="official-refresh-summary">
          <h3>{copy.summaryTitle}</h3>
          <Section title={copy.newResults} items={preview.newResults.map(item => `${match(item)} · ${score(item.official)}`)} />
          <Section title={copy.newFixtures} items={preview.newFixtures.map(match)} />
          <Section title={copy.rescheduled} items={preview.rescheduled.map(item =>
            `${match(item)} · ${item.status ? copy.status[item.status] : `${schedule(item.before)} → ${schedule(item.after)}`}`)} />
          <Section title={copy.conflicts} items={conflicts.map(item =>
            `${match(item)} · ${score(item.stored)} (${copy.origin[item.origin]}) → ${score(item.official)} (${copy.official})`)} />
          <Section title={copy.removed} items={preview.removed.map(match)} />
          {preview.keptLocalResults > 0 && <p>{copy.keptLocalResults(preview.keptLocalResults)}</p>}
          {mustReplace && (
            <>
              <p>{copy.mustReplace}</p>
              <details>
                <summary>{copy.moreInformation}</summary>
                <p>{preview.conflictsMustBeReplaced}</p>
              </details>
            </>
          )}
        </div>
      )}
      {rulesUpdate && (
        <div className="official-refresh-summary official-refresh-rules">
          <h3>{rulesCopy.title}</h3>
          <p>{rulesCopy.intro}</p>
          <ul>{ruleChanges(rulesUpdate).map(item => <li key={item}>{item}</li>)}</ul>
          {rulesUpdate.standingsChange && <p>{rulesCopy.standingsChange}</p>}
          {dependentsSentence(rulesUpdate.dependents) && <p>{dependentsSentence(rulesUpdate.dependents)}</p>}
          {preview?.hasChanges && (
            <label>
              <input type="checkbox" checked={updateRules} onChange={event => setUpdateRules(event.target.checked)} />
              {rulesCopy.update}
            </label>
          )}
        </div>
      )}
      <div className="official-refresh-actions">
        {offersChanges ? (
          <>
            <button className="primary-button" type="button" disabled={applying} onClick={start}>
              {applying ? copy.applying : preview?.hasChanges ? copy.apply : rulesCopy.applyRules}
            </button>
            <button className="btn-secondary" type="button" disabled={applying} onClick={() => { void review(); }}>
              {copy.reviewAgain}
            </button>
          </>
        ) : (
          <button className="btn-secondary" type="button" disabled={state.kind === "loading"} onClick={() => { void review(); }}>
            {state.kind === "idle" ? copy.review : copy.reviewAgain}
          </button>
        )}
      </div>
      {confirming === "rules" && rulesUpdate && (
        <ConfirmationDialog
          open
          busy={applying}
          title={rulesCopy.dialogTitle}
          description={rulesUpdate.standingsChange ? `${rulesCopy.dialogDescription} ${rulesCopy.standingsChange}` : rulesCopy.dialogDescription}
          details={<ul>{ruleChanges(rulesUpdate).map(item => <li key={item}>{item}</li>)}</ul>}
          {...(dependentsSentence(rulesUpdate.dependents) ? { warning: dependentsSentence(rulesUpdate.dependents) } : {})}
          confirmLabel={rulesCopy.confirm}
          onConfirm={confirmRules}
          onCancel={() => setConfirming(null)}
        />
      )}
      {confirming === "conflicts" && preview && (
        <ConfirmationDialog
          open
          busy={applying}
          title={copy.dialogTitle(conflicts.length)}
          description={mustReplace ? copy.dialogDescriptionMustReplace : copy.dialogDescription}
          warning={copy.dialogWarning(conflicts.length)}
          confirmLabel={copy.replace}
          alternateActions={mustReplace ? [] : [{ label: copy.keep, onSelect: () => { void apply(false, rulesChosen); } }]}
          onConfirm={() => { void apply(true, rulesChosen); }}
          onCancel={() => setConfirming(null)}
        />
      )}
    </section>
  );
}
