import { useSessionDraft, useClearSessionDrafts } from "../session-drafts";
import { useState } from "react";
import { createTournament } from "@cancha/core/application/use-cases/create-tournament";
import type { PointsSystem, Tournament } from "@cancha/core/domain/entities/tournament";
import {
  configurableTieBreakerOptions,
  type TieBreaker,
} from "@cancha/core/domain/value-objects/tie-breaker";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import {
  MAX_TEAM_NAME_LENGTH,
  MAX_TOURNAMENT_LEGS,
  MAX_TOURNAMENT_NAME_LENGTH,
  getFirstTournamentInputError,
  validateTournamentInput,
} from "@cancha/core/application/validation/validate-tournament-input";
import { createWizardCopy } from "../copy";

/**
 * Borrador del torneo personalizado. Vive en `useSessionDraft`, así que se
 * conserva al cambiar de paso o de pantalla hasta crear el torneo.
 */
export const defaultTournamentName = "Campeonato Nacional";
export const defaultTeams: readonly string[] = ["Colo-Colo", "Universidad de Chile", "Universidad Católica", "Cobreloa"];
export const defaultLegs = 2;
export const defaultTieBreakers: readonly TieBreaker[] = ["goalDifference", "goalsFor", "wins"];
export const defaultPointsSystem: PointsSystem = { win: 3, draw: 1, loss: 0 };
export const setupTieBreakerOptions = configurableTieBreakerOptions.filter((option) => option.value !== "headToHead");

export function tieBreakerLabel(value: TieBreaker): string {
  return setupTieBreakerOptions.find((option) => option.value === value)?.label ?? value;
}

/** Convierte un texto pegado (un equipo por línea, o separado por comas o punto y coma) en nombres. */
export function parseTeamList(text: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const raw of text.split(/[\n;,\t]+/)) {
    const name = raw.replace(/^\s*(?:\d+[.)-]?\s+|[-*•]\s*)/, "").trim();
    const key = name.toLocaleLowerCase("es");
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

export function useTournamentDraft(draftScope: string) {
  const clearDrafts = useClearSessionDrafts();
  const [name, setName] = useSessionDraft(`${draftScope}:name`, defaultTournamentName);
  const [teamNames, setTeamNames] = useSessionDraft<string[]>(`${draftScope}:teams`, () => [...defaultTeams]);
  const [legs, setLegs] = useSessionDraft(`${draftScope}:legs`, defaultLegs);
  const [tieBreakers, setTieBreakers] = useSessionDraft<TieBreaker[]>(`${draftScope}:criteria`, () => [...defaultTieBreakers]);
  const [pointsSystem, setPointsSystem] = useSessionDraft<PointsSystem>(`${draftScope}:points`, defaultPointsSystem);
  const validationErrors = validateTournamentInput({ name, teamNames, legs, tieBreakers, pointsSystem });
  return {
    name, setName, teamNames, setTeamNames, legs, setLegs, tieBreakers, setTieBreakers, pointsSystem, setPointsSystem,
    validationErrors,
    firstValidationError: getFirstTournamentInputError(validationErrors),
    teamsStepValid: !validationErrors.name && !validationErrors.teamCount
      && validationErrors.teamNames.every((error) => !error),
    formatStepValid: !validationErrors.legs && !validationErrors.pointsSystem && !validationErrors.tieBreakers,
    resetFormat() {
      setLegs(defaultLegs);
      setPointsSystem(defaultPointsSystem);
      setTieBreakers([...defaultTieBreakers]);
    },
    create(repository: TournamentRepository): Tournament {
      const tournament = createTournament({ name, teamNames, legs, tieBreakers, pointsSystem }, repository);
      clearDrafts(`${draftScope}:`);
      return tournament;
    },
  };
}

export type TournamentDraft = ReturnType<typeof useTournamentDraft>;

/** Paso «Equipos»: nombre del campeonato, lista editable y opción de pegar una lista. */
export function TeamsFields({ draft }: { draft: TournamentDraft }) {
  const { name, setName, teamNames, setTeamNames, validationErrors } = draft;
  const [pasted, setPasted] = useState("");
  const [pasteMessage, setPasteMessage] = useState("");

  function updateTeam(index: number, value: string) {
    setTeamNames((current) => current.map((team, teamIndex) => teamIndex === index ? value : team));
  }

  function applyPastedList() {
    const names = parseTeamList(pasted);
    if (names.length === 0) {
      setPasteMessage(createWizardCopy.pasteEmpty);
      return;
    }
    setTeamNames(names);
    setPasted("");
    setPasteMessage(createWizardCopy.pasteDone(names.length));
  }

  return (
    <div className="setup-form">
      <label className="field">
        <span>Nombre del campeonato</span>
        <input
          value={name}
          maxLength={MAX_TOURNAMENT_NAME_LENGTH}
          aria-invalid={Boolean(validationErrors.name)}
          aria-describedby={validationErrors.name ? "tournament-name-error" : undefined}
          onChange={(event) => setName(event.target.value)}
          required
        />
        {validationErrors.name && (
          <span className="field-error" id="tournament-name-error" role="alert">
            {validationErrors.name}
          </span>
        )}
      </label>

      <div className="section-heading">
        <h4>{createWizardCopy.teamListTitle(teamNames.length)}</h4>
        <button
          className="text-button"
          type="button"
          onClick={() => setTeamNames((current) => [...current, ""])}
        >
          + Agregar equipo
        </button>
      </div>
      <div className="team-list">
        {teamNames.map((team, index) => (
          <div className="team-row" key={index}>
            <span className="team-number">{String(index + 1).padStart(2, "0")}</span>
            <input
              aria-label={`Equipo ${index + 1}`}
              placeholder="Nombre del equipo"
              value={team}
              maxLength={MAX_TEAM_NAME_LENGTH}
              aria-invalid={Boolean(validationErrors.teamNames[index])}
              aria-describedby={validationErrors.teamNames[index] ? `team-${index}-error` : undefined}
              onChange={(event) => updateTeam(index, event.target.value)}
            />
            <button
              className="remove-button"
              type="button"
              aria-label={`Quitar equipo ${index + 1}`}
              disabled={teamNames.length <= 2}
              onClick={() => setTeamNames((current) => current.filter((_, teamIndex) => teamIndex !== index))}
            >
              ×
            </button>
            {validationErrors.teamNames[index] && (
              <span className="team-error" id={`team-${index}-error`} role="alert">
                {validationErrors.teamNames[index]}
              </span>
            )}
          </div>
        ))}
      </div>
      {validationErrors.teamCount && (
        <p className="field-error" role="alert">{validationErrors.teamCount}</p>
      )}

      <details className="team-paste">
        <summary>{createWizardCopy.pasteTitle}</summary>
        <label className="field">
          <span>{createWizardCopy.pasteLabel}</span>
          <textarea rows={6} value={pasted} onChange={(event) => { setPasted(event.target.value); setPasteMessage(""); }} />
        </label>
        <p className="muted">{createWizardCopy.pasteHint}</p>
        <button className="small-action" type="button" onClick={applyPastedList}>{createWizardCopy.pasteAction}</button>
        {pasteMessage && <p role="status">{pasteMessage}</p>}
      </details>
    </div>
  );
}

/** Paso «Formato y desempates», con los valores por defecto explicados. */
export function FormatFields({ draft }: { draft: TournamentDraft }) {
  const { legs, setLegs, pointsSystem, setPointsSystem, tieBreakers, setTieBreakers, validationErrors } = draft;

  function updateTieBreaker(index: number, value: TieBreaker) {
    setTieBreakers((current) => current.map((tieBreaker, tieBreakerIndex) =>
      tieBreakerIndex === index ? value : tieBreaker,
    ));
  }

  return (
    <div className="setup-form">
      <p className="setup-defaults-note">{createWizardCopy.defaultsNote}</p>
      <div className="field">
        <label htmlFor="tournament-legs">Ruedas (veces que se enfrentan entre sí)</label>
        <input
          id="tournament-legs"
          type="number"
          min="1"
          max={MAX_TOURNAMENT_LEGS}
          step="1"
          value={legs}
          aria-invalid={Boolean(validationErrors.legs)}
          aria-describedby={validationErrors.legs ? "legs-error legs-help" : "legs-help"}
          onChange={(event) => setLegs(Number(event.target.value))}
          required
        />
        <span className="field-help" id="legs-help">{createWizardCopy.legsHelp}</span>
        {validationErrors.legs && (
          <span className="field-error" id="legs-error" role="alert">
            {validationErrors.legs}
          </span>
        )}
      </div>
      <fieldset className="points-system">
        <legend>Puntos por resultado</legend>
        <p className="field-help">{createWizardCopy.pointsHelp}</p>
        {([
          ["win", "Victoria"],
          ["draw", "Empate"],
          ["loss", "Derrota"],
        ] as const).map(([key, label]) => (
          <label className="points-system-field" key={key}>
            <span>{label}</span>
            <input
              type="number"
              min="0"
              step="1"
              value={pointsSystem[key]}
              onChange={(event) => setPointsSystem((current) => ({
                ...current,
                [key]: Number(event.target.value),
              }))}
              aria-label={`Puntos por ${label.toLocaleLowerCase("es")}`}
            />
          </label>
        ))}
        {validationErrors.pointsSystem && (
          <p className="field-error" role="alert">{validationErrors.pointsSystem}</p>
        )}
      </fieldset>
      <div className="tie-breakers">
        <div className="tie-breaker-title">
          <span>Orden de desempate</span>
          <span className="muted">Después de los puntos</span>
        </div>
        <p className="field-help">{createWizardCopy.tieBreakersHelp}</p>
        {tieBreakers.map((tieBreaker, index) => (
          <div className="tie-breaker-row" key={index}>
            <span className="tie-breaker-number">{index + 1}</span>
            <select
              aria-label={`Criterio de desempate ${index + 1}`}
              value={tieBreaker}
              onChange={(event) => updateTieBreaker(index, event.target.value as TieBreaker)}
            >
              {setupTieBreakerOptions.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                  disabled={tieBreakers.some((selected, selectedIndex) =>
                    selected === option.value && selectedIndex !== index,
                  )}
                >
                  {option.label}
                </option>
              ))}
            </select>
            <button
              className="remove-button"
              type="button"
              aria-label={`Quitar criterio de desempate ${index + 1}`}
              disabled={tieBreakers.length <= 1}
              onClick={() => setTieBreakers((current) => current.filter((_, i) => i !== index))}
            >
              ×
            </button>
          </div>
        ))}
        {validationErrors.tieBreakers && (
          <p className="field-error" role="alert">{validationErrors.tieBreakers}</p>
        )}
        <button
          className="text-button add-rule"
          type="button"
          disabled={tieBreakers.length >= setupTieBreakerOptions.length}
          onClick={() => {
            const nextOption = setupTieBreakerOptions.find((option) => !tieBreakers.includes(option.value));
            if (nextOption) setTieBreakers((current) => [...current, nextOption.value]);
          }}
        >
          + Agregar criterio
        </button>
      </div>
      <button className="text-button" type="button" onClick={draft.resetFormat}>
        {createWizardCopy.resetDefaults}
      </button>
    </div>
  );
}
