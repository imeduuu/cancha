import type { Tournament } from "../../domain/entities/tournament";
import { getTournamentCompetitionId } from "../../domain/services/tournament-history";
import type { OfficialLeagueId, OfficialLeagueZone } from "../ports/official-league-source";

/** The published source a saved official tournament can be refreshed from. */
export interface OfficialRefreshTarget {
  readonly league: OfficialLeagueId;
  readonly zone?: OfficialLeagueZone;
  readonly competitionId: string;
}

interface KnownOfficialCompetition extends OfficialRefreshTarget {
  /** Publication URLs the importers store; a stored URL may add a season suffix. */
  readonly sourceUrls: readonly string[];
  /** Zone name the importer stores, when several competitions share a URL. */
  readonly zoneName?: string;
}

const anfp = "https://www.campeonatochileno.cl/";
const anfa = "https://anfaterceradivision.cl/assets/php/";
const espn = "https://www.espn.com/soccer/fixtures/_/league/";

/**
 * Competitions the official importers produce. Keep in step with the adapters in
 * apps/web/src/infrastructure/external-services (their ids and source URLs).
 */
const knownCompetitions: readonly KnownOfficialCompetition[] = [
  { league: "primera", competitionId: "anfp-liga-primera", sourceUrls: [`${anfp}ligas/liga-de-primera-mercado-libre/`] },
  { league: "primera-b", competitionId: "anfp-liga-de-ascenso", sourceUrls: [`${anfp}competition/campeonato-de-ascenso-caixun-`] },
  { league: "segunda", zone: "ascenso", competitionId: "anfp-liga-segunda-ascenso", zoneName: "Zona de Ascenso",
    sourceUrls: [`${anfp}competition/liga-de-segunda-division-panini/`] },
  { league: "segunda", zone: "descenso", competitionId: "anfp-liga-segunda-descenso", zoneName: "Zona de Descenso",
    sourceUrls: [`${anfp}competition/liga-de-segunda-division-panini/`] },
  { league: "copa-chile", competitionId: "anfp-copa-chile", sourceUrls: [`${anfp}competition/copa-chile-coca-cola-zero-azucar/`] },
  { league: "copa-liga", competitionId: "anfp-copa-de-la-liga", sourceUrls: [`${anfp}competition/copa-de-la-liga/`] },
  { league: "tercera-a", competitionId: "anfa-tercera-a", sourceUrls: [`${anfa}calendario_ta.php`, `${anfa}perfil_campeonato_ta.php`] },
  { league: "tercera-b", zone: "norte", competitionId: "anfa-tercera-b-norte", zoneName: "Zona Norte", sourceUrls: [`${anfa}perfil_campeonato_tbn.php`] },
  { league: "tercera-b", zone: "sur", competitionId: "anfa-tercera-b-sur", zoneName: "Zona Sur", sourceUrls: [`${anfa}perfil_campeonato_tbs.php`] },
  { league: "argentina-primera", competitionId: "arg-liga-profesional", sourceUrls: [`${espn}arg.1`] },
  { league: "argentina-nacional", competitionId: "arg-primera-nacional", sourceUrls: [`${espn}arg.2`] },
  { league: "brasil-primera", competitionId: "brasileirao-serie-a", sourceUrls: [`${espn}bra.1`] },
  { league: "brasil-serie-b", competitionId: "brasileirao-serie-b", sourceUrls: [`${espn}bra.2`] },
  { league: "copa-argentina", competitionId: "afa-copa-argentina", sourceUrls: ["https://www.copaargentina.org/es/fixture.html"] },
  { league: "copa-brasil", competitionId: "cbf-copa-do-brasil",
    sourceUrls: ["https://www.cbf.com.br/futebol-brasileiro/tabelas/copa-do-brasil/masculino"] },
  { league: "libertadores", competitionId: "conmebol-libertadores", sourceUrls: [`${espn}conmebol.libertadores`] },
  { league: "sudamericana", competitionId: "conmebol-sudamericana", sourceUrls: [`${espn}conmebol.sudamericana`] },
];

function matchesSourceUrl(known: KnownOfficialCompetition, sourceUrl: string): boolean {
  return known.sourceUrls.some(url => sourceUrl === url || sourceUrl.startsWith(url.endsWith("/") || url.endsWith("-") ? url : `${url}/`));
}

function byCompetitionId(competitionId: string | undefined): KnownOfficialCompetition | undefined {
  return competitionId ? knownCompetitions.find(known => known.competitionId === competitionId) : undefined;
}

/**
 * Which published source refreshes this tournament: first by its stored competition and
 * source URL, and only then by its id. Copies, tournaments created by hand and seasons
 * planned locally have none, because refreshing rewrites the tournament with the source id.
 */
export function officialRefreshTarget(tournament: Tournament): OfficialRefreshTarget | undefined {
  if (tournament.calendarProvenance !== "official-import" || tournament.season === undefined) return undefined;
  const sourceUrl = tournament.sourceUrl;
  let known = byCompetitionId(tournament.competitionId);
  if (known && sourceUrl && !matchesSourceUrl(known, sourceUrl)) return undefined;
  if (!known && sourceUrl) {
    const candidates = knownCompetitions.filter(candidate => matchesSourceUrl(candidate, sourceUrl));
    known = candidates.length === 1
      ? candidates[0]
      : candidates.find(candidate => candidate.zoneName !== undefined && candidate.zoneName === tournament.zoneName);
  }
  known ??= byCompetitionId(getTournamentCompetitionId(tournament.id));
  if (!known || tournament.id !== `${known.competitionId}-${tournament.season}`) return undefined;
  return { league: known.league, ...(known.zone ? { zone: known.zone } : {}), competitionId: known.competitionId };
}
