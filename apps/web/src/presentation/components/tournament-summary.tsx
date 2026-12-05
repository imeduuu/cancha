import type { Matchday, Tournament } from "@cancha/core/domain/entities/tournament";
import { EmptyState } from "./empty-state";
import { feedbackCopy } from "../copy";
import type { TeamStanding } from "@cancha/core/domain/services/standings";
import { classifyPosition } from "@cancha/core/domain/services/placement-classification";
import { isValidFixtureResult } from "@cancha/core/domain/services/match-result-validation";
import { ScrollArea } from "./scroll-area";

interface TournamentSummaryProps {
  readonly tournament: Tournament;
  readonly standings: readonly TeamStanding[];
  readonly showStandings: boolean;
  /** Phase the summary table comes from when it is not the active one (e.g. "Fase regular"). */
  readonly standingsPhase?: string;
  readonly nextMatchday?: Matchday;
  readonly nextFixture?: Matchday["fixtures"][number];
  readonly onOpenNextFixture: (matchday: Matchday, fixture: Matchday["fixtures"][number]) => void;
  readonly onOpenMatches: () => void;
  readonly onOpenStandings: () => void;
}

export function TournamentSummary({
  tournament,
  standings,
  showStandings,
  standingsPhase,
  nextMatchday,
  nextFixture,
  onOpenNextFixture,
  onOpenMatches,
  onOpenStandings,
}: TournamentSummaryProps) {
  const teamsById = new Map(tournament.teams.map(({ id, name }) => [id, name]));
  const fixtures = tournament.matchdays.flatMap((matchday) =>
    matchday.fixtures.map((fixture) => ({ fixture, matchday })),
  );
  const completed = fixtures.flatMap(({ fixture, matchday }) =>
    fixture.result && isValidFixtureResult(tournament, matchday, fixture)
      ? [{ fixture, matchday, result: fixture.result }]
      : [],
  );
  const upcoming = fixtures.filter(({ fixture, matchday }) =>
    !isValidFixtureResult(tournament, matchday, fixture),
  );
  const relegationPlaces = Math.min(tournament.placementRules?.relegationPlaces ?? 0, standings.length);
  const summaryPositions = new Set([
    ...standings.slice(0, 5).map((_, index) => index),
    ...standings.slice(standings.length - relegationPlaces).map((_, index) =>
      standings.length - relegationPlaces + index,
    ),
  ]);
  const summaryStandings = standings.flatMap((standing, index) =>
    summaryPositions.has(index) ? [{ standing, position: index + 1 }] : [],
  );
  const progressMaximum = fixtures.length || 1;
  const progress = fixtures.length ? Math.round((completed.length / fixtures.length) * 100) : 0;

  function matchName(fixture: Matchday["fixtures"][number]) {
    const home = teamsById.get(fixture.homeTeamId);
    const away = teamsById.get(fixture.awayTeamId);
    return home && away ? `${home} contra ${away}` : "Partido con equipos no disponibles";
  }

  function matchContext(matchday: Matchday) {
    return matchday.phaseName ?? `Fecha ${matchday.number}`;
  }

  return (
    <section className="tournament-summary" aria-label="Resumen del torneo">
      <header className="tournament-summary-heading">
        <span className="eyebrow">TEMPORADA EN CURSO</span>
        <h1>{tournament.name}</h1>
        <dl className="tournament-summary-facts">
          {tournament.season !== undefined && (
            <div><dt>Temporada</dt><dd>{tournament.season}</dd></div>
          )}
          <div><dt>Equipos</dt><dd>{tournament.teams.length}</dd></div>
          <div>
            <dt>Formato</dt>
            <dd>{tournament.format === "staged" ? "Por etapas" : `${tournament.legs} ${tournament.legs === 1 ? "rueda" : "ruedas"}`}</dd>
          </div>
          <div>
            <dt>Partidos</dt>
            <dd>{fixtures.length}</dd>
          </div>
        </dl>
      </header>

      <section className="tournament-next-step" aria-labelledby="tournament-next-step-title">
        <div>
          <span className="eyebrow">PARA CONTINUAR</span>
          <h2 id="tournament-next-step-title">Próximo paso</h2>
          {nextFixture && nextMatchday ? (
            <>
              <p>{matchContext(nextMatchday)} · {matchName(nextFixture)}</p>
              {nextFixture.schedule?.date && <time dateTime={nextFixture.schedule.date}>{nextFixture.schedule.date}</time>}
            </>
          ) : (
            <p>{upcoming.length ? "Ya puedes continuar con los partidos pendientes." : "No quedan partidos pendientes."}</p>
          )}
        </div>
        <button
          className="primary-button"
          onClick={() => {
            if (nextFixture && nextMatchday) onOpenNextFixture(nextMatchday, nextFixture);
            else onOpenMatches();
          }}
          type="button"
        >
          <span>{nextFixture ? "Ingresar resultado" : "Ver partidos"}</span>
          <span aria-hidden="true">→</span>
        </button>
      </section>

      <section className="tournament-season-progress" aria-labelledby="tournament-season-progress-title">
        <div className="tournament-summary-section-heading">
          <h2 id="tournament-season-progress-title">Avance de la temporada</h2>
          <strong>{progress}%</strong>
        </div>
        <progress aria-label="Avance de la temporada" max={progressMaximum} value={completed.length} />
        <p>{completed.length} de {fixtures.length} partidos disputados</p>
      </section>

      <div className="tournament-summary-grid">
        <section className="tournament-summary-card" aria-labelledby="tournament-summary-table-title">
          <div className="tournament-summary-section-heading">
            <h2 id="tournament-summary-table-title">Tabla resumida</h2>
            <a href={`/torneos/${encodeURIComponent(tournament.id)}/tabla`} onClick={(event) => {
              event.preventDefault();
              onOpenStandings();
            }}>Ver tabla completa</a>
          </div>
          {showStandings && standingsPhase && <p className="tournament-summary-phase">{standingsPhase}</p>}
          {showStandings ? (
            <>
              <ScrollArea className="standings-scroll" label={"Tabla resumida"}>
                <table className="standings-table tournament-summary-table">
                  <thead>
                    <tr>
                      <th scope="col" className="standing-position">#</th>
                      <th scope="col" className="standing-team">Equipo</th>
                      <th scope="col">PJ</th>
                      <th scope="col" className="standing-points">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryStandings.map(({ standing, position }) => {
                      const placement = tournament.placementRules
                        ? classifyPosition(position, standings.length, tournament.placementRules)
                        : undefined;
                      return (
                        <tr className={placement ? `standing-${placement}` : undefined} key={standing.teamId}>
                          <td className="standing-position">{position}</td>
                          <th className="standing-team" scope="row">{standing.teamName}</th>
                          <td>{standing.played}</td>
                          <td className="standing-points">{standing.points}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ScrollArea>
              {relegationPlaces > 0 && <p className="tournament-summary-zone">Zona de descenso</p>}
            </>
          ) : (
            <p className="tournament-summary-empty">Esta fase no usa tabla de posiciones.</p>
          )}
        </section>

        <section className="tournament-summary-card" aria-labelledby="tournament-summary-results-title">
          <div className="tournament-summary-section-heading">
            <h2 id="tournament-summary-results-title">Últimos resultados</h2>
          </div>
          {completed.length ? (
            <ul className="tournament-summary-fixtures">
              {completed.slice(-3).reverse().map(({ fixture, matchday, result }) => (
                <li key={fixture.id}>
                  <span>{matchContext(matchday)}</span>
                  <strong>{matchName(fixture)}</strong>
                  <b>{result.homeGoals}–{result.awayGoals}</b>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState className="tournament-summary-empty" description="Todavía no hay resultados." action={{ label: feedbackCopy.goToMatches, onClick: onOpenMatches }} />
          )}
        </section>

        <section className="tournament-summary-card" aria-labelledby="tournament-summary-upcoming-title">
          <div className="tournament-summary-section-heading">
            <h2 id="tournament-summary-upcoming-title">Próximos partidos</h2>
          </div>
          {upcoming.length ? (
            <ul className="tournament-summary-fixtures">
              {upcoming.slice(0, 3).map(({ fixture, matchday }) => (
                <li key={fixture.id}>
                  <span>{matchContext(matchday)}</span>
                  <strong>{matchName(fixture)}</strong>
                  {fixture.schedule?.date && <time dateTime={fixture.schedule.date}>{fixture.schedule.date}</time>}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState className="tournament-summary-empty" description="No hay partidos próximos." action={{ label: "Ver la tabla", onClick: onOpenStandings }} />
          )}
        </section>
      </div>
    </section>
  );
}
