import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { participantDisplayName } from "@cancha/core/domain/services/continental-slot-validation";

/** Name shown for a participant: a «Por definir» continental slot shows its full label, not its short marker name. */
export function participantName(tournament: Pick<Tournament, "teams"> | null | undefined, teamId: string, fallback = teamId): string {
  const team = tournament?.teams.find(item => item.id === teamId);
  return team ? participantDisplayName(team) : fallback;
}

/** Same rows with display names; untouched when the tournament has no «Por definir» slots. */
export function withParticipantNames<T extends { readonly teamId: string; readonly teamName: string }>(
  rows: readonly T[], tournament: Pick<Tournament, "teams"> | null | undefined): readonly T[] {
  if (!tournament?.teams.some(team => team.continentalSlot?.status === "pending")) return rows;
  return rows.map(row => ({ ...row, teamName: participantName(tournament, row.teamId, row.teamName) }));
}
