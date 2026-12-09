import { DomainError } from "../../domain/domain-error.js";
import type { Tournament } from "../../domain/entities/tournament";
import type { OfficialReference, OfficialResolution } from "../../domain/entities/official-resolution";
import type { TournamentRepository } from "../ports/tournament-repository";
import { currentResolution } from "../../domain/services/official-resolution-core";
import { isOfficialResolution } from "../../domain/services/official-resolution-validation";
import { lpfRelegationContext } from "../../domain/services/lpf-relegation-resolution";
import { validateTournamentIntegrity } from "../../domain/services/tournament-integrity";
import { createActivityEvent, saveWithActivity } from "../services/activity-log";

export interface RecordLpfRelegationsInput {
  /** Club relegated by the worst average (art. 93 Estatuto AFA). */
  readonly byAverage: string;
  /** Club relegated as last of the annual table (without the previous one). */
  readonly byAnnualTable: string;
  /** AFA or Liga Profesional document (HTTPS on afa.com.ar or ligaprofesional.ar). */
  readonly source: OfficialReference;
  /** The user checked the clubs against the document. */
  readonly verifiedByUser: boolean;
}

/**
 * Records the two Liga Profesional relegations of a season as the AFA/LPF published them, for when the app
 * cannot compute the averages (missing previous seasons). The record is invalidated if the regular phase changes.
 */
export function recordLpfRelegations(tournamentId: string, input: RecordLpfRelegationsInput, repository: TournamentRepository,
  now: () => Date = () => new Date(), createId: () => string = () => crypto.randomUUID()): Tournament {
  const tournament = repository.findAll().find(item => item.id === tournamentId);
  if (!tournament) throw new DomainError("No se encontró la temporada de la Liga Profesional.");
  const context = lpfRelegationContext(tournament);
  if (!context) throw new DomainError("Los descensos oficiales se registran en la Liga Profesional con toda su fase regular jugada.");
  if (!input.verifiedByUser) throw new DomainError("Confirma que los clubes coinciden con el documento oficial antes de registrarlos.");
  const ids = [input.byAverage, input.byAnnualTable];
  if (ids.some(id => !tournament.teams.some(team => team.id === id))) throw new DomainError("Elige dos clubes de esta temporada.");
  if (input.byAverage === input.byAnnualTable) throw new DomainError("Elige dos clubes distintos: uno por promedios y otro por la tabla anual.");
  const id = createId();
  if (!id.trim() || tournament.officialResolutions?.some(record => record.id === id)) throw new DomainError("El identificador de resolución no es único.");
  const source = { url: input.source.url.trim(), reference: input.source.reference.trim() };
  const resolution: OfficialResolution = {
    schemaVersion: 1, id, scope: "lpf-relegations", key: context.key, participantIds: [...context.participantIds],
    participantNames: context.participantIds.map(teamId => ({ teamId, name: tournament.teams.find(team => team.id === teamId)!.name })),
    dependencySnapshot: context.dependencySnapshot, verification: "verified", source, recordedAt: now().toISOString(),
    orderedTeamIds: ids,
  };
  if (!isOfficialResolution(resolution))
    throw new DomainError("Revisa la referencia: debe ser un documento HTTPS de afa.com.ar o ligaprofesional.ar con una descripción.");
  const previous = currentResolution(tournament, context);
  const next: Tournament = { ...tournament, officialResolutions: [...(tournament.officialResolutions ?? [])
    .map(record => record.id === previous?.id ? { ...record, supersededBy: id } : record), resolution] };
  const issues = validateTournamentIntegrity(next);
  if (issues.length) throw new DomainError(issues[0]);
  const name = (teamId: string) => tournament.teams.find(team => team.id === teamId)!.name;
  saveWithActivity(repository, next, createActivityEvent(tournament, {
    action: "official-resolution-recorded", entityType: "tournament", entityId: id,
    summary: `Se registraron los descensos oficiales ${tournament.season}: ${name(input.byAverage)} (promedios) y ${name(input.byAnnualTable)} (tabla anual).`,
    before: previous ?? null, after: resolution,
  }, now));
  return next;
}
