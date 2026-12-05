import type { Fixture, KnockoutResolution, Matchday, MatchResult, Tournament } from "../entities/tournament";
import type { Team } from "../entities/team";
import { calculateStandings } from "./standings";
import { reconcileFixtureParticipants } from "./knockout-fixture-reconciliation";
import { isValidFixtureResult } from "./match-result-validation";
import { normalizeTeamName } from "./team-name";

const ASCENSO_COMPETITION_ID = "anfp-liga-de-ascenso";
/** Competition identity without depending on the season year (2026 id or a planned season's UUID). */
const competitionOf = (tournament: Tournament) =>
  tournament.competitionId ?? /^(.*?)-(?:19|20)\d{2}$/.exec(tournament.id)?.[1] ?? tournament.id;
const PLAYOFF_PREFIX = "Liguilla de Ascenso";
const REGULAR_PHASE = "Fase regular";
const TITLE_PHASE = "Definición del título";
const FORMAT_NOTE =
  "Liga de Ascenso 2026: partido único de definición del título si hay empate en el primer lugar; Liguilla oficial a ida y vuelta.";
/** Bases Primera B 2026, art. 85 e): final igualada en el global ⇒ prórroga y, si persiste, penales. */
const FINAL_RESOLUTION: KnockoutResolution = "aggregate-then-extra-time-then-penalties";

interface Tie {
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

interface StageSpec {
  readonly name: string;
  readonly leg: number;
  readonly returnLeg: boolean;
  readonly resolution: KnockoutResolution | false;
}

const stages: readonly StageSpec[] = [
  { name: "Cuartos de final", leg: 2, returnLeg: false, resolution: false },
  { name: "Cuartos de final", leg: 3, returnLeg: true, resolution: "aggregate-then-penalties" },
  { name: "Semifinal", leg: 4, returnLeg: false, resolution: false },
  { name: "Semifinal", leg: 5, returnLeg: true, resolution: "aggregate-then-penalties" },
  { name: "Final", leg: 6, returnLeg: false, resolution: false },
  { name: "Final", leg: 7, returnLeg: true, resolution: FINAL_RESOLUTION },
];

function isPlayoffMatchday(matchday: Matchday): boolean {
  const phaseName = normalizeTeamName(matchday.phaseName ?? "");
  return phaseName.startsWith(normalizeTeamName(PLAYOFF_PREFIX))
    || phaseName.startsWith("liguilla ascenso")
    || phaseName === normalizeTeamName(TITLE_PHASE);
}

function isRegularMatchday(matchday: Matchday): boolean {
  return !isPlayoffMatchday(matchday)
    && (!matchday.phaseName || matchday.phaseName === REGULAR_PHASE);
}

function isOfficialFixture(fixture: Fixture): boolean {
  return fixture.calendarProvenance === "official-import";
}

function hasValidTeams(teams: readonly Team[]): boolean {
  return teams.length >= 8
    && new Set(teams.map(({ id }) => id)).size === teams.length
    && teams.every(({ id, name }) => id.trim().length > 0 && name.trim().length > 0);
}

function hasCompleteRoundRobin(
  tournament: Tournament,
  matchdays: readonly Matchday[],
): boolean {
  const teamIds = new Set(tournament.teams.map(({ id }) => id));
  const pairs = new Map<string, number>();
  const matchdayNumbers = new Set<number>();
  let matchCount = 0;

  for (const matchday of matchdays) {
    if (matchdayNumbers.has(matchday.number)) return false;
    matchdayNumbers.add(matchday.number);
    const teamsInMatchday = new Set<string>();
    for (const fixture of matchday.fixtures) {
      if (
        !teamIds.has(fixture.homeTeamId)
        || !teamIds.has(fixture.awayTeamId)
        || fixture.homeTeamId === fixture.awayTeamId
        || teamsInMatchday.has(fixture.homeTeamId)
        || teamsInMatchday.has(fixture.awayTeamId)
        || !isValidFixtureResult(tournament, matchday, fixture)
      ) {
        return false;
      }
      teamsInMatchday.add(fixture.homeTeamId);
      teamsInMatchday.add(fixture.awayTeamId);
      const pair = [fixture.homeTeamId, fixture.awayTeamId].sort().join("|");
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
      matchCount += 1;
    }
  }

  const teamCount = tournament.teams.length;
  const pairCount = teamCount * (teamCount - 1) / 2;
  if (pairCount === 0 || matchCount % pairCount !== 0) return false;
  const legs = matchCount / pairCount;
  const roundsPerLeg = teamCount % 2 === 0 ? teamCount - 1 : teamCount;
  return legs > 0
    && pairs.size === pairCount
    && [...pairs.values()].every((count) => count === legs)
    && matchdayNumbers.size === roundsPerLeg * legs;
}

/**
 * Whether a matchday belongs to a Liguilla stage: either the canonical phase
 * ("Liguilla de Ascenso · Semifinal · Ida") or the one published by the official
 * source ("Liguilla Ascenso · Ida" for the quarterfinals, "Liguilla Ascenso · Semifinales · Ida").
 */
function isStagePhase(day: Matchday, stageName: string, returnLeg: boolean): boolean {
  const name = normalizeTeamName(day.phaseName ?? "");
  if (!name.endsWith(returnLeg ? "vuelta" : "ida")) return false;
  const stageKey = normalizeTeamName(stageName);
  if (stageKey === "cuartos de final" && name.startsWith("liguilla ascenso") && !name.includes("final")) {
    return true;
  }
  return name.includes(stageKey) && !(stageKey === "final"
    && (name.includes("semifinal") || name.includes("cuartos de final")));
}

function getTieWinner(
  tournament: Tournament,
  matchdays: readonly Matchday[],
  phaseName: string,
  expectedTie: Tie,
): string | undefined {
  // Fixture ids are prefixed by the tournament id: for 2026 that is exactly "anfp-liga-de-ascenso-2026", so they do not change.
  const firstMatchday = matchdays.find(day => isStagePhase(day, phaseName, false));
  const returnMatchday = matchdays.find(day => isStagePhase(day, phaseName, true));
  const firstLeg = firstMatchday?.fixtures.find(fixture =>
    fixture.homeTeamId === expectedTie.homeTeamId && fixture.awayTeamId === expectedTie.awayTeamId);
  const returnLeg = returnMatchday?.fixtures.find(fixture =>
    fixture.homeTeamId === expectedTie.awayTeamId && fixture.awayTeamId === expectedTie.homeTeamId);
  if (
    !firstLeg?.result
    || !returnLeg?.result
    || !firstMatchday
    || !returnMatchday
    || !isValidFixtureResult(tournament, firstMatchday, firstLeg)
    // The final is always judged by art. 85 e), also when it was saved with the former
    // single-match rule: such a result stays loaded but leaves the final pending.
    || !isValidFixtureResult(
      tournament,
      returnMatchday,
      phaseName === "Final" ? { ...returnLeg, knockoutResolution: FINAL_RESOLUTION } : returnLeg,
    )
    || firstLeg.homeTeamId !== expectedTie.homeTeamId
    || firstLeg.awayTeamId !== expectedTie.awayTeamId
    || returnLeg.homeTeamId !== expectedTie.awayTeamId
    || returnLeg.awayTeamId !== expectedTie.homeTeamId
  ) {
    return undefined;
  }

  const firstResult = firstLeg.result;
  const returnResult = returnLeg.result;
  let homeAggregate = firstResult.homeGoals
    + (returnLeg.homeTeamId === firstLeg.homeTeamId ? returnResult.homeGoals : returnResult.awayGoals);
  let awayAggregate = firstResult.awayGoals
    + (returnLeg.homeTeamId === firstLeg.awayTeamId ? returnResult.homeGoals : returnResult.awayGoals);
  if (phaseName === "Final" && returnResult.extraTime) {
    homeAggregate += returnLeg.homeTeamId === firstLeg.homeTeamId
      ? returnResult.extraTime.homeGoals : returnResult.extraTime.awayGoals;
    awayAggregate += returnLeg.homeTeamId === firstLeg.awayTeamId
      ? returnResult.extraTime.homeGoals : returnResult.extraTime.awayGoals;
  }
  if (homeAggregate !== awayAggregate) {
    return homeAggregate > awayAggregate ? firstLeg.homeTeamId : firstLeg.awayTeamId;
  }
  const penalties = returnLeg.result.penalties;
  if (!penalties || penalties.homeGoals === penalties.awayGoals) return undefined;
  return penalties.homeGoals > penalties.awayGoals
    ? returnLeg.homeTeamId
    : returnLeg.awayTeamId;
}

function makeFixture(
  prefix: string,
  phaseName: string,
  tieNumber: number,
  tie: Tie,
  returnLeg: boolean,
  resolution: KnockoutResolution | false,
): Fixture {
  return {
    id: `${prefix}-${phaseName}-${tieNumber}-${returnLeg ? "vuelta" : "ida"}`,
    homeTeamId: returnLeg ? tie.awayTeamId : tie.homeTeamId,
    awayTeamId: returnLeg ? tie.homeTeamId : tie.awayTeamId,
    ...(resolution ? { knockoutResolution: resolution } : {}),
  };
}

function reconcileStageMatchday(
  current: Tournament,
  regularMatchdays: readonly Matchday[],
  spec: StageSpec,
  ties: readonly (Tie | undefined)[],
): Matchday {
  const phaseName = `${PLAYOFF_PREFIX} · ${spec.name}${spec.returnLeg ? " · Vuelta" : " · Ida"}`;
  const previousFixtures = current.matchdays.find(({ phaseName: name }) => name === phaseName)?.fixtures
    ?? current.matchdays.find(day => isStagePhase(day, spec.name, spec.returnLeg))?.fixtures
    ?? [];
  const fixtures: Fixture[] = [];
  const usedTeams = new Set<string>();
  // Imported fixtures are never rewritten: a computed tie that disagrees with them is dropped instead.
  const officialFixtures = previousFixtures.filter(isOfficialFixture);
  const involves = (fixture: Fixture, teamIds: readonly string[]) =>
    teamIds.includes(fixture.homeTeamId) || teamIds.includes(fixture.awayTeamId);

  ties.forEach((tie, index) => {
    if (!tie || tie.homeTeamId === tie.awayTeamId) return;
    if (usedTeams.has(tie.homeTeamId) || usedTeams.has(tie.awayTeamId)) return;

    const candidate = makeFixture(current.id, spec.name, index + 1, tie, spec.returnLeg, spec.resolution);
    const previous = previousFixtures.find(({ id }) => id === candidate.id)
      ?? previousFixtures.find(fixture => fixture.homeTeamId === candidate.homeTeamId
        && fixture.awayTeamId === candidate.awayTeamId);
    const samePair = previous?.homeTeamId === candidate.homeTeamId && previous.awayTeamId === candidate.awayTeamId;
    if (previous && isOfficialFixture(previous) && !samePair) return;
    if (officialFixtures.some(official => official !== previous
      && involves(official, [candidate.homeTeamId, candidate.awayTeamId]))) return;
    usedTeams.add(tie.homeTeamId);
    usedTeams.add(tie.awayTeamId);
    const reconciled = previous
      ? reconcileFixtureParticipants(previous, candidate.homeTeamId, candidate.awayTeamId)
      : candidate;
    if (!reconciled) return;
    fixtures.push({
      ...reconciled,
      ...(spec.resolution ? { knockoutResolution: spec.resolution } : {}),
    });
  });
  for (const official of officialFixtures) {
    if (fixtures.some(({ id }) => id === official.id)
      || usedTeams.has(official.homeTeamId) || usedTeams.has(official.awayTeamId)) continue;
    usedTeams.add(official.homeTeamId);
    usedTeams.add(official.awayTeamId);
    fixtures.push({ ...official, ...(spec.resolution ? { knockoutResolution: spec.resolution } : {}) });
  }

  return {
    number: regularMatchdays.length + spec.leg - 1,
    leg: spec.leg,
    phaseName,
    fixtures,
  };
}

function removeStalePlayoff(tournament: Tournament): Tournament {
  const matchdays = tournament.matchdays.filter((matchday) => !isPlayoffMatchday(matchday));
  if (matchdays.length === tournament.matchdays.length && tournament.format !== "staged") {
    return tournament;
  }
  return {
    ...tournament,
    format: "round-robin",
    legs: Math.max(1, ...matchdays.map(({ leg }) => leg)),
    matchdays: matchdays.map(({ phaseName: _phaseName, ...matchday }) => matchday),
  };
}

/** Liga de Ascenso (any season) with the Liguilla (2.º–8.º) configured in its placement rules. */
export function isChileanAscenso(tournament: Tournament): boolean {
  return competitionOf(tournament) === ASCENSO_COMPETITION_ID
    && tournament.placementRules?.playoffPlaces?.from === 2
    && tournament.placementRules.playoffPlaces.to === 8
    && hasValidTeams(tournament.teams);
}

/** Regular-phase matchdays of the Liga de Ascenso (without the Liguilla). */
export function chileanAscensoRegularMatchdays(tournament: Tournament): readonly Matchday[] {
  return tournament.matchdays.filter(isRegularMatchday);
}

interface AscensoBracket {
  readonly regularMatchdays: readonly Matchday[];
  readonly quarterfinals: readonly Tie[];
  readonly semifinals: readonly (Tie | undefined)[];
  readonly final: readonly Tie[];
  readonly finalWinner?: string;
}

/**
 * Winner of the single title-decider (Bases Primera B 2026, art. 83 b–d) between the
 * two first-placed clubs, in either home/away order; undefined while undecided.
 */
function getTitleDefinitionWinner(tournament: Tournament, first: string, second: string): string | undefined {
  const definitionDay = tournament.matchdays.find(day =>
    normalizeTeamName(day.phaseName ?? "") === normalizeTeamName(TITLE_PHASE));
  const fixture = definitionDay?.fixtures[0];
  const result = fixture?.result;
  if (!definitionDay || !fixture || !result
    || [fixture.homeTeamId, fixture.awayTeamId].sort().join("|") !== [first, second].sort().join("|")
    || !isValidFixtureResult(tournament, definitionDay, fixture)) return undefined;
  return titleDefinitionResultWinner(fixture, result);
}

/** What the published Liguilla says about the title decider between the two leaders. */
export interface ChileanAscensoPublishedTitleOutcome {
  readonly winnerTeamId: string;
  readonly loserTeamId: string;
  /** Imported semifinal that places the loser in the Liguilla. */
  readonly evidenceFixtureId: string;
}

/**
 * Art. 83: the decider's loser enters the Liguilla directly in the semifinals. An imported
 * semifinal with one of the two leaders therefore tells who won the decider.
 */
function publishedTitleOutcome(
  tournament: Tournament,
  first: string,
  second: string,
): ChileanAscensoPublishedTitleOutcome | undefined {
  const evidence = tournament.matchdays
    .filter(day => isStagePhase(day, "Semifinal", false) || isStagePhase(day, "Semifinal", true))
    .flatMap(({ fixtures }) => fixtures)
    .filter(isOfficialFixture);
  const losers = new Map<string, string>();
  for (const fixture of evidence) {
    for (const teamId of [fixture.homeTeamId, fixture.awayTeamId]) {
      if ((teamId === first || teamId === second) && !losers.has(teamId)) losers.set(teamId, fixture.id);
    }
  }
  if (losers.size !== 1) return undefined;
  const [[loserTeamId, evidenceFixtureId]] = [...losers];
  return { winnerTeamId: loserTeamId === first ? second : first, loserTeamId, evidenceFixtureId };
}

function tiedLeaders(tournament: Tournament): readonly [string, string] | undefined {
  const regular = tournament.matchdays.filter(isRegularMatchday);
  if (!hasCompleteRoundRobin(tournament, regular)) return undefined;
  const standings = calculateStandings({ ...tournament, matchdays: regular });
  return standings.length > 1 && standings[0].points === standings[1].points
    ? [standings[0].teamId, standings[1].teamId]
    : undefined;
}

/** Decider outcome implied by the imported Liguilla; undefined if no imported semifinal shows it. */
export function getChileanAscensoPublishedTitleOutcome(
  tournament: Tournament,
): ChileanAscensoPublishedTitleOutcome | undefined {
  if (!isChileanAscenso(tournament)) return undefined;
  const leaders = tiedLeaders(tournament);
  return leaders ? publishedTitleOutcome(tournament, leaders[0], leaders[1]) : undefined;
}

/** The title-decider fixture (published, supplemented or generated), if the season has one. */
export function getChileanAscensoTitleDefinitionFixture(tournament: Tournament): Fixture | undefined {
  if (!isChileanAscenso(tournament)) return undefined;
  return tournament.matchdays.find(day =>
    normalizeTeamName(day.phaseName ?? "") === normalizeTeamName(TITLE_PHASE))?.fixtures[0];
}

/** Winner of a single-match decider result (regulation, then penalties); undefined if undecided. */
export function titleDefinitionResultWinner(
  fixture: Pick<Fixture, "homeTeamId" | "awayTeamId">,
  result: MatchResult,
): string | undefined {
  if (result.homeGoals !== result.awayGoals) {
    return result.homeGoals > result.awayGoals ? fixture.homeTeamId : fixture.awayTeamId;
  }
  const penalties = result.penalties;
  if (!penalties || penalties.homeGoals === penalties.awayGoals) return undefined;
  return penalties.homeGoals > penalties.awayGoals ? fixture.homeTeamId : fixture.awayTeamId;
}

/** "La Liguilla publicada ya incluye a San Luis en semifinales, así que Cobreloa ganó la definición." */
export function describeChileanAscensoPublishedTitleOutcome(
  tournament: Tournament,
  outcome: ChileanAscensoPublishedTitleOutcome,
): string {
  const name = (teamId: string) => tournament.teams.find(({ id }) => id === teamId)?.name ?? teamId;
  return `La Liguilla publicada ya incluye a ${name(outcome.loserTeamId)} en semifinales, así que ${name(outcome.winnerTeamId)} ganó la definición.`;
}

function computeBracket(tournament: Tournament): AscensoBracket | undefined {
  const regularMatchdays = tournament.matchdays.filter(isRegularMatchday);
  if (!hasCompleteRoundRobin(tournament, regularMatchdays)) return undefined;
  const standings = calculateStandings({ ...tournament, matchdays: regularMatchdays });
  if (standings.length < 8) return undefined;
  const seeds = standings.slice(0, 8).map(({ teamId }) => teamId);
  const tiedForFirst = standings.length > 1 && standings[0].points === standings[1].points;
  // The imported Liguilla prevails over a decider result that contradicts it.
  const titleWinner = tiedForFirst
    ? publishedTitleOutcome(tournament, seeds[0], seeds[1])?.winnerTeamId
      ?? getTitleDefinitionWinner(tournament, seeds[0], seeds[1])
    : undefined;
  const quarterfinals: Tie[] = [
    { homeTeamId: seeds[7], awayTeamId: seeds[2] },
    { homeTeamId: seeds[6], awayTeamId: seeds[3] },
    { homeTeamId: seeds[5], awayTeamId: seeds[4] },
  ];
  const quarterfinalWinners = quarterfinals.map((tie) =>
    getTieWinner(tournament, tournament.matchdays, "Cuartos de final", tie),
  );
  const titleLoser = tiedForFirst && titleWinner ? (titleWinner === seeds[0] ? seeds[1] : seeds[0]) : undefined;
  const topSeed = tiedForFirst ? titleLoser : seeds[1];
  const availableWinners = quarterfinalWinners.filter((id): id is string => !!id);
  const lowestWinner = availableWinners.length === 3
    ? [...availableWinners].sort((a, b) => seeds.indexOf(b) - seeds.indexOf(a))[0]
    : undefined;
  const otherWinners = lowestWinner
    ? availableWinners.filter(id => id !== lowestWinner)
    : [];
  const directSeed = topSeed;
  const semifinalPairs: (readonly [string, string] | undefined)[] = [
    directSeed && lowestWinner ? [directSeed, lowestWinner] : undefined,
    otherWinners.length === 2 ? [otherWinners[0], otherWinners[1]] : undefined,
  ];
  const semifinals: (Tie | undefined)[] = semifinalPairs.map(pair => !pair ? undefined
    : seeds.indexOf(pair[0]) > seeds.indexOf(pair[1])
      ? { homeTeamId: pair[0], awayTeamId: pair[1] }
      : { homeTeamId: pair[1], awayTeamId: pair[0] });
  while (semifinals.length < 2) semifinals.push(undefined);
  const semifinalWinners = semifinals.map((tie) =>
    tie ? getTieWinner(tournament, tournament.matchdays, "Semifinal", tie) : undefined,
  );
  const final: Tie[] = semifinalWinners[0] && semifinalWinners[1]
    ? [seeds.indexOf(semifinalWinners[0]) > seeds.indexOf(semifinalWinners[1])
      ? { homeTeamId: semifinalWinners[0], awayTeamId: semifinalWinners[1] }
      : { homeTeamId: semifinalWinners[1], awayTeamId: semifinalWinners[0] }]
    : [];
  const finalWinner = final[0] ? getTieWinner(tournament, tournament.matchdays, "Final", final[0]) : undefined;
  return { regularMatchdays, quarterfinals, semifinals, final, ...(finalWinner ? { finalWinner } : {}) };
}

/** Winner of the Liguilla final (aggregate, then extra time and penalties in the return leg); undefined while undecided. */
export function getChileanAscensoPlayoffWinner(tournament: Tournament): string | undefined {
  return isChileanAscenso(tournament) ? computeBracket(tournament)?.finalWinner : undefined;
}

export function getChileanAscensoTitleWinner(tournament: Tournament): string | undefined {
  if (!isChileanAscenso(tournament)) return undefined;
  const regular = chileanAscensoRegularMatchdays(tournament);
  if (!hasCompleteRoundRobin(tournament, regular)) return undefined;
  const standings = calculateStandings({ ...tournament, matchdays: regular });
  if (standings.length < 2 || standings[0].points !== standings[1].points) return standings[0]?.teamId;
  // The title needs the decider played; a recorded result that contradicts the imported Liguilla yields to it.
  const recorded = getTitleDefinitionWinner(tournament, standings[0].teamId, standings[1].teamId);
  return recorded && (publishedTitleOutcome(tournament, standings[0].teamId, standings[1].teamId)?.winnerTeamId ?? recorded);
}

export function advanceChileanAscensoPlayoff(tournament: Tournament): Tournament {
  if (!isChileanAscenso(tournament)) return tournament;
  // Keep published fixture ids and schedules while resolving their winners by participants.
  const bracket = computeBracket(tournament);
  if (!bracket) return removeStalePlayoff(tournament);
  const { regularMatchdays, quarterfinals, semifinals, final } = bracket;

  const regular = regularMatchdays.map((matchday) => ({
    ...matchday,
    leg: 1,
    phaseName: REGULAR_PHASE,
  }));
  const standings = calculateStandings({ ...tournament, matchdays: regularMatchdays });
  const needsTitleDefinition = standings.length > 1 && standings[0].points === standings[1].points;
  const hasPublishedTitleDefinition = tournament.matchdays.some(day =>
    normalizeTeamName(day.phaseName ?? "") === normalizeTeamName(TITLE_PHASE));
  const generatedDefinition: Matchday | undefined = needsTitleDefinition && !hasPublishedTitleDefinition
    ? { number: regularMatchdays.length + 1, leg: 1, phaseName: TITLE_PHASE, fixtures: [{
      id: `${tournament.id}-definicion-titulo-1`,
      homeTeamId: standings[0].teamId,
      awayTeamId: standings[1].teamId,
      knockoutResolution: "penalties",
    }] }
    : undefined;
  const publishedDefinition = needsTitleDefinition && !generatedDefinition
    ? tournament.matchdays.find(day => normalizeTeamName(day.phaseName ?? "") === normalizeTeamName(TITLE_PHASE))
    : undefined;
  // A published decider keeps its fixtures (ids, result, schedule) but takes the same place as a generated one.
  const definition = generatedDefinition ?? (publishedDefinition
    ? { ...publishedDefinition, number: regularMatchdays.length + 1, leg: 1, phaseName: TITLE_PHASE }
    : undefined);
  const playoffMatchdays = stages.map((spec) => reconcileStageMatchday(
    tournament,
    regularMatchdays,
    spec,
    spec.name === "Cuartos de final"
      ? quarterfinals
      : spec.name === "Semifinal"
        ? semifinals
        : final,
  ));
  const matchdays = [...regular, ...(definition ? [definition] : []), ...playoffMatchdays];
  if (
    JSON.stringify(matchdays) === JSON.stringify(tournament.matchdays)
    && tournament.format === "staged"
    && tournament.legs === stages[stages.length - 1].leg
  ) {
    return tournament;
  }
  return {
    ...tournament,
    format: "staged",
    legs: stages[stages.length - 1].leg,
    matchdays,
    rulesNote: tournament.rulesNote?.includes(FORMAT_NOTE)
      ? tournament.rulesNote
      : [tournament.rulesNote, FORMAT_NOTE].filter(Boolean).join(" "),
  };
}
