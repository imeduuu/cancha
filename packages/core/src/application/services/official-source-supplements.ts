import { normalizeTeamName } from "../../domain/services/team-name";
import type { OfficialLeagueSeason, OfficialMatch } from "../ports/official-league-source";

/**
 * A match that the official fixture omits although the organiser documented it in another
 * official publication. It is added on import, keeps that publication as its reference and
 * stops applying as soon as the fixture publishes the same phase itself.
 */
export interface OfficialSourceSupplement {
  /** `OfficialLeagueSeason.id` it applies to. */
  readonly seasonId: string;
  readonly season: number;
  readonly phaseName: string;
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
];

function publishedTeamNames(season: OfficialLeagueSeason): Set<string> {
  return new Set([
    ...(season.teams ?? []).map(({ name }) => normalizeTeamName(name)),
    ...season.matchdays.flatMap(({ matches }) =>
      matches.flatMap(({ homeTeamName, awayTeamName }) => [homeTeamName, awayTeamName].map(normalizeTeamName))),
  ]);
}

/**
 * Adds the documented matches the publication still omits. A supplement is skipped when the
 * source already publishes its phase (the source wins) or when one of its clubs is not in the season.
 */
export function applyOfficialSourceSupplements(
  season: OfficialLeagueSeason,
  supplements: readonly OfficialSourceSupplement[] = officialSourceSupplements,
): OfficialLeagueSeason {
  const applicable = supplements.filter((supplement) => {
    if (supplement.seasonId !== season.id || supplement.season !== season.season) return false;
    const phaseKey = normalizeTeamName(supplement.phaseName);
    if (season.matchdays.some(({ phaseName }) => normalizeTeamName(phaseName ?? "") === phaseKey)) return false;
    const teams = publishedTeamNames(season);
    return teams.has(normalizeTeamName(supplement.match.homeTeamName))
      && teams.has(normalizeTeamName(supplement.match.awayTeamName));
  });
  if (applicable.length === 0) return season;
  const nextNumber = Math.max(0, ...season.matchdays.map(({ number }) => number)) + 1;
  return {
    ...season,
    matchdays: [
      ...season.matchdays,
      ...applicable.map((supplement, index) => ({
        number: nextNumber + index,
        phaseName: supplement.phaseName,
        matches: [supplement.match],
      })),
    ],
  };
}
