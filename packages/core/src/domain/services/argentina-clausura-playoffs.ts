import { DomainError } from "../domain-error.js";
import type { Fixture, Matchday, Tournament } from "../entities/tournament";
import { calculateStandings } from "./standings";
import { isValidFixtureResult } from "./match-result-validation";
import { validateFixturePairings } from "./fixture-pairing-validation";
import { argentinaLeagueFormat, isLigaProfesional, LPF_CLUBS } from "./argentina-league-format";
import {
  reconcileFixtureParticipants,
  reconcileFixturesWithAdvancers,
} from "./knockout-fixture-reconciliation";

const stageNames = [
  "Octavos de final",
  "Cuartos de final",
  "Semifinales",
  "Final",
] as const;

type TeamPair = readonly [string, string];

/**
 * Octavos in bracket order, so that each later round pairs consecutive winners.
 * 2026 (art. 8.2–8.4): P1 1A–8B, P2 1B–8A, P3 2A–7B, P4 2B–7A, P5 3A–6B, P6 3B–6A, P7 4A–5B, P8 4B–5A;
 * cuartos C1 = P1–P8, C2 = P2–P7, C3 = P3–P6, C4 = P4–P5; semifinales C1–C4 and C2–C3.
 */
function createZoneRoundOf16Pairs(
  zoneA: readonly string[],
  zoneB: readonly string[],
): TeamPair[] {
  const p = [
    [zoneA[0], zoneB[7]], [zoneB[0], zoneA[7]], [zoneA[1], zoneB[6]], [zoneB[1], zoneA[6]],
    [zoneA[2], zoneB[5]], [zoneB[2], zoneA[5]], [zoneA[3], zoneB[4]], [zoneB[3], zoneA[4]],
  ] as TeamPair[];
  return [p[0], p[7], p[3], p[4], p[1], p[6], p[2], p[5]];
}

/**
 * From 2027 (LPF note of 29-10-2026): 1.º–16.º, 2.º–15.º… of the tournament table. The fixed bracket from the
 * quarter-finals (1–16 with 8–9, and so on) is the approved provisional base.
 */
function createTableRoundOf16Pairs(table: readonly string[]): TeamPair[] {
  return [[1, 16], [8, 9], [4, 13], [5, 12], [2, 15], [7, 10], [3, 14], [6, 11]]
    .map(([home, away]) => [table[home - 1], table[away - 1]] as TeamPair);
}

function getKnockoutScore(fixture: Fixture): readonly [number, number] | undefined {
  const result = fixture.result;
  if (!result) return undefined;
  return [
    result.homeGoals + (result.extraTime?.homeGoals ?? 0),
    result.awayGoals + (result.extraTime?.awayGoals ?? 0),
  ];
}

function findFixtureForPair(
  fixtures: readonly Fixture[],
  [firstTeamId, secondTeamId]: TeamPair,
): Fixture | undefined {
  return fixtures.find((fixture) =>
    (fixture.homeTeamId === firstTeamId && fixture.awayTeamId === secondTeamId)
    || (fixture.homeTeamId === secondTeamId && fixture.awayTeamId === firstTeamId),
  );
}

function getWinner(fixture: Fixture): string {
  if (!fixture.result) {
    throw new DomainError(`El partido ${fixture.id} aún no tiene resultado.`);
  }
  const winner = getCompletedFixtureWinner(fixture);
  if (!winner) {
    throw new DomainError(`El partido ${fixture.id} está empatado y no tiene una definición válida.`);
  }
  return winner;
}

function getCompletedFixtureWinner(fixture: Fixture): string | undefined {
  const score = getKnockoutScore(fixture);
  if (!score) return undefined;
  if (score[0] > score[1]) return fixture.homeTeamId;
  if (score[1] > score[0]) return fixture.awayTeamId;
  const penalties = fixture.result?.penalties;
  if (!penalties || penalties.homeGoals === penalties.awayGoals) return undefined;
  return penalties.homeGoals > penalties.awayGoals
    ? fixture.homeTeamId
    : fixture.awayTeamId;
}

function getAdvancers(
  tournament: Tournament,
  matchdays: readonly Matchday[],
  unresolvedTeamIds: ReadonlySet<string>,
): Map<string, string | undefined> {
  const advancingTeams = new Map<string, string | undefined>();
  for (const teamId of unresolvedTeamIds) advancingTeams.set(teamId, undefined);

  for (const matchday of matchdays) {
    for (const fixture of matchday.fixtures) {
      const winner = isValidFixtureResult(tournament, matchday, fixture)
        ? getCompletedFixtureWinner(fixture)
        : undefined;
      advancingTeams.set(fixture.homeTeamId, winner);
      advancingTeams.set(fixture.awayTeamId, winner);
    }
  }
  return advancingTeams;
}

/** Consecutive winners meet; the better placed in the regular phase plays at home (arts. 8.2.1–8.4.1, 8.5.1). */
function createNextRoundPairs(winners: readonly string[], better: (first: string, second: string) => number): TeamPair[] {
  const pairs: TeamPair[] = [];
  for (let index = 0; index + 1 < winners.length; index += 2) {
    const [first, second] = [winners[index], winners[index + 1]];
    pairs.push(better(first, second) <= 0 ? [first, second] : [second, first]);
  }
  return pairs;
}

function reconcileFixturesWithPairs(
  fixtures: readonly Fixture[],
  pairs: readonly TeamPair[],
  half: "Apertura" | "Clausura",
  phaseName: string,
  season?: number,
): { fixtures: Fixture[]; unresolvedTeamIds: Set<string> } {
  const unresolvedTeamIds = new Set<string>();
  // Published games are chronological, whereas pairs are in bracket order.
  // Reserve existing pairings before reusing any slot for changed participants.
  const matching = pairs.map(([home, away]) => fixtures.find(f => f.homeTeamId === home && f.awayTeamId === away));
  const reserved = new Set(matching.flatMap(f => f ? [f.id] : []));
  const used = new Set<string>();
  const reconciledFixtures = pairs.map(([homeTeamId, awayTeamId], index) => {
    const fallback = fixtures[index] && !reserved.has(fixtures[index].id) && !used.has(fixtures[index].id)
      ? fixtures[index] : fixtures.find(f => !reserved.has(f.id) && !used.has(f.id));
    const existing = matching[index] ?? fallback;
    if (existing) used.add(existing.id);
    if (existing) {
      if (existing.homeTeamId !== homeTeamId) unresolvedTeamIds.add(existing.homeTeamId);
      if (existing.awayTeamId !== awayTeamId) unresolvedTeamIds.add(existing.awayTeamId);
      return reconcileFixtureParticipants(existing, homeTeamId, awayTeamId)
        ?? createFixture(half, phaseName, index, homeTeamId, awayTeamId, season);
    }
    return createFixture(half, phaseName, index, homeTeamId, awayTeamId, season);
  });
  return { fixtures: reconciledFixtures, unresolvedTeamIds };
}

function distributeStageFixtures(
  matchdays: readonly Matchday[],
  fixtures: readonly Fixture[],
): Matchday[] {
  const fixturesById = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
  const usedIds = new Set<string>();
  const distributed = matchdays.map((matchday) => ({
    ...matchday,
    fixtures: matchday.fixtures.flatMap((fixture) => {
      const updated = fixturesById.get(fixture.id);
      if (!updated) return [];
      usedIds.add(updated.id);
      return [updated];
    }),
  }));
  const remaining = fixtures.filter((fixture) => !usedIds.has(fixture.id));
  if (remaining.length > 0 && distributed.length > 0) {
    const last = distributed.length - 1;
    distributed[last] = {
      ...distributed[last],
      fixtures: [...distributed[last].fixtures, ...remaining],
    };
  }
  return distributed;
}

function replaceStageMatchdays(
  matchdays: readonly Matchday[],
  phaseName: string,
  replacements: readonly Matchday[],
): Matchday[] {
  const firstIndex = matchdays.findIndex((matchday) => matchday.phaseName === phaseName);
  if (firstIndex < 0) return [...matchdays, ...replacements];
  const result: Matchday[] = [];
  let inserted = false;
  for (let index = 0; index < matchdays.length; index += 1) {
    const matchday = matchdays[index];
    if (matchday.phaseName !== phaseName) {
      result.push(matchday);
    } else if (!inserted) {
      result.push(...replacements);
      inserted = true;
    }
  }
  return result;
}

function createFixture(
  half: "Apertura" | "Clausura",
  phaseName: string,
  index: number,
  homeTeamId: string,
  awayTeamId: string,
  season = 2026,
): Fixture {
  const stageIndex = stageNames.findIndex((stageName) => phaseName.endsWith(stageName));
  const stageId = ["octavos", "cuartos", "semifinales", "final"][stageIndex];
  return {
    id: `arg-${season}-${half.toLowerCase()}-${stageId}-${index + 1}`,
    homeTeamId,
    awayTeamId,
    knockoutResolution: "extra-time-then-penalties",
  };
}

function getCompletedWinners(
  tournament: Tournament,
  matchdays: readonly Matchday[],
  pairs: readonly TeamPair[],
): string[] | undefined {
  const fixtures = matchdays.flatMap((matchday) => matchday.fixtures);
  if (
    fixtures.length !== pairs.length
    || matchdays.some((matchday) => matchday.fixtures.some((fixture) =>
      !isValidFixtureResult(tournament, matchday, fixture),
    ))
  ) {
    return undefined;
  }

  return pairs.map((pair) => {
    const fixture = findFixtureForPair(fixtures, pair);
    if (!fixture) {
      throw new DomainError("Los partidos del cuadro del Clausura no coinciden con sus cruces.");
    }
    return getWinner(fixture);
  });
}

function createMatchday(
  tournament: Tournament,
  half: "Apertura" | "Clausura",
  phaseName: string,
  pairs: readonly TeamPair[],
): Matchday {
  const nextLeg = Math.max(0, ...tournament.matchdays.map((matchday) => matchday.leg)) + 1;
  return {
    number: 1,
    leg: nextLeg,
    phaseName,
    fixtures: reconcileFixturesWithPairs([], pairs, half, phaseName, tournament.season).fixtures,
  };
}

function getRegularPhase(tournament: Tournament, half: "Apertura" | "Clausura"): Matchday[] {
  return tournament.matchdays.filter(
    (matchday) => matchday.phaseName === `Torneo ${half} · Fase regular`,
  );
}

function clearUnresolvedPlayoffFixtures(
  tournament: Tournament,
  half: "Apertura" | "Clausura",
): Tournament {
  const playoffPhaseNames = new Set(stageNames.map((stageName) =>
    `Torneo ${half} · ${stageName}`,
  ));
  const participantIds = new Set(tournament.matchdays
    .filter((matchday) => playoffPhaseNames.has(matchday.phaseName ?? ""))
    .flatMap(({ fixtures }) => fixtures.flatMap(({ homeTeamId, awayTeamId }) => [
      homeTeamId,
      awayTeamId,
    ])));
  if (participantIds.size === 0) return tournament;
  const unresolvedParticipants = new Map<string, string | undefined>(
    [...participantIds].map((teamId) => [teamId, undefined]),
  );
  let changed = false;
  const matchdays = tournament.matchdays.map((matchday) => {
    if (!playoffPhaseNames.has(matchday.phaseName ?? "")) return matchday;
    const reconciled = reconcileFixturesWithAdvancers(matchday.fixtures, unresolvedParticipants);
    if (reconciled.fixtures.length === matchday.fixtures.length) return matchday;
    changed = true;
    return { ...matchday, fixtures: reconciled.fixtures };
  });
  return changed ? { ...tournament, matchdays } : tournament;
}

export function advanceArgentinaPlayoffs(
  tournament: Tournament,
  half: "Apertura" | "Clausura",
): Tournament {
  if (!isLigaProfesional(tournament)) return tournament;
  const seeding = argentinaLeagueFormat(tournament) === "zones"
    ? zoneSeeding(tournament, half) : tableSeeding(tournament, half);
  if (seeding === "incomplete") return clearUnresolvedPlayoffFixtures(tournament, half);
  if (!seeding) return tournament;
  const { roundOf16, better } = seeding;

  let updatedTournament = tournament;
  let unresolvedTeamIds = new Set<string>();
  let previousRoundWinners: string[] | undefined;
  let previousRoundMatchdays: Matchday[] | undefined;
  for (let roundIndex = 0; roundIndex < stageNames.length; roundIndex += 1) {
    const phaseName = `Torneo ${half} · ${stageNames[roundIndex]}`;
    let matchdays = updatedTournament.matchdays.filter(
      (matchday) => matchday.phaseName === phaseName,
    );
    let pairs = roundIndex === 0
      ? roundOf16
      : previousRoundWinners
        ? createNextRoundPairs(previousRoundWinners, better)
        : [];

    if (roundIndex > 0 && matchdays.length > 0 && previousRoundMatchdays) {
      const advancingTeams = getAdvancers(tournament, previousRoundMatchdays, unresolvedTeamIds);
      const reconciledFixtures = reconcileFixturesWithAdvancers(
        matchdays.flatMap((matchday) => matchday.fixtures),
        advancingTeams,
      );
      for (const teamId of reconciledFixtures.unresolvedTeamIds) {
        unresolvedTeamIds.add(teamId);
      }
      matchdays = distributeStageFixtures(matchdays, reconciledFixtures.fixtures);
    }

    // Published later rounds define their own bracket order. Preserve those
    // pairings when they consist exactly of the qualified winners, once each.
    // Reconciliation above still replaces an eliminated participant and clears
    // its old result; local planning retains the existing pairing algorithm.
    if (roundIndex > 0 && previousRoundWinners) {
      const published = matchdays.flatMap(day => day.fixtures);
      const participants = published.flatMap(f => [f.homeTeamId, f.awayTeamId]);
      const qualified = new Set(previousRoundWinners);
      if (published.length === pairs.length && published.every(f => f.id.startsWith("official-"))
        && participants.length === qualified.size && new Set(participants).size === participants.length
        && participants.every(id => qualified.has(id))) {
        pairs = published.map(f => [f.homeTeamId, f.awayTeamId] as TeamPair);
      }
    }

    if (pairs.length > 0) {
      if (matchdays.length === 0) {
        matchdays = [createMatchday(updatedTournament, half, phaseName, pairs)];
      } else {
        const reconciled = reconcileFixturesWithPairs(
          matchdays.flatMap((matchday) => matchday.fixtures),
          pairs,
          half,
          phaseName,
          updatedTournament.season,
        );
        for (const teamId of reconciled.unresolvedTeamIds) {
          unresolvedTeamIds.add(teamId);
        }
        matchdays = distributeStageFixtures(matchdays, reconciled.fixtures);
      }
      updatedTournament = {
        ...updatedTournament,
        legs: Math.max(updatedTournament.legs, ...matchdays.map(({ leg }) => leg)),
        matchdays: replaceStageMatchdays(updatedTournament.matchdays, phaseName, matchdays),
      };
    } else if (matchdays.length > 0 && roundIndex > 0 && previousRoundMatchdays) {
      updatedTournament = {
        ...updatedTournament,
        matchdays: replaceStageMatchdays(updatedTournament.matchdays, phaseName, matchdays),
      };
    }

    previousRoundWinners = pairs.length > 0
      ? getCompletedWinners(updatedTournament, matchdays, pairs)
      : undefined;
    previousRoundMatchdays = matchdays;
  }

  return updatedTournament;
}

interface PlayoffSeeding {
  readonly roundOf16: TeamPair[];
  /** Negative when the first team is better placed in the regular phase. */
  readonly better: (first: string, second: string) => number;
}

function regularPhaseIssues(tournament: Tournament, regularMatchdays: readonly Matchday[]) {
  return validateFixturePairings(
    regularMatchdays.map((matchday) => ({
      number: matchday.number,
      leg: matchday.leg,
      phaseName: matchday.phaseName,
      fixtures: matchday.fixtures.map((fixture) => ({
        ...fixture,
        homeTeamName: tournament.teams.find(({ id }) => id === fixture.homeTeamId)?.name,
        awayTeamName: tournament.teams.find(({ id }) => id === fixture.awayTeamId)?.name,
      })),
    })),
    {
      format: "staged",
      singleMeetingPhaseNames: regularMatchdays.flatMap(({ phaseName }) =>
        phaseName ? [phaseName] : [],
      ),
    },
  );
}

function regularPhaseComplete(tournament: Tournament, regularMatchdays: readonly Matchday[], days: number, fixtures: number): boolean {
  return regularMatchdays.length === days
    && regularMatchdays.reduce((count, matchday) => count + matchday.fixtures.length, 0) === fixtures
    && regularPhaseIssues(tournament, regularMatchdays).length === 0
    && regularMatchdays.every((matchday) => matchday.fixtures.every((fixture) =>
      isValidFixtureResult(tournament, matchday, fixture),
    ));
}

/** 2026: two zones of 15, 16 fechas (art. 8.1); the eight best of each zone. */
function zoneSeeding(tournament: Tournament, half: "Apertura" | "Clausura"): PlayoffSeeding | "incomplete" | undefined {
  const regularMatchdays = getRegularPhase(tournament, half);
  const zoneA = tournament.teams.filter((team) => team.groupName === "Zona A");
  const zoneB = tournament.teams.filter((team) => team.groupName === "Zona B");
  if (zoneA.length !== 15 || zoneB.length !== 15) return undefined;
  if (!regularPhaseComplete(tournament, regularMatchdays, 16, zoneA.length * (zoneA.length + 1))) return "incomplete";
  const standingsTournament: Tournament = { ...tournament, matchdays: regularMatchdays };
  const tables = [zoneA, zoneB].map(teams => calculateStandings({ ...standingsTournament, teams }));
  const zoneAStandings = tables[0].slice(0, 8), zoneBStandings = tables[1].slice(0, 8);
  if (zoneAStandings.length !== 8 || zoneBStandings.length !== 8) return undefined;
  // Art. 8.5.1: same position in both zones → art. 10 a), b) (goal difference, goals for); fair play and draw are not computed.
  const rank = new Map(tables.flatMap(table => table.map((row, index) => [row.teamId, [index, -row.points, -row.goalDifference, -row.goalsFor]] as const)));
  const better = (first: string, second: string) => {
    const [a, b] = [rank.get(first) ?? [], rank.get(second) ?? []];
    for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return a[index] - b[index];
    return 0;
  };
  return {
    roundOf16: createZoneRoundOf16Pairs(zoneAStandings.map(row => row.teamId), zoneBStandings.map(row => row.teamId)),
    better,
  };
}

/** From 2027: one table of 30, 15 fechas per tournament; the 16 best of that tournament's table. */
function tableSeeding(tournament: Tournament, half: "Apertura" | "Clausura"): PlayoffSeeding | "incomplete" | undefined {
  const regularMatchdays = getRegularPhase(tournament, half);
  if (tournament.teams.length !== LPF_CLUBS || regularMatchdays.length === 0) return undefined;
  if (!regularPhaseComplete(tournament, regularMatchdays, 15, 15 * LPF_CLUBS / 2)) return "incomplete";
  const table = calculateStandings({ ...tournament, matchdays: regularMatchdays }).map(row => row.teamId);
  const position = new Map(table.map((teamId, index) => [teamId, index]));
  return {
    roundOf16: createTableRoundOf16Pairs(table.slice(0, 16)),
    better: (first, second) => (position.get(first) ?? 99) - (position.get(second) ?? 99),
  };
}

export function advanceArgentinaClausuraPlayoffs(tournament: Tournament): Tournament {
  return advanceArgentinaPlayoffs(tournament, "Clausura");
}

export function advanceArgentinaPlayoffProgress(tournament: Tournament): Tournament {
  return advanceArgentinaPlayoffs(
    advanceArgentinaPlayoffs(tournament, "Apertura"),
    "Clausura",
  );
}
