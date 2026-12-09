import type { Tournament } from "../../domain/entities/tournament";
import type { ActivityEvent } from "../../domain/entities/activity-event";
import type { ContinentalEntry } from "../../domain/entities/continental-plan";
import type { ContinentalSlot } from "../../domain/entities/continental-slot-regulation";
import type { InternationalQualification, QualificationStatus } from "../../domain/services/international-qualification";
import type { SlotAssignmentStatus } from "../../domain/services/continental-slot-allocation";
import { continentalSlotRegulationFor } from "../../domain/services/continental-slot-regulations";
import { normalizeTeamName } from "../../domain/services/team-name";
import { competitionIdentity } from "./competition-center";
import { nationalContinentalProjection, sourceScenario } from "./continental-projection";
import { continentalSourceCompetitions, projectContinentalSlots, type ContinentalSourceCountry } from "./continental-slot-inputs";

export type NationalQualification = ReturnType<typeof nationalContinentalProjection>;

const statusOf: Record<SlotAssignmentStatus, QualificationStatus> = { verified: "confirmed", provisional: "provisional", pending: "pending" };

/** «libertadores» for the group stage, «libertadores-qualifying» for any earlier phase. */
function destinationOf(slot: ContinentalSlot): string {
  return slot.cup === "sudamericana" ? "sudamericana" : !slot.phase || slot.phase === "groups" ? "libertadores" : "libertadores-qualifying";
}

/** The country whose slot sheet this league feeds, when one is registered for the next edition. */
export function slotSheetCountry(source: Tournament): ContinentalSourceCountry | undefined {
  if (source.season === undefined || continentalSlotRegulationFor(source.season + 1)?.qualifyingSeason !== source.season) return undefined;
  const identity = competitionIdentity(source);
  return (Object.keys(continentalSourceCompetitions) as (keyof typeof continentalSourceCompetitions)[])
    .find((country): country is ContinentalSourceCountry => country !== "defending" && continentalSourceCompetitions[country].league === identity);
}

/**
 * International qualification of a national league. A league that feeds a registered slot sheet (the 2026
 * leagues → editions 2027) reads it, the same allocation «Preparar Libertadores/Sudamericana» uses; every other
 * season keeps the projection by table positions.
 */
export function nationalQualification(source: Tournament, tournaments: readonly Tournament[],
  activity: readonly ActivityEvent[]): NationalQualification {
  const country = slotSheetCountry(source);
  const projection = country && projectContinentalSlots(source.season! + 1, tournaments);
  if (!country || !projection || !projection.sources[country].includes(source.id))
    return nationalContinentalProjection(source, tournaments, activity);
  const entries: ContinentalEntry[] = [], routes: InternationalQualification[] = [];
  const edition = projection.regulation.edition;
  for (const assignment of [...projection.allocation.libertadores, ...projection.allocation.sudamericana]) {
    if (assignment.slot.country !== country || !assignment.club) continue;
    const club = projection.clubs.get(assignment.club);
    // The league appearance first, so the closure can name the club by its own team id.
    const occurrence = club?.occurrences.find(o => o.tournamentId === source.id) ?? club?.occurrences[0];
    const origin = occurrence && tournaments.find(t => t.id === occurrence.tournamentId);
    const team = origin?.teams.find(t => t.id === occurrence!.teamId);
    if (!origin || !team) continue;
    const destination = destinationOf(assignment.slot), status = statusOf[assignment.status];
    entries.push({ sourceTournamentId: source.id, originTournamentId: origin.id, sourceTournamentName: source.name,
      originTournamentName: origin.name, ...(source.competitionId ? { sourceCompetitionId: source.competitionId } : {}),
      sourceSeason: source.season!, sourceTeamId: team.id, teamName: team.name,
      clubIdentity: normalizeTeamName(team.averageIdentity ?? team.name), destination, status,
      scenario: sourceScenario(source, activity) === "local" || sourceScenario(origin, activity) === "local" ? "local" : sourceScenario(origin, activity) });
    routes.push({ ...(origin.id !== source.id ? { originTournamentId: origin.id } : {}), teamId: team.id, teamName: team.name,
      destination, status, source: `${assignment.slot.label} de la ficha de cupos ${edition}: ${assignment.slot.route}` });
  }
  const pendingSlots = [...projection.allocation.libertadores, ...projection.allocation.sudamericana]
    .filter(a => a.slot.country === country && !a.club);
  const reasons = [...projection.reasons[country],
    ...pendingSlots.map(a => `${a.slot.label} (${a.slot.cup === "libertadores" ? "Libertadores" : "Sudamericana"} ${edition}): ${a.reasons.join(" ") || "Por definir."}`)];
  return { entries, qualificationRoutes: routes, reasons: [...new Set(reasons)], dependencyIds: [...new Set(projection.sources[country])] };
}
