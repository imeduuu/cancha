import { beforeAll, describe, expect, it } from "vitest";
import type { Matchday, Tournament } from "../../domain/entities/tournament";
import type { Team } from "../../domain/entities/team";
import { InMemoryTournamentRepository } from "../services/in-memory-library";
import { generateRoundRobinSchedule } from "../../domain/services/round-robin-scheduler";
import { divisionFixture } from "../../domain/services/second-division-test-fixtures";
import { advanceSecondDivision, getDivisionOutcome } from "../../domain/services/second-division-progression";
import { advanceArgentinaPlayoffs } from "../../domain/services/argentina-clausura-playoffs";
import { getDivisionTransition } from "../../domain/services/division-season-transition";
import { getArgentinaUpperOnlyTransition } from "../../domain/services/argentina-division-transition";
import { getArgentinaLeagueChampion, isArgentinaAnnualLeague } from "../../domain/services/argentina-league-champion";
import { validateTournamentIntegrity } from "../../domain/services/tournament-integrity";
import { calculateStandings } from "../../domain/services/standings";
import {
  argentinaLeagueFormat, generateArgentinaAnnualCalendar, isProvisionalLigaProfesional, LPF_2027_FORMAT_URL,
  parseRivalries, seasonRivalries, suggestNextRivalries, validateRivalries, type RivalryPair,
} from "../../domain/services/argentina-league-format";
import { getCompetitionRulesConfiguration } from "../../domain/services/competition-rules";
import { LPF_RULES_URL } from "../../domain/services/second-division-rules";
import { projectSeasonPlanning, type SeasonPlanningInput } from "../services/season-planning";
import { createLinkedDivisionSeasons, createUpperDivisionSeason } from "./create-linked-division-seasons";
import { confirmSeasonPlanning, reviewSeasonPlanning } from "./plan-season";
import { simulateChampionship } from "./simulate-championship";

const teams = (count: number, prefix = "Club"): Team[] => Array.from({ length: count }, (_, i) => ({ id: `u${i}`, name: `${prefix} ${i}` }));
const higherWins = (homeTeamId: string, awayTeamId: string) => Number(homeTeamId.slice(1)) < Number(awayTeamId.slice(1))
  ? { homeGoals: 2, awayGoals: 0 } : { homeGoals: 0, awayGoals: 2 };
function seeded(seed: number) {
  let state = seed;
  return () => { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296; };
}
function library(tournaments: Tournament[]) {
  return new InMemoryTournamentRepository({ tournaments, activity: [], activeTournamentId: null });
}
const pairKey = (a: string, b: string) => [a, b].sort().join("|");

/**
 * LPF 2026 as the regulation describes it (art. 8.1): zones of 15 (u0–u14 «Zona A», u15–u29 «Zona B»), each fecha
 * with the clásico of the two clubs left «libres», plus one fecha of interzonales; both tournaments and their finals played.
 */
function lpf2026(): Tournament {
  const all = teams(30).map((team, i) => ({ ...team, groupName: i < 15 ? "Zona A" : "Zona B" }));
  const [zoneA, zoneB] = [all.slice(0, 15), all.slice(15)];
  const roundsA = generateRoundRobinSchedule(zoneA, 1), roundsB = generateRoundRobinSchedule(zoneB, 1);
  const free = (round: Matchday, zone: readonly Team[]) => zone.find(team => !round.fixtures.some(f => f.homeTeamId === team.id || f.awayTeamId === team.id))!;
  const half = (name: "Apertura" | "Clausura", offset: number): Matchday[] => [
    ...roundsA.map((round, r) => ({ number: offset + r + 1, leg: name === "Apertura" ? 1 : 2, phaseName: `Torneo ${name} · Fase regular`,
      fixtures: [...round.fixtures, ...roundsB[r].fixtures, { id: "", homeTeamId: free(round, zoneA).id, awayTeamId: free(roundsB[r], zoneB).id }] })),
    { number: offset + 16, leg: name === "Apertura" ? 1 : 2, phaseName: `Torneo ${name} · Fase regular`,
      fixtures: zoneA.map((team, i) => ({ id: "", homeTeamId: team.id, awayTeamId: zoneB[(i + 7) % 15].id })) },
  ].map(day => ({ ...day, fixtures: day.fixtures.map((f, i) => ({ ...f, id: `${name}-${day.number}-${i}`,
    ...(name === "Clausura" ? { homeTeamId: f.awayTeamId, awayTeamId: f.homeTeamId } : {}),
    result: higherWins(name === "Clausura" ? f.awayTeamId : f.homeTeamId, name === "Clausura" ? f.homeTeamId : f.awayTeamId) })) }));
  const base: Tournament = { id: "arg-liga-profesional-2026", competitionId: "arg-liga-profesional", name: "Liga Profesional 2026",
    season: 2026, teams: all, createdAt: "2026-01-01T00:00:00Z", legs: 2, format: "staged", importCoverage: "complete",
    tieBreakers: ["goalDifference", "goalsFor", "headToHead"], matchdays: [...half("Apertura", 0), ...half("Clausura", 16)] };
  return playAll(base);
}
/** Plays every pending playoff game with a home win until both finals are decided. */
function playAll(t: Tournament): Tournament {
  let current = t;
  for (let step = 0; step < 10; step += 1) {
    current = advanceArgentinaPlayoffs(advanceArgentinaPlayoffs(current, "Apertura"), "Clausura");
    const pending = current.matchdays.some(day => day.fixtures.some(f => !f.result));
    if (!pending) break;
    current = { ...current, matchdays: current.matchdays.map(day => ({ ...day,
      fixtures: day.fixtures.map(f => f.result ? f : { ...f, result: { homeGoals: 1, awayGoals: 0 } }) })) };
  }
  return current;
}
function history(source: Tournament): Tournament[] {
  return [2024, 2025].map(season => ({ ...source, id: `arg-liga-profesional-${season}`, season,
    matchdays: source.matchdays.filter(day => day.phaseName?.endsWith("Fase regular")) }));
}
function completeNacional(): Tournament {
  const fill = (t: Tournament, phase: string, draw = false) => advanceSecondDivision({ ...t, matchdays: t.matchdays.map(day =>
    day.phaseName === phase ? { ...day, fixtures: day.fixtures.map(f => ({ ...f, result: draw ? { homeGoals: 0, awayGoals: 0 }
      : { homeGoals: 1, awayGoals: 0 } })) } : day) });
  let low = fill(fill(advanceSecondDivision(divisionFixture("argentina")), "Final por el primer ascenso"), "Reducido · Primera fase");
  for (const stage of ["Cuartos de final", "Semifinales", "Final"])
    low = fill(fill(low, `Reducido · ${stage} · Ida`, true), `Reducido · ${stage} · Vuelta`);
  return { ...low, teams: low.teams.map(team => ({ ...team, name: `Nacional ${team.name}` })) };
}

describe("Reglamento LPF 2026", () => {
  it("registers the official regulation and its art. 10 tie-breakers", () => {
    const rules = getCompetitionRulesConfiguration("arg-liga-profesional-2026");
    expect(rules?.sourceUrls).toEqual([LPF_RULES_URL]);
    expect(rules?.verification.standings).toBe("verified");
    expect(rules?.tieBreakers).toEqual(["goalDifference", "goalsFor", "headToHead"]);
  });
  it("finds the clásicos of the clubs left «libres» (art. 8.1) and plays the octavos bracket of art. 8.2–8.4", () => {
    const source = lpf2026();
    expect(argentinaLeagueFormat(source)).toBe("zones");
    expect(seasonRivalries(source)).toHaveLength(15);
    const quarter = source.matchdays.find(day => day.phaseName === "Torneo Apertura · Cuartos de final")!;
    // Zone tables follow the team number (u0 first, u15 first): C1 = winner P1 (1A) vs winner P8 (4B), at 1A's ground.
    expect(quarter.fixtures[0]).toMatchObject({ homeTeamId: "u0", awayTeamId: "u18" });
    const semi = source.matchdays.find(day => day.phaseName === "Torneo Apertura · Semifinales")!;
    expect(semi.fixtures.map(f => [f.homeTeamId, f.awayTeamId])).toEqual([["u0", "u16"], ["u15", "u1"]]);
  });
});

describe("clásicos", () => {
  it("rejects repeated, unknown and missing clubs instead of choosing one", () => {
    const names = teams(4).map(team => team.name);
    expect(validateRivalries(parseRivalries("Club 0 vs Club 1\nClub 2 vs Club 3"), names)).toEqual([]);
    const issues = validateRivalries(parseRivalries("Club 0 vs Club 1\nClub 0 vs Club 3\nClub 9 vs Club 2"), names);
    expect(issues).toContain("Club 0 aparece en 2 clásicos; debe tener uno solo.");
    expect(issues).toContain("Línea 3: Club 9 no participa en la temporada nueva.");
    expect(issues).toContain("Se necesitan 2 clásicos (hay 3).");
    expect(validateRivalries(parseRivalries("Club 0 - Club 1"), names)[0]).toContain("«vs»");
  });
  it("gives each club that comes up the clásico of the relegated club in its position", () => {
    const source = lpf2026();
    const [relegatedPair] = seasonRivalries(source);
    const suggested = suggestNextRivalries(source, [relegatedPair[0]], ["Nuevo"]);
    expect(suggested).toContainEqual(["Nuevo", relegatedPair[1]]);
  });
});

describe("Liga Profesional 2027: 30 fechas sin zonas", () => {
  const clubs = teams(30);
  const rivalries: RivalryPair[] = clubs.slice(0, 15).map((team, i) => [team.name, clubs[29 - i].name]);
  const matchdays = generateArgentinaAnnualCalendar(clubs, rivalries, (() => { let i = 0; return () => `f${i++}`; })());

  it("plays 29 rivals once and the clásico twice, with the home team inverted in the Clausura", () => {
    expect(matchdays.map(day => [day.number, day.phaseName, day.fixtures.length]).slice(13, 17)).toEqual([
      [14, "Torneo Apertura · Fase regular", 15], [15, "Torneo Apertura · Fase regular", 15],
      [16, "Torneo Clausura · Fase regular", 15], [17, "Torneo Clausura · Fase regular", 15]]);
    expect(matchdays).toHaveLength(30);
    const meetings = new Map<string, number>();
    for (const f of matchdays.flatMap(day => day.fixtures)) meetings.set(pairKey(f.homeTeamId, f.awayTeamId), (meetings.get(pairKey(f.homeTeamId, f.awayTeamId)) ?? 0) + 1);
    expect(meetings.size).toBe(30 * 29 / 2);
    const twice = [...meetings].filter(([, count]) => count === 2).map(([key]) => key).sort();
    expect(twice).toEqual(clubs.slice(0, 15).map((team, i) => pairKey(team.id, clubs[29 - i].id)).sort());
    for (const half of ["Apertura", "Clausura"]) {
      const played = clubs.map(team => matchdays.filter(day => day.phaseName === `Torneo ${half} · Fase regular`)
        .flatMap(day => day.fixtures).filter(f => f.homeTeamId === team.id || f.awayTeamId === team.id).length);
      expect(new Set(played)).toEqual(new Set([15]));
    }
    expect(matchdays[7].fixtures.map(f => [f.homeTeamId, f.awayTeamId]))
      .toEqual(matchdays[22].fixtures.map(f => [f.awayTeamId, f.homeTeamId]));
  });
  it("seeds the playoffs 1.º–16.º, 8.º–9.º… of each tournament table, at the better placed club's ground", () => {
    const t: Tournament = { id: "lpf-2027", competitionId: "arg-liga-profesional", name: "LPF 2027", season: 2027, teams: clubs,
      createdAt: "2027-01-01T00:00:00Z", legs: 2, format: "staged", tieBreakers: ["goalDifference", "goalsFor", "headToHead"],
      matchdays: matchdays.map(day => ({ ...day, fixtures: day.fixtures.map(f => ({ ...f, result: higherWins(f.homeTeamId, f.awayTeamId) })) })) };
    expect(validateTournamentIntegrity(t)).toEqual([]);
    expect(isArgentinaAnnualLeague(t)).toBe(true);
    const advanced = advanceArgentinaPlayoffs(t, "Apertura");
    const table = calculateStandings({ ...t, matchdays: t.matchdays.filter(day => day.phaseName === "Torneo Apertura · Fase regular") })
      .map(row => row.teamId);
    const octavos = advanced.matchdays.find(day => day.phaseName === "Torneo Apertura · Octavos de final")!;
    expect(octavos.fixtures.map(f => [f.homeTeamId, f.awayTeamId])).toEqual(
      [[1, 16], [8, 9], [4, 13], [5, 12], [2, 15], [7, 10], [3, 14], [6, 11]].map(([a, b]) => [table[a - 1], table[b - 1]]));
    expect(octavos.fixtures[0].id).toBe("arg-2027-apertura-octavos-1");
  });
});

describe("Liga Profesional 2026 → 2027 → 2028", () => {
  let upper: Tournament, lower: Tournament, repository: InMemoryTournamentRepository, lpf2027: Tournament;
  beforeAll(() => {
    upper = lpf2026(); lower = completeNacional(); repository = library([...history(upper), upper, lower]);
    const incoming = Array.from({ length: getDivisionOutcome(lower).relegated.length }, (_, i) => ({ id: `in-${i}`, name: `Ascendido ${i}` }));
    [lpf2027] = createLinkedDivisionSeasons(upper, lower, incoming, "https://www.afa.com.ar/", repository);
  });

  it("creates 2027 with one table of 30, the computed movements and provisional rules", () => {
    const transition = getDivisionTransition(upper, lower, repository.findAll());
    expect(transition.pending).toEqual([]);
    expect(transition.upperRelegated).toHaveLength(2);
    expect(getDivisionOutcome(lower).promoted).toHaveLength(2);
    const relegatedNames = upper.teams.filter(team => transition.upperRelegated.includes(team.id)).map(team => team.name);
    expect(lpf2027.teams.some(team => relegatedNames.includes(team.name))).toBe(false);
    expect(lpf2027.teams).toHaveLength(30);
    expect(lpf2027.teams.every(team => !team.groupName)).toBe(true);
    expect(lpf2027.matchdays).toHaveLength(30);
    expect(lpf2027.competitionRules).toMatchObject({ season: 2027, verification: { standings: "provisional", placements: "provisional" } });
    expect(lpf2027.competitionRules?.sourceUrls).toContain(LPF_2027_FORMAT_URL);
    expect(lpf2027.rulesNote).toContain("Datos no oficiales");
    expect(isProvisionalLigaProfesional(lpf2027)).toBe(true);
    expect(validateTournamentIntegrity(lpf2027)).toEqual([]);
    // Each club that comes up keeps the clásico of the relegated club in its position.
    expect(seasonRivalries(lpf2027)).toHaveLength(15);
  });

  it("rejects clásicos that leave a club without its pair", () => {
    const fresh = library([...history(upper), upper, lower]);
    const bad: RivalryPair[] = [...seasonRivalries(upper).slice(1), ["Club 1", "Club 2"]];
    const incoming = Array.from({ length: getDivisionOutcome(lower).relegated.length }, (_, i) => ({ id: `in-${i}`, name: `Ascendido ${i}` }));
    expect(() => createLinkedDivisionSeasons(upper, lower, incoming, "https://www.afa.com.ar/", fresh, undefined, undefined,
      { rivalries: bad })).toThrow("Revisa los clásicos");
  });

  it("plays 2027 to a champion and repeats its fixture in 2028 with the home teams inverted", () => {
    const played = simulateChampionship(lpf2027, "pendingOnly", repository, seeded(5)).tournament;
    expect(played.matchdays.filter(day => day.phaseName?.endsWith("Final")).map(day => day.fixtures.length)).toEqual([1, 1]);
    expect(getArgentinaLeagueChampion(played).pending).toEqual([]);
    const upperOnly = getArgentinaUpperOnlyTransition(played, repository.findAll());
    expect(upperOnly.pending).toEqual([]);

    const input: SeasonPlanningInput = { mode: "divisions", sourceId: played.id, targetSeason: 2028,
      incoming: [{ id: "a", name: "Sube A" }, { id: "b", name: "Sube B" }], sourceUrl: "https://www.afa.com.ar/" };
    const review = reviewSeasonPlanning(input, repository);
    expect(review.preview.blockers).toEqual([]);
    expect(review.preview.rivalries?.suggested).toHaveLength(15);
    const [lpf2028] = confirmSeasonPlanning(review, repository, true);
    expect(lpf2028.teams.map(team => team.name)).toEqual(expect.arrayContaining(["Sube A", "Sube B"]));
    expect(lpf2028.matchdays).toHaveLength(30);
    const name = (t: Tournament, id: string) => t.teams.find(team => team.id === id)!.name;
    const kept = played.matchdays[0].fixtures.find(f => !upperOnly.upperRelegated.includes(f.homeTeamId)
      && !upperOnly.upperRelegated.includes(f.awayTeamId))!;
    const inverted = lpf2028.matchdays[0].fixtures.find(f => name(lpf2028, f.awayTeamId) === name(played, kept.homeTeamId))!;
    expect(name(lpf2028, inverted.homeTeamId)).toBe(name(played, kept.awayTeamId));
  // Simulates a whole 30-club season with playoffs: ~3.5 s, just over 5 s under coverage instrumentation.
  }, 15_000);
  it("asks for the clásicos when the suggestion is incomplete instead of choosing one", () => {
    const upper = lpf2026(), repository = library([...history(upper), upper]);
    const input: SeasonPlanningInput = { mode: "divisions", sourceId: upper.id, targetSeason: 2027,
      incoming: [{ id: "a", name: "Sube A" }, { id: "b", name: "Sube B" }], sourceUrl: "https://www.afa.com.ar/",
      rivalries: seasonRivalries(upper).slice(1) };
    const preview = projectSeasonPlanning(input, repository.findAll(), []);
    const rivalryBlocker = preview.blockers.find(message => message.startsWith("Revisa los clásicos de la temporada nueva:"));
    expect(rivalryBlocker).toContain("Sube A, Sube B");
    expect(rivalryBlocker).toContain("Se necesitan 15 clásicos (hay 14).");
    expect(() => createUpperDivisionSeason(upper, input.incoming!, input.sourceUrl!, repository, undefined, undefined,
      { rivalries: input.rivalries })).toThrow("Revisa los clásicos");
  });
});
