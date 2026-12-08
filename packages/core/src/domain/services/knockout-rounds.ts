import type { KnockoutStage, Tournament } from "../entities/tournament";
import { getCompletedStageWinners } from "./official-cup-progression";

function stageParticipants(t: Tournament, stage: KnockoutStage): string[] {
  const names = stage.legs === 1 ? [stage.name] : [`${stage.name} · Ida`, `${stage.name} · Vuelta`];
  return [...new Set(t.matchdays.filter(day => names.includes(day.phaseName ?? ""))
    .flatMap(day => day.fixtures.flatMap(f => [f.homeTeamId, f.awayTeamId])))];
}

export interface KnockoutRounds {
  readonly champion: string;
  readonly runnerUp: string;
  /** Clubs grouped by the furthest round they reached, best first: [[champion], [runnerUp], [semifinal losers], …]. */
  readonly rounds: readonly (readonly string[])[];
}

/**
 * Elimination order of a cup decided by its registered knockout stages. Undefined while any stage is
 * unresolved or the last stage is not a two-club final. Clubs eliminated in the same round tie.
 */
export function getKnockoutRounds(t: Tournament): KnockoutRounds | undefined {
  const stages = t.knockoutStages ?? [];
  if (!stages.length) return undefined;
  const participants = stages.map(stage => stageParticipants(t, stage));
  if (stages.some((stage, i) => !participants[i].length || !getCompletedStageWinners(t.matchdays, stage))) return undefined;
  const final = participants[participants.length - 1];
  const winners = getCompletedStageWinners(t.matchdays, stages[stages.length - 1])!;
  if (final.length !== 2 || winners.length !== 1) return undefined;
  const champion = winners[0], runnerUp = final.find(club => club !== champion)!;
  const rounds: string[][] = [[champion], [runnerUp]];
  const placed = new Set(final);
  for (let i = participants.length - 2; i >= 0; i--) {
    const eliminated = participants[i].filter(club => !placed.has(club));
    eliminated.forEach(club => placed.add(club));
    if (eliminated.length) rounds.push(eliminated);
  }
  return { champion, runnerUp, rounds };
}
