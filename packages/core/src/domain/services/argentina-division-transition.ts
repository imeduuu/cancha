import type { Tournament } from "../entities/tournament";
import { calculateStandings } from "./standings";
import { isValidFixtureResult } from "./match-result-validation";
import { getDivisionOutcome } from "./second-division-progression";
import { secondDivisionKind } from "./second-division-rules";
import { normalizeTeamName } from "./team-name";
import { argentinaHalves, getArgentinaHalfFinalWinner } from "./argentina-half-champions";
import { argentinaRegularMatchesPerTeam, isLigaProfesional, LPF_CLUBS, LPF_IDENTITY } from "./argentina-league-format";
import type { DivisionTransition } from "./division-season-transition";
import type { OfficialReference } from "../entities/official-resolution";
import { documentedLpfRelegations } from "./lpf-relegation-resolution";

/** Liga Profesional ↔ Primera Nacional of the same season (art. 26 Reglamento LPF 2026, art. 93 Estatuto AFA). */
export function getArgentinaDivisionTransition(upper: Tournament, lower: Tournament,
  history: readonly Tournament[]): DivisionTransition {
  const outcome = getDivisionOutcome(lower);
  const pending = [...outcome.pending];
  const result = (upperRelegated: readonly string[] = []): DivisionTransition => ({
    promoted: outcome.promoted, upperRelegated,
    lowerRelegated: outcome.relegated.map(row => row.teamId), pending: [...new Set(pending)],
  });
  if (secondDivisionKind(lower) !== "argentina" || !isLigaProfesional(upper) || upper.season !== lower.season) {
    pending.push(`Selecciona Primera y Segunda del mismo país y temporada ${lower.season ?? ""}.`.replace(" .", ".")); return result();
  }
  const upperSide = getArgentinaUpperOnlyTransition(upper, history);
  pending.push(...upperSide.pending);
  return result(upperSide.upperRelegated);
}

/**
 * Liga Profesional without its Primera Nacional (e.g. 2027 → 2028, when the Nacional has no calendar): the two
 * relegations are computed and the clubs that come up are written by the user.
 */
export function getArgentinaUpperOnlyTransition(upper: Tournament, history: readonly Tournament[]): DivisionTransition {
  const pending: string[] = [];
  const result = (upperRelegated: readonly string[] = []): DivisionTransition =>
    ({ promoted: [], upperRelegated, lowerRelegated: [], pending: [...new Set(pending)] });
  if (!isLigaProfesional(upper)) { pending.push("Selecciona la Liga Profesional de Argentina."); return result(); }
  if (!upper.matchdays.length || upper.matchdays.some(day => day.fixtures.some(fixture =>
    !isValidFixtureResult(upper, day, fixture)))) {
    pending.push("La Primera División tiene partidos o fases pendientes."); return result();
  }
  for (const half of argentinaHalves) {
    if (!getArgentinaHalfFinalWinner(upper, half)) pending.push(`Final del ${half} pendiente.`);
  }
  const relegations = getArgentinaRelegations(upper, history);
  pending.push(...relegations.pending);
  return relegations.relegated.length ? result(relegations.relegated) : result();
}


export interface ArgentinaRelegations {
  /** [peor promedio, último de la tabla anual sin el anterior] (art. 93 del Estatuto AFA). */
  readonly relegated: readonly string[];
  readonly pending: readonly string[];
  /** Set when the relegations come from a documented AFA/LPF publication instead of the averages. */
  readonly documented?: OfficialReference;
}

/** «Faltan las temporadas 2024 y 2025…»: what to add, or the documented alternative. */
export function missingAveragesHint(seasons: readonly number[]): string {
  const list = seasons.length === 1 ? `la temporada ${seasons[0]}` : `las temporadas ${seasons.slice(0, -1).join(", ")} y ${seasons.at(-1)}`;
  return `Para calcular los promedios faltan ${list} de la Liga Profesional. También puedes registrar los descensos oficiales como resolución documentada.`;
}

/**
 * Liga Profesional relegations (art. 26 Reglamento LPF 2026 → art. 93 Estatuto AFA; kept from 2027 by the LPF):
 * worst average of the season and the two previous ones, plus last of the annual table (regular phases only:
 * 32 matches with zones, 30 in one table). A previous season counts when its coverage is complete or it is a
 * local season planned and fully played in the app.
 */
export function getArgentinaRelegations(upper: Tournament, history: readonly Tournament[]): ArgentinaRelegations {
  const computed = computeArgentinaRelegations(upper, history);
  const documented = documentedLpfRelegations(upper);
  if (!documented) return computed;
  // A documented AFA/LPF publication settles the relegations; a disagreeing calculation is never silently ignored.
  if (computed.relegated.length && computed.relegated.join() !== documented.relegated.join()) {
    const name = (id: string) => upper.teams.find(team => team.id === id)?.name ?? id;
    return { relegated: [], pending: [`Los descensos calculados por promedios y tabla anual (${computed.relegated.map(name).join(" y ")}) no coinciden con la resolución registrada (${documented.relegated.map(name).join(" y ")}); revisa la resolución o las temporadas.`] };
  }
  return { relegated: documented.relegated, pending: [], documented: documented.record.source };
}

/** Why a previous Liga Profesional season cannot feed the averages, in plain words; undefined when it can. */
function averageSeasonGap(season: number, candidates: readonly Tournament[]): string | undefined {
  const label = `temporada ${season} de la Liga Profesional`;
  if (!candidates.length) return `Falta la ${label} para los promedios: no está en la biblioteca.`;
  if (candidates.length > 1) return `Hay ${candidates.length} copias de la ${label}: deja una sola para calcular los promedios.`;
  const item = candidates[0];
  if (item.importCoverage !== "complete" && !(item.calendarProvenance === "local-generated" && !!item.seasonPreparation))
    return `La ${label} no sirve para los promedios: su cobertura no está verificada como completa.`;
  return undefined;
}

function computeArgentinaRelegations(upper: Tournament, history: readonly Tournament[]): ArgentinaRelegations {
  const expectedUpper = LPF_IDENTITY;
  const pending: string[] = [];
  const none = (): ArgentinaRelegations => ({ relegated: [], pending: [...new Set(pending)] });
  const regular: Tournament = { ...upper, matchdays: upper.matchdays.filter(day => day.phaseName?.endsWith("Fase regular")) };
  const table = calculateStandings(regular);
  const expectedMatches = argentinaRegularMatchesPerTeam(upper);
  if (table.length !== LPF_CLUBS || table.some(row => row.played !== expectedMatches)) {
    pending.push("El calendario de Primera no acredita toda la fase regular."); return none();
  }
  const current = upper.season!;
  const seasons = [current - 2, current - 1, current];
  const seasonal: Tournament[] = [];
  const missing: number[] = [];
  for (const season of seasons) {
    const candidates = season === current ? [regular] : history.filter(item =>
      item.competitionId === expectedUpper && item.season === season);
    const gap = season === current ? undefined : averageSeasonGap(season, candidates);
    if (gap) { pending.push(gap); missing.push(season); continue; }
    const item = candidates[0];
    if (!item.matchdays.length || item.matchdays.some(day => day.fixtures.some(fixture =>
      !isValidFixtureResult(item, day, fixture)))) {
      pending.push(`Hay resultados históricos pendientes en ${season}.`); continue;
    }
    seasonal.push({ ...item, matchdays: item.matchdays.filter(day => !day.phaseName
      || /Fase regular|Brasileirão/.test(day.phaseName)) });
  }
  if (missing.length) pending.push(missingAveragesHint(missing));
  if (seasonal.length !== 3) return none();
  const averages = upper.teams.map(team => {
    let points = 0, played = 0;
    for (const item of seasonal) {
      const matches = item.teams.filter(candidate => normalizeTeamName(candidate.averageIdentity ?? candidate.name)
        === normalizeTeamName(team.averageIdentity ?? team.name));
      if (matches.length > 1) pending.push(`Identidad histórica ambigua: ${team.name}.`);
      const row = calculateStandings(item).find(row => row.teamId === matches[0]?.id);
      if (row) { points += row.points; played += row.played; }
    }
    return { teamId: team.id, points, played };
  }).sort((a, b) => a.points * b.played - b.points * a.played);
  if (averages.some(row => row.played === 0)
    || averages[0].points * averages[1].played === averages[1].points * averages[0].played) {
    pending.push("Desempate por promedios pendiente (art. 111 AFA)."); return none();
  }
  const first = averages[0].teamId;
  const annual = table.filter(row => row.teamId !== first).sort((a, b) => a.points - b.points);
  if (annual[0].points === annual[1].points) {
    pending.push("Desempate por descenso de la tabla anual pendiente (art. 111 AFA)."); return none();
  }
  return { relegated: [first, annual[0].teamId], pending: [...new Set(pending)] };
}
