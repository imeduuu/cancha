import { DomainError } from "../../domain/domain-error.js";
import type { Tournament } from "../../domain/entities/tournament";
import type { Team } from "../../domain/entities/team";
import type { ContinentalCup, ContinentalEntry, ContinentalPlan } from "../../domain/entities/continental-plan";
import type { ContinentalSlot, ContinentalSlotOrigin, TeamContinentalSlot } from "../../domain/entities/continental-slot-regulation";
import type { TournamentRepository } from "../ports/tournament-repository";
import { canonical, isHttpsReference } from "../../domain/services/continental-plan";
import { normalizeTeamName, cleanTeamName } from "../../domain/services/team-name";
import { validateTournamentIntegrity } from "../../domain/services/tournament-integrity";
import { competitionIdentity } from "../services/competition-center";
import { createActivityEvent, saveWithActivity } from "../services/activity-log";
import { continentalSourceSnapshot, sourceScenario } from "../services/continental-projection";
import { projectContinentalSlots, type ContinentalSlotProjection } from "../services/continental-slot-inputs";
import { evaluateSeasonClosure } from "../services/season-closure";

const cupNames: Record<ContinentalCup, string> = { libertadores: "Copa Libertadores", sudamericana: "Copa Sudamericana" };
/** Placeholder team name: «Por definir · <short label>». Team names allow 40 characters; the sheet keeps it short. */
export const placeholderName = (slot: Pick<ContinentalSlot, "label" | "shortLabel">) => {
  const name = `Por definir · ${slot.shortLabel ?? slot.label}`;
  if (name.length > 40) throw new DomainError(`El cupo ${slot.label} necesita una etiqueta corta para su marcador.`);
  return name;
};

export interface ContinentalSlotEditionInput {
  readonly cup: ContinentalCup;
  readonly edition: number;
  readonly universeId: string | null;
}

export interface ContinentalSlotRow {
  readonly slot: ContinentalSlot;
  readonly status: "verified" | "provisional" | "pending";
  readonly reasons: readonly string[];
  readonly reassigned: boolean;
  readonly club?: { readonly key: string; readonly name: string; readonly origin: ContinentalSlotOrigin };
}

export interface ContinentalSlotEditionReview {
  readonly input: ContinentalSlotEditionInput;
  readonly rows: readonly ContinentalSlotRow[];
  readonly counts: { readonly verified: number; readonly provisional: number; readonly pending: number };
  /** Visible warnings: provisional slots are accepted, but must be acknowledged. */
  readonly warnings: readonly string[];
  /** Why a country's inputs could not be read, by country. */
  readonly reasons: readonly string[];
  readonly sourceIds: readonly string[];
}

const reviews = new WeakMap<object, string>();

function project(input: ContinentalSlotEditionInput, repository: TournamentRepository) {
  const tournaments = repository.findAll(), activity = repository.findActivity?.() ?? [];
  const projection = projectContinentalSlots(input.edition, tournaments,
    { requireClosure: { evaluate: league => evaluateSeasonClosure(league, tournaments, activity, input.universeId) } });
  if (!projection) throw new DomainError(`No hay una ficha de cupos registrada para la edición ${input.edition}.`);
  return { tournaments, activity, projection };
}

/** The appearance a slot holder came from: the first source of its country (league before cups). */
function originOf(projection: ContinentalSlotProjection, slot: ContinentalSlot, key: string): ContinentalSlotOrigin | undefined {
  const club = projection.clubs.get(key);
  const scope = slot.country === "conmebol" ? "defending" : slot.country;
  const sources = scope in projection.sources ? projection.sources[scope as keyof typeof projection.sources] : [];
  for (const id of sources) {
    const found = club?.occurrences.find(o => o.tournamentId === id);
    if (found) return found;
  }
  return club?.occurrences[0];
}

function rowsOf(projection: ContinentalSlotProjection, cup: ContinentalCup): ContinentalSlotRow[] {
  return projection.allocation[cup].map(a => {
    const origin = a.club ? originOf(projection, a.slot, a.club) : undefined;
    const club = a.club && origin && a.status !== "pending"
      ? { key: a.club, name: projection.clubs.get(a.club)?.name ?? a.club, origin } : undefined;
    return { slot: a.slot, status: club ? a.status : "pending", reasons: a.reasons, reassigned: !!a.reassigned, ...(club ? { club } : {}) };
  });
}

/** Read-only review of a new continental edition built from the slot sheet and the confirmed 2026 closures. */
export function reviewContinentalSlotEdition(input: ContinentalSlotEditionInput, repository: TournamentRepository): ContinentalSlotEditionReview {
  if (input.cup !== "libertadores" && input.cup !== "sudamericana") throw new DomainError("Copa continental desconocida.");
  const { tournaments, projection } = project(input, repository);
  if (tournaments.some(t => competitionIdentity(t) === `conmebol-${input.cup}` && t.season === input.edition))
    throw new DomainError(`Ya existe la ${cupNames[input.cup]} ${input.edition}. Ábrela para asignar sus cupos por definir.`);
  // A Chile 4 match recorded by hand is provisional, as in the edition where it was recorded.
  const recorded = recordedChile4Slot(input.edition, tournaments);
  const rows = rowsOf(projection, input.cup).map(row => recorded && row.club && row.slot.id.endsWith("-chile-4") ? { ...row, status: "provisional" as const } : row);
  const counts = {
    verified: rows.filter(r => r.status === "verified").length,
    provisional: rows.filter(r => r.status === "provisional").length,
    pending: rows.filter(r => r.status === "pending").length,
  };
  if (!counts.verified && !counts.provisional)
    throw new DomainError("Ningún cupo tiene un club asignado. Confirma el cierre 2026 de la liga de Chile, Argentina o Brasil.");
  const warnings = [
    ...(counts.provisional ? [`${counts.provisional} cupo${counts.provisional === 1 ? "" : "s"} con datos provisionales: el reglamento o la vía no están confirmados.`] : []),
    ...(counts.pending ? [`${counts.pending} cupo${counts.pending === 1 ? "" : "s"} quedan «Por definir»: podrás asignarlos a mano en la edición.`] : []),
  ];
  const reasons = (["chile", "argentina", "brasil", "defending"] as const).flatMap(scope => projection.reasons[scope]);
  const sourceIds = [...new Set(Object.values(projection.sources).flat())];
  const review: ContinentalSlotEditionReview = { input: { ...input }, rows, counts, warnings, reasons: [...new Set(reasons)], sourceIds };
  reviews.set(review, canonical(review));
  return review;
}

/** Creates the edition: one participant per slot, «Por definir» placeholders included. */
export function confirmContinentalSlotEdition(review: ContinentalSlotEditionReview, repository: TournamentRepository, confirmed: boolean,
  createId: () => string = () => crypto.randomUUID(), now: () => Date = () => new Date()): Tournament {
  if (!confirmed || reviews.get(review) !== canonical(review)) throw new DomainError("Revisa y confirma expresamente los cupos sin modificar la revisión.");
  const current = reviewContinentalSlotEdition(review.input, repository);
  if (canonical(current) !== canonical(review)) throw new DomainError("Los cierres o las temporadas de origen cambiaron. Revisa nuevamente los cupos.");
  const tournaments = repository.findAll(), activity = repository.findActivity?.() ?? [];
  const used = new Set(tournaments.flatMap(t => [t.id, ...t.teams.map(team => team.id), ...(t.continentalPlans?.map(p => p.id) ?? [])]));
  const unique = () => {
    for (let i = 0; i < 100; i++) { const id = createId(); if (id.trim() && !used.has(id)) { used.add(id); return id; } }
    throw new DomainError("No se pudo generar un identificador único.");
  };
  const at = now().toISOString(), { cup, edition } = current.input;
  // Chile 4 filled from a match recorded in another edition of the same year: keep its record, so both editions stay in step.
  const recorded = recordedChile4Slot(edition, tournaments);
  const teams: Team[] = current.rows.map(row => {
    const base = { slotId: row.slot.id, label: row.slot.label, country: row.slot.country, ...(row.slot.phase ? { phase: row.slot.phase } : {}) };
    if (!row.club) return { id: unique(), name: placeholderName(row.slot), continentalSlot: { ...base, status: "pending" } };
    const originTeam = tournaments.find(t => t.id === row.club!.origin.tournamentId)?.teams.find(t => t.id === row.club!.origin.teamId);
    const match = row.slot.id.endsWith("-chile-4") && recorded ? { manual: recorded.manual, match: recorded.match } : {};
    return { id: unique(), name: row.club.name, ...(originTeam?.averageIdentity ? { averageIdentity: originTeam.averageIdentity } : {}),
      continentalSlot: { ...base, status: row.status, origin: row.club.origin, ...match } };
  });
  const entries: ContinentalEntry[] = current.rows.flatMap((row, index) => {
    if (!row.club) return [];
    const origin = tournaments.find(t => t.id === row.club!.origin.tournamentId)!;
    const team = teams[index];
    return [{ sourceTournamentId: origin.id, originTournamentId: origin.id, sourceTournamentName: origin.name, originTournamentName: origin.name,
      ...(origin.competitionId ? { sourceCompetitionId: origin.competitionId } : {}), sourceSeason: origin.season ?? 0,
      sourceTeamId: row.club!.origin.teamId, teamName: row.club!.name, clubIdentity: normalizeTeamName(team.averageIdentity ?? team.name),
      destination: `conmebol-${cup}`, status: row.status === "verified" ? "confirmed" : "provisional",
      scenario: sourceScenario(origin, activity), targetTeamId: team.id }];
  });
  const projection = projectContinentalSlots(edition, tournaments)!;
  const sourceTournamentIds = [...new Set(entries.map(e => e.sourceTournamentId))];
  const dependencyIds = [...new Set([...sourceTournamentIds, ...current.sourceIds])];
  const plan: ContinentalPlan = { schemaVersion: 1, id: unique(), at, cup, edition, qualifyingSeason: projection.regulation.qualifyingSeason,
    sourceTournamentIds, dependencies: dependencyIds.map(tournamentId => ({ tournamentId, snapshot: continentalSourceSnapshot(tournamentId, tournaments, activity) })),
    entries, pendingReasons: [...current.reasons, ...current.rows.filter(r => r.status === "pending").map(r => `${r.slot.label}: ${r.reasons.join(" ")}`)],
    sourceUrl: projection.regulation.distributionEvidence!.url,
    note: `Preparada desde la ficha de cupos ${edition}: reparto por reglamento nacional. Verificados ${current.counts.verified}, provisionales ${current.counts.provisional}, por definir ${current.counts.pending}.`,
    mode: "incorporated" };
  const next: Tournament = {
    id: unique(), competitionId: `conmebol-${cup}`, name: `${cupNames[cup]} ${edition}`, season: edition, createdAt: at, teams,
    legs: 1, tieBreakers: [], matchdays: [], format: "staged", competitionType: "cup", importCoverage: "unknown", continentalPlans: [plan],
    rulesNote: "Participantes según la ficha de cupos y los cierres 2026 confirmados. Los cupos «Por definir» se asignan a mano. Calendario, fases y reglamento de la edición pendientes.",
    competitionRules: { season: edition, verification: { standings: "pending", placements: "pending" } },
  };
  const issues = validateTournamentIntegrity(next); if (issues.length) throw new DomainError(issues[0]);
  saveWithActivity(repository, next, createActivityEvent(next, { action: "season-created", entityType: "season",
    summary: `Se preparó la ${cupNames[cup]} ${edition} desde la ficha de cupos: ${current.counts.verified + current.counts.provisional} clubes asignados y ${current.counts.pending} cupos por definir.`,
    after: { continentalPlan: plan }, note: plan.note }, now));
  reviews.delete(review);
  return next;
}

/** The Chile 4 slot where the single match was recorded by hand, in any prepared edition of that year. */
function recordedChile4Slot(edition: number, tournaments: readonly Tournament[]) {
  for (const t of tournaments) {
    if (t.season !== edition || !["conmebol-libertadores", "conmebol-sudamericana"].includes(competitionIdentity(t))) continue;
    const slot = t.teams.find(team => team.continentalSlot?.slotId.endsWith("-chile-4"))?.continentalSlot;
    if (slot?.match && slot.manual) return { manual: slot.manual, match: slot.match };
  }
  return undefined;
}

export interface ManualSlotInput {
  readonly tournamentId: string;
  readonly slotId: string;
  readonly teamName: string;
  readonly note: string;
  readonly sourceUrl?: string;
  readonly universeId: string | null;
}

function editionSlot(repository: TournamentRepository, tournamentId: string, slotId: string) {
  const t = repository.findAll().find(x => x.id === tournamentId);
  if (!t || !competitionIdentity(t).startsWith("conmebol-")) throw new DomainError("La edición continental no está disponible en el universo activo.");
  const team = t.teams.find(x => x.continentalSlot?.slotId === slotId);
  if (!team?.continentalSlot) throw new DomainError("El cupo no existe en esta edición.");
  return { t, team, slot: team.continentalSlot };
}

function manualRecord(note: string, sourceUrl: string | undefined, now: () => Date): NonNullable<TeamContinentalSlot["manual"]> {
  if (!note.trim()) throw new DomainError("Escribe una nota que explique de dónde sale la asignación.");
  const url = sourceUrl?.trim();
  if (url && !isHttpsReference(url)) throw new DomainError("La referencia debe ser una dirección HTTPS.");
  return { note: note.trim(), ...(url ? { sourceUrl: url } : {}), at: now().toISOString() };
}

function chile4Contenders(repository: TournamentRepository, edition: number, universeId: string | null) {
  const { projection } = project({ cup: "libertadores", edition, universeId }, repository);
  const lib = projection.allocation.libertadores.find(a => a.slot.id === "libertadores-chile-4");
  return { projection, contenders: lib?.contenders };
}

/** Assigns a «Por definir» slot (or corrects a manual one) by hand, with a note and an optional HTTPS reference. */
export function assignContinentalSlot(input: ManualSlotInput, repository: TournamentRepository, now: () => Date = () => new Date()): Tournament {
  const { t, team, slot } = editionSlot(repository, input.tournamentId, input.slotId);
  if (slot.status !== "pending" && !slot.manual)
    throw new DomainError("Este cupo sale del reglamento y de las temporadas guardadas: para cambiarlo, corrige la temporada de origen.");
  if (slot.slotId.endsWith("-chile-4") && chile4Contenders(repository, t.season ?? 0, input.universeId).contenders)
    throw new DomainError("Chile 4 sale del partido único entre dos clubes ya conocidos: registra ese partido.");
  const name = cleanTeamName(input.teamName);
  if (!name) throw new DomainError("Escribe el nombre del club.");
  if (normalizeTeamName(name).startsWith(normalizeTeamName("Por definir")))
    throw new DomainError("Escribe el nombre del club, no «Por definir».");
  if (t.teams.some(x => x.id !== team.id && normalizeTeamName(x.name) === normalizeTeamName(name)))
    throw new DomainError("Ese club ya tiene otro cupo en esta edición.");
  const { origin: _origin, match: _match, ...rest } = slot;
  const nextSlot: TeamContinentalSlot = { ...rest, status: "provisional", manual: manualRecord(input.note, input.sourceUrl, now) };
  const next: Tournament = { ...t, teams: t.teams.map(x => x.id === team.id ? { id: x.id, name, ...(x.groupName ? { groupName: x.groupName } : {}), continentalSlot: nextSlot } : x) };
  const issues = validateTournamentIntegrity(next); if (issues.length) throw new DomainError(issues[0]);
  saveWithActivity(repository, next, createActivityEvent(next, { action: "roster-updated", entityType: "tournament", entityId: slot.slotId,
    summary: `Se asignó a mano el cupo ${slot.label}: ${name}.`, before: { name: team.name, continentalSlot: slot },
    after: { name, continentalSlot: nextSlot }, note: nextSlot.manual!.note }, now));
  return next;
}

export interface Chile4MatchInput {
  /** The Libertadores (or Sudamericana) edition holding the Chile 4 slot. */
  readonly tournamentId: string;
  /** Club key of the winner, one of the two contenders of the review. */
  readonly winnerKey: string;
  readonly note: string;
  readonly sourceUrl?: string;
  readonly universeId: string | null;
}

/** The two clubs of the Chile 4 match (bases ANFP art. 85.4), once the allocation knows them. */
export function chile4MatchContenders(edition: number, universeId: string | null, repository: TournamentRepository) {
  const { projection, contenders } = chile4Contenders(repository, edition, universeId);
  return contenders?.map(key => ({ key, name: projection.clubs.get(key)?.name ?? key }));
}

/**
 * Records the single Chile 4 match by hand: the winner takes Chile 4 of the Libertadores, the loser Chile 4 of the
 * Sudamericana. Updates every prepared edition of that year; the result also feeds later allocations.
 */
export function recordChile4Match(input: Chile4MatchInput, repository: TournamentRepository, now: () => Date = () => new Date()): readonly Tournament[] {
  const target = repository.findAll().find(x => x.id === input.tournamentId);
  if (!target || !competitionIdentity(target).startsWith("conmebol-") || target.season === undefined)
    throw new DomainError("La edición continental no está disponible en el universo activo.");
  const { projection, contenders } = chile4Contenders(repository, target.season, input.universeId);
  if (!contenders) throw new DomainError("Todavía no se sabe quiénes juegan por Chile 4: confirma el cierre 2026 de la Liga de Primera y sus copas.");
  if (!contenders.includes(input.winnerKey)) throw new DomainError("El ganador debe ser uno de los dos clubes del partido por Chile 4.");
  const loserKey = contenders.find(k => k !== input.winnerKey)!;
  const origin = (key: string) => {
    const club = projection.clubs.get(key);
    const found = projection.sources.chile.map(id => club?.occurrences.find(o => o.tournamentId === id)).find(Boolean) ?? club?.occurrences[0];
    if (!club || !found) throw new DomainError("No se encontró el club en las temporadas de Chile.");
    return { club, origin: found };
  };
  const winner = origin(input.winnerKey), loser = origin(loserKey);
  const manual = manualRecord(input.note, input.sourceUrl, now);
  const match = { winner: winner.origin, loser: loser.origin };
  const editions = repository.findAll().filter(t => t.season === target.season
    && ["conmebol-libertadores", "conmebol-sudamericana"].includes(competitionIdentity(t))
    && t.teams.some(team => team.continentalSlot?.slotId.endsWith("-chile-4")));
  const updated = editions.map(t => {
    const team = t.teams.find(x => x.continentalSlot?.slotId.endsWith("-chile-4"))!;
    const slot = team.continentalSlot!;
    if (slot.status !== "pending" && !slot.manual) throw new DomainError(`Chile 4 de ${t.name} ya sale del reglamento; no se reemplaza a mano.`);
    const holder = slot.slotId.startsWith("libertadores") ? winner : loser;
    if (t.teams.some(x => x.id !== team.id && normalizeTeamName(x.name) === normalizeTeamName(holder.club.name)))
      throw new DomainError(`${holder.club.name} ya tiene otro cupo en ${t.name}.`);
    const nextSlot: TeamContinentalSlot = { slotId: slot.slotId, label: slot.label, country: slot.country, ...(slot.phase ? { phase: slot.phase } : {}),
      status: "provisional", origin: holder.origin, manual, match };
    const originTeam = repository.findAll().find(x => x.id === holder.origin.tournamentId)?.teams.find(x => x.id === holder.origin.teamId);
    const next: Tournament = { ...t, teams: t.teams.map(x => x.id === team.id ? { id: x.id, name: holder.club.name,
      ...(originTeam?.averageIdentity ? { averageIdentity: originTeam.averageIdentity } : {}),
      ...(x.groupName ? { groupName: x.groupName } : {}), continentalSlot: nextSlot } : x) };
    const issues = validateTournamentIntegrity(next); if (issues.length) throw new DomainError(issues[0]);
    return next;
  });
  if (!updated.length) throw new DomainError("No hay una edición con el cupo Chile 4.");
  const event = createActivityEvent(target, { action: "roster-updated", entityType: "tournament", entityId: "chile-4",
    summary: `Se registró el partido por Chile 4: ${winner.club.name} va a la Libertadores y ${loser.club.name} a la Sudamericana.`,
    after: { chile4: { winner: winner.club.name, loser: loser.club.name, match } }, note: manual.note }, now);
  if (updated.length === 1) saveWithActivity(repository, updated[0], event);
  else {
    if (!repository.saveManyWithActivity) throw new DomainError("El almacenamiento no permite guardar varias ediciones juntas.");
    repository.saveManyWithActivity(updated, event);
  }
  return updated;
}
