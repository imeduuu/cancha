import { normalizeTeamName } from "../../domain/services/team-name";
import type { OfficialLeagueSeason, OfficialMatch, OfficialMatchday } from "../ports/official-league-source";

/**
 * A match the organiser documented in an official publication that the published fixture does
 * not reflect. It keeps that publication as its reference and yields to the source as soon as the
 * source publishes the same data itself.
 *
 * - `omitted-phase` (default): the fixture omits a whole phase; the match is added while the
 *   source does not publish that phase.
 * - `official-result`: the source publishes the match without a final result (abandoned or
 *   suspended) or drops it, although a ruling closed it with a result. The published match keeps
 *   its id and schedule and takes the documented result; when the source does not list it, it is
 *   added. It stops applying once the source publishes a final result for that pairing.
 */
export interface OfficialSourceSupplement {
  /** `OfficialLeagueSeason.id` it applies to. */
  readonly seasonId: string;
  readonly season: number;
  readonly phaseName: string;
  readonly kind?: "omitted-phase" | "official-result";
  readonly match: OfficialMatch & Required<Pick<OfficialMatch, "sourceSupplement">>;
}

export const officialSourceSupplements: readonly OfficialSourceSupplement[] = [
  {
    seasonId: "anfp-liga-de-ascenso-2026",
    season: 2026,
    phaseName: "Definición del título",
    match: {
      id: "complemento-definicion-titulo",
      homeTeamName: "Cobreloa",
      awayTeamName: "San Luis",
      homeGoals: 0,
      awayGoals: 0,
      penalties: { homeGoals: 5, awayGoals: 4 },
      knockoutResolution: "penalties",
      operationalStatus: "finished",
      schedule: { date: "2026-11-21", venue: "Estadio Santa Laura Universidad SEK" },
      sourceSupplement: {
        reference: "Campeonato Chileno: Cobreloa es el campeón de la Liga de Ascenso Caixun 2026 (21-11-2026)",
        documentUrl: "https://www.campeonatochileno.cl/?p=63194",
      },
    },
  },
  {
    // ESPN publishes it as abandoned (1-3 at 85') and drops it; the ruling keeps that result.
    seasonId: "arg-primera-nacional-2026",
    season: 2026,
    phaseName: "Fase regular",
    kind: "official-result",
    match: {
      id: "401844023",
      homeTeamName: "Güemes",
      awayTeamName: "Tristán Suárez",
      homeGoals: 1,
      awayGoals: 3,
      operationalStatus: "finished",
      schedule: { date: "2026-08-03" },
      sourceSupplement: {
        reference: "AFA, Tribunal de Disciplina, Boletín 6930 (06-08-2026), expediente 99557: se da por finalizado el partido con el resultado existente (1-3)",
        documentUrl: "https://assets1.afa.com.ar/2026/Lau/Boletin--6930-06.08.26.pdf",
      },
    },
  },
  {
    // ESPN publishes it as suspended (3-1) without a final result; the ruling keeps that result.
    seasonId: "arg-primera-nacional-2026",
    season: 2026,
    phaseName: "Reducido · Primera fase",
    kind: "official-result",
    match: {
      id: "401932780",
      homeTeamName: "Deportivo Madryn",
      awayTeamName: "Deportivo Maipú",
      homeGoals: 3,
      awayGoals: 1,
      operationalStatus: "finished",
      schedule: { date: "2026-11-14" },
      sourceSupplement: {
        reference: "AFA, Tribunal de Disciplina, Boletín 6977 (19-11-2026), expediente 100280: se da por finalizado el partido con el resultado existente (3-1)",
        documentUrl: "https://assets1.afa.com.ar/2025/LEA-2026/NOVIEMBRE/Boletin-6977-sesion-19.11.2026.docx.pdf",
      },
    },
  },
];

function publishedTeamNames(season: OfficialLeagueSeason): Set<string> {
  return new Set([
    ...(season.teams ?? []).map(({ name }) => normalizeTeamName(name)),
    ...season.matchdays.flatMap(({ matches }) =>
      matches.flatMap(({ homeTeamName, awayTeamName }) => [homeTeamName, awayTeamName].map(normalizeTeamName))),
  ]);
}

const samePhase = (phaseName: string | undefined, supplement: OfficialSourceSupplement) =>
  normalizeTeamName(phaseName ?? "") === normalizeTeamName(supplement.phaseName);

const isSupplementMatch = (match: OfficialMatch, supplement: OfficialSourceSupplement) =>
  match.id === supplement.match.id
  || (normalizeTeamName(match.homeTeamName) === normalizeTeamName(supplement.match.homeTeamName)
    && normalizeTeamName(match.awayTeamName) === normalizeTeamName(supplement.match.awayTeamName));

const hasFinalResult = (match: OfficialMatch) => match.homeGoals !== undefined && match.awayGoals !== undefined
  && (match.operationalStatus === undefined || match.operationalStatus === "finished");

/**
 * Applies the documented matches the publication still lacks. A supplement is skipped when the
 * source already publishes it (its phase, or a final result for the match) or when one of its
 * clubs is not in the season.
 */
export function applyOfficialSourceSupplements(
  season: OfficialLeagueSeason,
  supplements: readonly OfficialSourceSupplement[] = officialSourceSupplements,
): OfficialLeagueSeason {
  let teams: Set<string> | undefined;
  let matchdays: readonly OfficialMatchday[] = season.matchdays;
  const added: OfficialSourceSupplement[] = [];
  for (const supplement of supplements) {
    if (supplement.seasonId !== season.id || supplement.season !== season.season) continue;
    teams ??= publishedTeamNames(season);
    if (!teams.has(normalizeTeamName(supplement.match.homeTeamName))
      || !teams.has(normalizeTeamName(supplement.match.awayTeamName))) continue;
    if ((supplement.kind ?? "omitted-phase") === "omitted-phase") {
      if (!matchdays.some(({ phaseName }) => samePhase(phaseName, supplement))) added.push(supplement);
      continue;
    }
    const published = matchdays.flatMap(day => samePhase(day.phaseName, supplement)
      ? day.matches.filter(match => isSupplementMatch(match, supplement)) : []);
    if (published.some(hasFinalResult)) continue;
    if (published.length === 0) {
      added.push(supplement);
      continue;
    }
    matchdays = matchdays.map(day => samePhase(day.phaseName, supplement) && day.matches.some(match => isSupplementMatch(match, supplement))
      ? { ...day, matches: day.matches.map(match => isSupplementMatch(match, supplement)
        ? {
          ...match,
          homeGoals: supplement.match.homeGoals,
          awayGoals: supplement.match.awayGoals,
          operationalStatus: "finished" as const,
          ...(match.schedule ? {} : supplement.match.schedule ? { schedule: supplement.match.schedule } : {}),
          sourceSupplement: { ...supplement.match.sourceSupplement },
        }
        : match) }
      : day);
  }
  if (added.length === 0 && matchdays === season.matchdays) return season;
  const nextNumber = Math.max(0, ...matchdays.map(({ number }) => number)) + 1;
  return {
    ...season,
    matchdays: [
      ...matchdays,
      ...added.map((supplement, index) => ({
        number: nextNumber + index,
        phaseName: supplement.phaseName,
        matches: [supplement.match],
      })),
    ],
  };
}
