import type { ContinentalSlotOrigin, TeamContinentalSlot } from "../entities/continental-slot-regulation";
import type { Tournament } from "../entities/tournament";
import { isHttpsReference } from "./continental-plan";

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const countries = ["argentina", "bolivia", "brasil", "chile", "colombia", "ecuador", "paraguay", "peru", "uruguay", "venezuela", "conmebol"];
const phases = ["groups", "phase-3", "phase-2", "phase-1", "preliminary"];

function isOrigin(v: unknown): v is ContinentalSlotOrigin {
  return record(v) && text(v.tournamentId) && text(v.teamId);
}

/** Structural check of the optional `Team.continentalSlot` (JSON v7). */
export function isTeamContinentalSlot(v: unknown): v is TeamContinentalSlot {
  if (!record(v) || !text(v.slotId) || !text(v.label) || !countries.includes(String(v.country))
    || (v.phase !== undefined && !phases.includes(String(v.phase)))
    || !["verified", "provisional", "pending"].includes(String(v.status))
    || (v.origin !== undefined && !isOrigin(v.origin))) return false;
  if (v.status === "pending" && (v.origin !== undefined || v.match !== undefined)) return false;
  if (v.manual !== undefined && (!record(v.manual) || !text(v.manual.note) || !text(v.manual.at)
    || !Number.isFinite(Date.parse(v.manual.at))
    || (v.manual.sourceUrl !== undefined && !isHttpsReference(v.manual.sourceUrl)))) return false;
  if (v.match !== undefined && (!record(v.match) || !isOrigin(v.match.winner) || !isOrigin(v.match.loser)
    || (v.match.winner.tournamentId === v.match.loser.tournamentId && v.match.winner.teamId === v.match.loser.teamId))) return false;
  return true;
}

/** Slots are unique within an edition and only belong to continental competitions. */
export function validateTeamContinentalSlots(t: Tournament): string[] {
  const slots = t.teams.flatMap(team => team.continentalSlot === undefined ? [] : [team.continentalSlot]);
  if (!slots.length) return [];
  const competition = t.competitionId ?? t.id.replace(/-\d{4}$/, "");
  return slots.every(isTeamContinentalSlot)
    && new Set(slots.map(s => s.slotId)).size === slots.length
    && competition.startsWith("conmebol-")
    ? [] : ["Cupo continental inválido, repetido o fuera de una copa continental."];
}

/** Placeholders («Por definir») still waiting for a club. */
export function pendingContinentalSlots(t: Tournament): readonly TeamContinentalSlot[] {
  return t.teams.flatMap(team => team.continentalSlot?.status === "pending" ? [team.continentalSlot] : []);
}

/**
 * Name to show for a participant: a «Por definir» placeholder shows the full slot label (its team name is only a
 * short marker); an assigned club shows its own name.
 */
export function participantDisplayName(team: { readonly name: string; readonly continentalSlot?: TeamContinentalSlot }): string {
  return team.continentalSlot?.status === "pending" ? `${team.continentalSlot.label} · Por definir` : team.name;
}
