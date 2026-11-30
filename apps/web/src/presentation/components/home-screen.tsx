import type { ReactNode } from "react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { homeCopy, homeImportOptions } from "../copy";
import type { CountryId } from "./import-official-tournament";

interface HomeScreenProps {
  /** Último torneo abierto. Sin él se muestra la bienvenida de la primera visita. */
  lastTournament?: Tournament;
  /** Biblioteca que se muestra debajo de «Continuar con…». */
  library?: ReactNode;
  sampleBusy?: boolean;
  sampleError?: string;
  onImport: (country: CountryId) => void;
  onCreate: () => void;
  onSample: () => void;
  onContinue: (tournament: Tournament) => void;
  onOpenLibrary: () => void;
}

export function HomeScreen(props: HomeScreenProps) {
  return props.lastTournament
    ? <ReturningHome {...props} lastTournament={props.lastTournament} />
    : <WelcomeHome {...props} />;
}

function WelcomeHome({ sampleBusy, sampleError, onImport, onCreate, onSample, onOpenLibrary }: HomeScreenProps) {
  return (
    <section className="home home-welcome" aria-labelledby="home-title">
      <header className="home-intro">
        <span className="eyebrow home-eyebrow">{homeCopy.eyebrow}</span>
        <h1 id="home-title" tabIndex={-1}>{homeCopy.welcomeTitle}</h1>
        <p>{homeCopy.welcomeLead}</p>
      </header>

      <section className="home-paths" aria-labelledby="home-paths-title">
        <h2 id="home-paths-title" className="sr-only">{homeCopy.pathsTitle}</h2>
        <article className="home-path" aria-labelledby="home-path-import">
          <PathIcon kind="import" />
          <h3 id="home-path-import">{homeCopy.importTitle}</h3>
          <p>{homeCopy.importText}</p>
          <div className="home-country-options" role="group" aria-label={homeCopy.importGroup}>
            {homeImportOptions.map(({ country, label }) => (
              <button key={country} className="small-action home-country-option" type="button" onClick={() => onImport(country)}>
                {label}
              </button>
            ))}
          </div>
        </article>
        <article className="home-path" aria-labelledby="home-path-create">
          <PathIcon kind="create" />
          <h3 id="home-path-create">{homeCopy.createTitle}</h3>
          <p>{homeCopy.createText}</p>
          <button className="small-action home-path-action" type="button" onClick={onCreate}>
            {homeCopy.createAction}
          </button>
        </article>
        <article className="home-path home-path-featured" aria-labelledby="home-path-sample">
          <PathIcon kind="sample" />
          <h3 id="home-path-sample">{homeCopy.sampleTitle}</h3>
          <p>{homeCopy.sampleText}</p>
          <button className="primary-button home-path-action" type="button" onClick={onSample} disabled={sampleBusy} aria-describedby={sampleError ? "home-sample-error" : undefined}>
            {homeCopy.sampleAction} <span aria-hidden="true">→</span>
          </button>
          {sampleError && <p id="home-sample-error" className="error-message" role="alert">{sampleError}</p>}
        </article>
      </section>

      <section className="home-steps" aria-labelledby="home-steps-title">
        <h2 id="home-steps-title">{homeCopy.stepsTitle}</h2>
        <ol>
          {homeCopy.steps.map((step, index) => (
            <li key={step.title} className="home-step">
              <StepIllustration index={index} />
              <span className="home-step-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <p className="home-restore">
        {homeCopy.restoreHint}{" "}
        <button className="link-button" type="button" onClick={onOpenLibrary}>{homeCopy.restoreAction}</button>
      </p>
    </section>
  );
}

function ReturningHome({ lastTournament, library, onContinue }: HomeScreenProps & { lastTournament: Tournament }) {
  const fixtures = lastTournament.matchdays.flatMap(({ fixtures }) => fixtures);
  const played = fixtures.filter(({ result }) => result).length;
  return (
    <section className="home home-returning" aria-labelledby="home-title">
      <div className="home-continue">
        <div className="home-continue-copy">
          <span className="eyebrow home-eyebrow">{homeCopy.returningEyebrow}</span>
          <h1 id="home-title" tabIndex={-1}>{homeCopy.returningTitle}</h1>
          <p className="home-continue-name">{lastTournament.name}</p>
          <p className="home-continue-meta">
            {lastTournament.teams.length} equipos · {played} de {fixtures.length} partidos jugados
          </p>
          {fixtures.length > 0 && (
            <progress className="home-continue-progress" value={played} max={fixtures.length} aria-label={`Avance de ${lastTournament.name}`} />
          )}
        </div>
        <button className="primary-button home-continue-action" type="button" onClick={() => onContinue(lastTournament)}>
          {homeCopy.continueAction(lastTournament.name)} <span aria-hidden="true">→</span>
        </button>
      </div>
      {library}
    </section>
  );
}

function PathIcon({ kind }: { kind: "import" | "create" | "sample" }) {
  return (
    <svg className="home-path-icon" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      {kind === "import" && <>
        <circle cx="20" cy="20" r="15" />
        <path d="M5 20h30M20 5c5 5 5 25 0 30M20 5c-5 5-5 25 0 30" />
      </>}
      {kind === "create" && <>
        <rect x="7" y="7" width="26" height="26" rx="4" />
        <path d="M20 13v14M13 20h14" />
      </>}
      {kind === "sample" && <>
        <circle cx="20" cy="20" r="14" />
        <path d="M16 13l11 7-11 7z" className="home-icon-fill" />
      </>}
    </svg>
  );
}

/** Ilustraciones de los tres pasos: una cancha con un club, un marcador y una tabla. */
function StepIllustration({ index }: { index: number }) {
  return (
    <svg className="home-step-art" viewBox="0 0 160 96" aria-hidden="true" focusable="false">
      <rect className="home-art-pitch" x="0" y="0" width="160" height="96" rx="10" />
      <path className="home-art-chalk" d="M80 8v80M8 8h144v80H8z" />
      {index === 0 && <>
        <circle className="home-art-chalk" cx="80" cy="48" r="16" />
        <path className="home-art-badge" d="M64 30h32v22c0 10-8 16-16 20-8-4-16-10-16-20z" />
        <path className="home-art-mark" d="M73 46l5 5 10-11" />
      </>}
      {index === 1 && <>
        <rect className="home-art-board" x="38" y="28" width="84" height="40" rx="6" />
        <text className="home-art-score" x="80" y="56" textAnchor="middle">2 – 1</text>
        <circle className="home-art-ball" cx="132" cy="72" r="7" />
      </>}
      {index === 2 && <>
        <rect className="home-art-board" x="30" y="18" width="100" height="60" rx="6" />
        <rect className="home-art-row home-art-row-lead" x="38" y="26" width="84" height="10" rx="2" />
        <rect className="home-art-row" x="38" y="42" width="70" height="10" rx="2" />
        <rect className="home-art-row" x="38" y="58" width="56" height="10" rx="2" />
      </>}
    </svg>
  );
}
