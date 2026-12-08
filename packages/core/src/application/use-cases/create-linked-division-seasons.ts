import { DomainError } from "../../domain/domain-error.js";
import type { Tournament } from "../../domain/entities/tournament";
import type { Team } from "../../domain/entities/team";
import type { TournamentRepository } from "../ports/tournament-repository";
import { getDivisionTransition, type DivisionTransition } from "../../domain/services/division-season-transition";
import { divisionCycleOfLower, divisionCycleOfUpper, type DivisionCycleProfile, type DivisionRole, type DivisionSeasonContext } from "../../domain/services/division-cycles";
import type { RivalryPair } from "../../domain/services/argentina-league-format";
import { validateTournamentIntegrity } from "../../domain/services/tournament-integrity";
import { normalizeTeamName } from "../../domain/services/team-name";
import { createActivityEvent } from "../services/activity-log";
import { regularRounds, withGeneratedCalendar } from "./generate-season-calendar";

interface LinkedSeasonOptions {
  readonly simulated?: boolean;
  /** «Clásicos» of the next Liga Profesional, by club name; absent, the suggestion of the country profile. */
  readonly rivalries?: readonly RivalryPair[];
}

/** Creates both divisions of the next season with the computed movements; each country profile decides calendar and rules. */
export function createLinkedDivisionSeasons(upper: Tournament, lower: Tournament,
  incoming: readonly Team[], sourceUrl: string, repository: TournamentRepository,
  createId: () => string = () => crypto.randomUUID(), now: () => Date = () => new Date(),
  options: LinkedSeasonOptions = {}): readonly Tournament[] {
  const stored = repository.findAll();
  const currentUpper = stored.find(item => item.id === upper.id);
  const currentLower = stored.find(item => item.id === lower.id);
  if (JSON.stringify(currentUpper) !== JSON.stringify(upper) || JSON.stringify(currentLower) !== JSON.stringify(lower))
    throw new DomainError("Los torneos cambiaron; vuelve a revisar los movimientos antes de crear temporadas.");
  const profile = divisionCycleOfLower(lower);
  const transition = getDivisionTransition(upper, lower, stored);
  if (transition.pending.length || !profile) throw new DomainError(transition.pending.join(" "));
  if (incoming.length !== transition.lowerRelegated.length)
    throw new DomainError(`Registra los ${transition.lowerRelegated.length} ascendidos desde las categorías inferiores.`);
  const url = sourceReference(sourceUrl, options);
  // In the transition's order: each club that comes up takes the place of the relegated club in the same position.
  const up = transition.promoted.flatMap(id => lower.teams.filter(team => team.id === id));
  const down = transition.upperRelegated.flatMap(id => upper.teams.filter(team => team.id === id));
  const upperTeams = [...upper.teams.filter(team => !transition.upperRelegated.includes(team.id)), ...up];
  const lowerTeams = [...lower.teams.filter(team => !transition.promoted.includes(team.id)
    && !transition.lowerRelegated.includes(team.id)), ...down, ...incoming];
  const plan = seasonFactory(profile, [upper, lower], stored, url, createId, now, {
    relegated: down.map(team => team.name), promoted: up.map(team => team.name),
    ...(options.rivalries ? { rivalries: options.rivalries } : {}) });
  const next = [plan.create(upper, "upper", upperTeams), plan.create(lower, "lower", lowerTeams)];
  const identities = next.flatMap(item => item.teams.map(team => normalizeTeamName(team.averageIdentity ?? team.name)));
  if (new Set(identities).size !== identities.length) throw new DomainError("Un club no puede participar en ambas divisiones de la nueva temporada.");
  plan.save(repository, next, `Se planificaron ambas divisiones para ${plan.season}, conservando las temporadas anteriores.`,
    { upperId: upper.id, lowerId: lower.id }, transition);
  return next;
}

/**
 * Primera only, where its profile allows it (Série A without Série B): the relegated clubs leave and the
 * clubs that come up from the second division are the ones the user writes.
 */
export function createUpperDivisionSeason(upper: Tournament, incoming: readonly Team[], sourceUrl: string,
  repository: TournamentRepository, createId: () => string = () => crypto.randomUUID(), now: () => Date = () => new Date(),
  options: LinkedSeasonOptions = {}): Tournament {
  const stored = repository.findAll();
  if (JSON.stringify(stored.find(item => item.id === upper.id)) !== JSON.stringify(upper))
    throw new DomainError("El torneo cambió; vuelve a revisar los movimientos antes de crear la temporada.");
  const profile = divisionCycleOfUpper(upper);
  if (!profile?.upperOnly) throw new DomainError("Esta competición necesita su segunda división para planificar la próxima temporada.");
  const transition = profile.upperOnly.transition(upper, stored);
  if (transition.pending.length) throw new DomainError(transition.pending.join(" "));
  const required = profile.upperOnly.promotedCount;
  if (incoming.length !== required) throw new DomainError(`Registra los ${required} clubes que ascienden desde la segunda división.`);
  const url = sourceReference(sourceUrl, options);
  const teams = [...upper.teams.filter(team => !transition.upperRelegated.includes(team.id)), ...incoming];
  const plan = seasonFactory(profile, [upper], stored, url, createId, now, {
    relegated: upper.teams.filter(team => transition.upperRelegated.includes(team.id))
      .sort((a, b) => transition.upperRelegated.indexOf(a.id) - transition.upperRelegated.indexOf(b.id)).map(team => team.name),
    promoted: incoming.map(team => team.name), ...(options.rivalries ? { rivalries: options.rivalries } : {}) }, "clubes que ascienden");
  const next = plan.create(upper, "upper", teams);
  plan.save(repository, [next], `Se planificó ${next.name}, conservando la temporada anterior.`, { upperId: upper.id },
    { ...transition, promoted: incoming.map(team => team.name) });
  return next;
}

// A simulated scenario (confirmed simulated closures) may omit the external reference of user-provided clubs.
function sourceReference(sourceUrl: string, options: LinkedSeasonOptions): URL | undefined {
  if (!sourceUrl.trim() && options.simulated) return undefined;
  let url: URL;
  try { url = new URL(sourceUrl); } catch { throw new DomainError("Registra la fuente de los ascendidos desde categorías inferiores."); }
  if (url.protocol !== "https:") throw new DomainError("La fuente debe usar HTTPS.");
  return url;
}

function seasonFactory(profile: DivisionCycleProfile, sources: readonly Tournament[], stored: readonly Tournament[],
  url: URL | undefined, createId: () => string, now: () => Date, context: DivisionSeasonContext,
  incomingLabel = "ascendidos inferiores") {
  const season = sources[0].season! + 1;
  const ids = new Set(stored.flatMap(item => [item.id, ...item.teams.map(team => team.id),
    ...item.matchdays.flatMap(day => day.fixtures.map(fixture => fixture.id))]));
  const uniqueId = () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const id = createId(); if (id.trim() && !ids.has(id)) { ids.add(id); return id; }
    }
    throw new DomainError("No se pudo crear un identificador único.");
  };
  const reference = url ? `${capitalize(incomingLabel)} registrados por el usuario: ${url.href}`
    : `Escenario simulado: ${incomingLabel} aportados por el usuario, sin referencia externa.`;
  const create = (source: Tournament, role: DivisionRole, teams: readonly Team[]): Tournament => {
    const competitionId = source.competitionId ?? source.id.replace(/-\d{4}$/, "");
    if (stored.some(item => item.competitionId === competitionId && item.season === season))
      throw new DomainError(`Ya existe una temporada ${season} de esta competición.`);
    const names = teams.map(team => normalizeTeamName(team.name));
    if (new Set(names).size !== teams.length || names.some(name => !name))
      throw new DomainError("Los participantes de la nueva temporada contienen nombres vacíos o duplicados.");
    const blueprint = profile.nextSeason(source, role, season, regularRounds(source), context);
    const next: Tournament = {
      id: uniqueId(), competitionId, season, name: `${source.name.replace(/\s+\d{4}$/, "")} ${season}`,
      teams: teams.map(({ groupName: _group, competitionNumber: _number, ...team }) => ({ ...team, id: uniqueId() })),
      seasonPreparation: { schemaVersion: 1, sourceTournamentIds: sources.map(item => item.id), plannedParticipants: teams.map(team => team.name), calendarReviews: [] },
      legs: 1, tieBreakers: blueprint.tieBreakers ? [...blueprint.tieBreakers] : [], matchdays: [], createdAt: now().toISOString(),
      format: "staged", competitionType: "league", importCoverage: "unknown",
      ...(blueprint.placementRules ? { placementRules: blueprint.placementRules } : {}),
      rulesNote: `Planificación local: participantes actualizados desde ${source.name}. ${blueprint.note} ${reference}`,
      competitionRules: blueprint.competitionRules ?? { season, verification: { standings: "pending", placements: "pending" },
        standingsNote: "Reglamento y calendario pendientes de verificar para la nueva temporada.",
        placementsNote: `No se heredan automáticamente ascensos ni descensos de ${season - 1}.` },
    };
    const issues = validateTournamentIntegrity(next);
    if (issues.length) throw new DomainError(issues[0]);
    if (blueprint.rounds) return withGeneratedCalendar(next, blueprint.rounds, uniqueId);
    if (!blueprint.calendar) return next;
    const scheduled = blueprint.calendar(next, uniqueId);
    const calendarIssues = validateTournamentIntegrity(scheduled);
    if (calendarIssues.length) throw new DomainError(calendarIssues[0]);
    return scheduled;
  };
  const save = (repository: TournamentRepository, next: readonly Tournament[], summary: string,
    before: Record<string, string>, transition: DivisionTransition | (Omit<DivisionTransition, "promoted"> & { promoted: readonly string[] })) => {
    if (!repository.saveManyWithActivity) throw new DomainError("El repositorio no permite guardar las temporadas con historial coordinado.");
    const generated = next.filter(item => item.calendarProvenance === "local-generated");
    repository.saveManyWithActivity(next, createActivityEvent(next[0], {
      action: "season-created", entityType: "season", summary,
      before, after: { tournamentIds: next.map(item => item.id), ...transition,
        ...(generated.length ? { calendar: { provenance: "local-generated", matchdays: next.map(item => item.matchdays.length),
          fixtures: next.map(item => item.matchdays.reduce((count, day) => count + day.fixtures.length, 0)) } } : {}) },
    }, now));
  };
  return { season, create, save };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
