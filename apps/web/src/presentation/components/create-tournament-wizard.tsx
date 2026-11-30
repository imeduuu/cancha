import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import { generateRoundRobinSchedule } from "@cancha/core/domain/services/round-robin-scheduler";
import { useLibraryWrite } from "../library-write-context";
import { useSessionDraft } from "../session-drafts";
import { createWizardCopy as copy, homeImportOptions } from "../copy";
import type { CountryId } from "./import-official-tournament";
import { FormatFields, TeamsFields, tieBreakerLabel, useTournamentDraft, type TournamentDraft } from "./setup-tournament-form";

export type WizardStep = 1 | 2 | 3 | 4;

/** Cómo se llegó a la pantalla: país a importar, formulario propio o nada en particular. */
export interface CreateWizardEntry {
  readonly country: CountryId;
  readonly focus: "import" | "custom" | null;
  readonly request: number;
}

export const createWizardStepHeadingId = "create-wizard-step-heading";

interface CreateTournamentWizardProps {
  repository: TournamentRepository;
  onCreated: (tournament: Tournament) => void;
  draftScope: string;
  entry: CreateWizardEntry;
  /** Importador de ligas reales para el país elegido (se carga de forma diferida). */
  renderImporter: (country: CountryId) => ReactNode;
}

export function CreateTournamentWizard({ repository, onCreated, draftScope, entry, renderImporter }: CreateTournamentWizardProps) {
  const draft = useTournamentDraft(draftScope);
  const [step, setStep] = useSessionDraft<WizardStep>(`${draftScope}:wizard-step`, 1);
  const [country, setCountry] = useSessionDraft<CountryId | null>(`${draftScope}:wizard-country`, null);
  const [handledEntry, setHandledEntry] = useSessionDraft(`${draftScope}:wizard-entry`, 0);
  const focusHeading = useRef(false);

  // Una entrada nueva (desde el inicio o la biblioteca) decide el paso; volver a la ruta no.
  useEffect(() => {
    if (entry.request === handledEntry) return;
    setHandledEntry(entry.request);
    if (entry.focus === "import") { setStep(1); setCountry(entry.country); }
    else if (entry.focus === "custom") setStep(2);
  }, [entry, handledEntry, setHandledEntry, setStep, setCountry]);

  useEffect(() => {
    if (!focusHeading.current) return;
    focusHeading.current = false;
    const heading = document.getElementById(createWizardStepHeadingId);
    heading?.scrollIntoView?.({ block: "start" });
    heading?.focus({ preventScroll: true });
  }, [step]);

  function goTo(next: WizardStep) {
    focusHeading.current = true;
    setStep(next);
  }

  return (
    <div className="setup-screen create-wizard">
      <div className="setup-screen-heading">
        <span className="eyebrow">{copy.eyebrow}</span>
        <h1 tabIndex={-1}>{copy.title}</h1>
        <p>{copy.lead}</p>
      </div>
      <WizardProgress step={step} />
      <section className="create-wizard-step" aria-labelledby={createWizardStepHeadingId}>
        {step === 1 ? (
          <StartStep country={country} onCountry={setCountry} onCreate={() => goTo(2)} renderImporter={renderImporter} />
        ) : step === 2 ? (
          <>
            <StepHeading title={copy.teamsTitle} lead={copy.teamsLead} />
            <TeamsFields draft={draft} />
            <WizardNav onBack={() => goTo(1)} onNext={() => goTo(3)} nextDisabled={!draft.teamsStepValid} />
          </>
        ) : step === 3 ? (
          <>
            <StepHeading title={copy.formatTitle} lead={copy.formatLead} />
            <FormatFields draft={draft} />
            <WizardNav onBack={() => goTo(2)} onNext={() => goTo(4)} nextDisabled={!draft.formatStepValid} />
          </>
        ) : (
          <ReviewStep draft={draft} repository={repository} onCreated={onCreated} onEdit={goTo} />
        )}
      </section>
    </div>
  );
}

function WizardProgress({ step }: { step: WizardStep }) {
  const total = copy.steps.length;
  return (
    <nav className="create-wizard-progress" aria-label={copy.progressLabel}>
      <p className="create-wizard-progress-label">
        {copy.stepOf(step, total)} · <strong>{copy.steps[step - 1]}</strong>
      </p>
      <ol>
        {copy.steps.map((label, index) => {
          const number = index + 1;
          const state = number < step ? "done" : number === step ? "current" : "pending";
          return (
            <li key={label} className={`create-wizard-progress-item is-${state}`} aria-current={state === "current" ? "step" : undefined}>
              <span className="create-wizard-progress-number" aria-hidden="true">{state === "done" ? "✓" : number}</span>
              <span className="create-wizard-progress-name">
                {label}{state === "done" && <span className="sr-only"> (listo)</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function StepHeading({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="create-wizard-step-heading">
      <h2 id={createWizardStepHeadingId} tabIndex={-1}>{title}</h2>
      <p>{lead}</p>
    </div>
  );
}

function WizardNav({ onBack, onNext, nextDisabled }: { onBack: () => void; onNext: () => void; nextDisabled: boolean }) {
  return (
    <div className="create-wizard-nav">
      <button className="small-action secondary-action" type="button" onClick={onBack}>{copy.back}</button>
      <button className="primary-button" type="button" onClick={onNext} disabled={nextDisabled}>
        {copy.next} <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}

function StartStep({ country, onCountry, onCreate, renderImporter }: {
  country: CountryId | null;
  onCountry: (country: CountryId) => void;
  onCreate: () => void;
  renderImporter: (country: CountryId) => ReactNode;
}) {
  return (
    <>
      <StepHeading title={copy.startTitle} lead={copy.startLead} />
      <div className="create-wizard-paths">
        <article className="create-wizard-path" aria-labelledby="create-wizard-import-title">
          <h3 id="create-wizard-import-title">{copy.importTitle}</h3>
          <p>{copy.importText}</p>
          <div className="create-wizard-countries" role="group" aria-label={copy.countryGroup}>
            {homeImportOptions.map(option => (
              <button key={option.country} type="button" className="create-wizard-country"
                aria-pressed={country === option.country} onClick={() => onCountry(option.country)}>
                {option.label}
              </button>
            ))}
          </div>
        </article>
        <article className="create-wizard-path" aria-labelledby="create-wizard-create-title">
          <h3 id="create-wizard-create-title">{copy.createTitle}</h3>
          <p>{copy.createText}</p>
          <button className="primary-button" type="button" onClick={onCreate}>
            {copy.createAction} <span aria-hidden="true">→</span>
          </button>
        </article>
      </div>
      {country && <div className="create-wizard-importer">{renderImporter(country)}</div>}
    </>
  );
}

function schedulePlan(teamCount: number, legs: number): { matchdays: number; matches: number } | null {
  try {
    const teams = Array.from({ length: teamCount }, (_, index) => ({ id: `t${index}`, name: `Equipo ${index + 1}` }));
    const matchdays = generateRoundRobinSchedule(teams, legs);
    return { matchdays: matchdays.length, matches: matchdays.reduce((total, day) => total + day.fixtures.length, 0) };
  } catch {
    return null;
  }
}

function ReviewStep({ draft, repository, onCreated, onEdit }: {
  draft: TournamentDraft;
  repository: TournamentRepository;
  onCreated: (tournament: Tournament) => void;
  onEdit: (step: WizardStep) => void;
}) {
  const runWrite = useLibraryWrite();
  const [error, setError] = useState("");
  const plan = schedulePlan(draft.teamNames.length, draft.legs);
  const { win, draw, loss } = draft.pointsSystem;

  async function create() {
    setError("");
    try {
      await runWrite(() => { onCreated(draft.create(repository)); });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.createError);
    }
  }

  const rows: { label: string; value: ReactNode; step: WizardStep }[] = [
    { label: copy.reviewName, value: draft.name.trim(), step: 2 },
    { label: copy.reviewTeams, value: <ol className="create-wizard-team-summary">{draft.teamNames.map((team, index) => <li key={index}>{team.trim()}</li>)}</ol>, step: 2 },
    { label: copy.reviewLegs, value: String(draft.legs), step: 3 },
    ...(plan ? [{ label: copy.reviewSchedule, value: copy.reviewSchedulePlan(plan.matchdays, plan.matches), step: 3 as WizardStep }] : []),
    { label: copy.reviewPoints, value: copy.reviewPointsPlan(win, draw, loss), step: 3 },
    { label: copy.reviewTieBreakers, value: draft.tieBreakers.map(tieBreakerLabel).join(" → "), step: 3 },
  ];

  return (
    <>
      <StepHeading title={copy.reviewTitle} lead={copy.reviewLead} />
      <dl className="create-wizard-review">
        {rows.map(row => (
          <div key={row.label} className="create-wizard-review-row">
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
            <dd className="create-wizard-review-edit">
              <button className="text-button" type="button" onClick={() => onEdit(row.step)}>{copy.change(row.label)}</button>
            </dd>
          </div>
        ))}
      </dl>
      {draft.firstValidationError && <p className="field-error" role="alert">{draft.firstValidationError}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="create-wizard-nav">
        <button className="small-action secondary-action" type="button" onClick={() => onEdit(3)}>{copy.back}</button>
        <button className="primary-button" type="button" onClick={() => void create()} disabled={Boolean(draft.firstValidationError)}>
          {copy.create} <span aria-hidden="true">↗</span>
        </button>
      </div>
    </>
  );
}
