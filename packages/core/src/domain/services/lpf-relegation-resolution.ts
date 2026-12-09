import type { Tournament } from "../entities/tournament";
import type { OfficialResolution, OfficialResolutionContext } from "../entities/official-resolution";
import { currentResolution, makeResolutionContext } from "./official-resolution-core";
import { isValidFixtureResult } from "./match-result-validation";
import { isLigaProfesional } from "./argentina-league-format";

/**
 * Documented Liga Profesional relegations (art. 26 Reglamento LPF 2026 → art. 93 Estatuto AFA): the user records
 * the two clubs the AFA or the LPF published, with the document. The record depends on the whole regular phase:
 * any change to its fixtures or results invalidates it.
 */
export function lpfRelegationContext(t: Tournament): OfficialResolutionContext | undefined {
  if (!isLigaProfesional(t) || t.season === undefined) return undefined;
  const regular = t.matchdays.filter(day => day.phaseName?.endsWith("Fase regular"));
  const fixtures = regular.flatMap(day => day.fixtures.map(fixture => ({ day, fixture })));
  if (!fixtures.length || fixtures.some(({ day, fixture }) => !isValidFixtureResult(t, day, fixture))) return undefined;
  const metrics = fixtures.map(({ fixture }) => ({ id: fixture.id, home: fixture.homeTeamId, away: fixture.awayTeamId,
    result: fixture.result ?? null })).sort((a, b) => a.id.localeCompare(b.id));
  return makeResolutionContext(t, "lpf-relegations", `Descensos ${t.season}`, `Descensos oficiales de la Liga Profesional ${t.season}`,
    t.teams.map(team => team.id), metrics);
}

/** The verified, current record: [peor promedio, último de la tabla anual]. */
export function documentedLpfRelegations(t: Tournament): { readonly record: OfficialResolution; readonly relegated: readonly string[] } | undefined {
  const context = lpfRelegationContext(t);
  const record = context && currentResolution(t, context);
  return record?.verification === "verified" && record.orderedTeamIds?.length === 2
    ? { record, relegated: record.orderedTeamIds } : undefined;
}
