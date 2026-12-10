import type { LeaguePhase, LeaguePhaseBand, LeaguePhaseBandOutcome } from "../entities/league-phase";
import type { Matchday, Tournament } from "../entities/tournament";
import { isValidFixtureResult } from "./match-result-validation";
import {
  calculateStandingsWithResolution,
  type TeamStanding,
  type UnresolvedStandingsTieDetail,
} from "./standings";
import { normalizeTeamName } from "./team-name";

const bandOutcomes: readonly LeaguePhaseBandOutcome[] = ["next-round", "playoff", "eliminated"];

/** Forma de `Tournament.leaguePhase` (schemaVersion 1), sin mirar el calendario. */
export function isLeaguePhase(value: unknown): value is LeaguePhase {
  if (!isRecord(value)) return false;
  return value.schemaVersion === 1
    && typeof value.phaseName === "string" && value.phaseName.trim().length > 0
    && Number.isSafeInteger(value.matchesPerTeam) && Number(value.matchesPerTeam) >= 1
    && Number.isSafeInteger(value.homeMatchesPerTeam) && Number(value.homeMatchesPerTeam) >= 0
    && Number(value.homeMatchesPerTeam) <= Number(value.matchesPerTeam)
    && Array.isArray(value.bands) && value.bands.length > 0
    && value.bands.every(isLeaguePhaseBand);
}

function isLeaguePhaseBand(value: unknown): value is LeaguePhaseBand {
  return isRecord(value)
    && Number.isSafeInteger(value.from) && Number(value.from) >= 1
    && (value.to === undefined || (Number.isSafeInteger(value.to) && Number(value.to) >= Number(value.from)))
    && typeof value.outcome === "string" && (bandOutcomes as readonly string[]).includes(value.outcome);
}

/** Fechas de la fase liga declarada en el torneo; vacío si no tiene `leaguePhase`. */
export function leaguePhaseMatchdays(tournament: Tournament): Matchday[] {
  const phase = tournament.leaguePhase;
  if (!phase) return [];
  const phaseName = normalizeTeamName(phase.phaseName);
  return tournament.matchdays.filter((matchday) => normalizeTeamName(matchday.phaseName ?? "") === phaseName);
}

/** Partidos que tiene la fase liga con el calendario completo: equipos × partidos por equipo / 2 (144 con 36 y 8). */
export function expectedLeaguePhaseFixtures(tournament: Tournament): number | undefined {
  const phase = tournament.leaguePhase;
  if (!phase) return undefined;
  const slots = tournament.teams.length * phase.matchesPerTeam;
  return slots % 2 === 0 ? slots / 2 : undefined;
}

/**
 * Calendario de la fase liga: cada equipo juega como máximo `matchesPerTeam` partidos, de
 * ellos `homeMatchesPerTeam` de local y el resto de visita, nunca dos veces contra el mismo
 * rival. Con la importación completa (`importCoverage: "complete"`) cada equipo debe tener
 * todos sus partidos: 144 con 36 equipos y 8 partidos. El calendario es el del sorteo del
 * organizador; aquí sólo se comprueba, no se genera.
 */
export function validateLeaguePhaseSchedule(tournament: Tournament): string[] {
  const phase: unknown = tournament.leaguePhase;
  if (phase === undefined) return [];
  if (!isLeaguePhase(phase)) return ["Fase liga: los datos no son válidos."];

  const issues = validateBands(phase, tournament.teams.length);
  if (tournament.format !== undefined && tournament.format !== "staged") {
    issues.push("Fase liga: sólo se admite en una competición por etapas.");
  }

  const teamNames = new Map(tournament.teams.map((team) => [team.id, team.name]));
  const label = (teamId: string) => `"${teamNames.get(teamId) ?? teamId}"`;
  const totals = new Map<string, { home: number; away: number }>();
  const pairs = new Map<string, number[]>();
  const matchdays = leaguePhaseMatchdays(tournament);
  let fixtureCount = 0;

  for (const matchday of matchdays) {
    for (const fixture of matchday.fixtures) {
      fixtureCount += 1;
      const home = totals.get(fixture.homeTeamId) ?? { home: 0, away: 0 };
      home.home += 1;
      totals.set(fixture.homeTeamId, home);
      const away = totals.get(fixture.awayTeamId) ?? { home: 0, away: 0 };
      away.away += 1;
      totals.set(fixture.awayTeamId, away);
      const pair = [fixture.homeTeamId, fixture.awayTeamId].sort().join("|");
      pairs.set(pair, [...(pairs.get(pair) ?? []), matchday.number]);
    }
  }

  const awayMatchesPerTeam = phase.matchesPerTeam - phase.homeMatchesPerTeam;
  for (const [teamId, { home, away }] of totals) {
    if (home + away > phase.matchesPerTeam) {
      issues.push(`Fase liga: ${label(teamId)} tiene ${home + away} partidos; el máximo es ${phase.matchesPerTeam}.`);
    }
    if (home > phase.homeMatchesPerTeam) {
      issues.push(`Fase liga: ${label(teamId)} juega ${home} partidos de local; el máximo es ${phase.homeMatchesPerTeam}.`);
    }
    if (away > awayMatchesPerTeam) {
      issues.push(`Fase liga: ${label(teamId)} juega ${away} partidos de visita; el máximo es ${awayMatchesPerTeam}.`);
    }
  }

  for (const [pair, numbers] of pairs) {
    if (numbers.length < 2) continue;
    const [first, second] = pair.split("|");
    issues.push(`Fase liga, fechas ${numbers.join(", ")}: el cruce entre ${label(first)} y ${label(second)} se repite; cada pareja se enfrenta una sola vez.`);
  }

  if (tournament.importCoverage === "complete") {
    const expected = expectedLeaguePhaseFixtures(tournament);
    if (expected === undefined) {
      issues.push(`Fase liga: ${tournament.teams.length} equipos no pueden jugar ${phase.matchesPerTeam} partidos cada uno.`);
    } else if (fixtureCount !== expected) {
      issues.push(`Fase liga: el calendario completo debe tener ${expected} partidos y tiene ${fixtureCount}.`);
    } else {
      const incomplete = tournament.teams.filter(({ id }) => {
        const total = totals.get(id);
        return !total || total.home + total.away !== phase.matchesPerTeam;
      });
      if (incomplete.length > 0) {
        issues.push(`Fase liga: con el calendario completo, ${label(incomplete[0].id)} debe jugar ${phase.matchesPerTeam} partidos.`);
      }
    }
  }

  return issues;
}

function validateBands(phase: LeaguePhase, teamCount: number): string[] {
  const issues: string[] = [];
  let next = 1;
  for (const [index, band] of phase.bands.entries()) {
    const isLast = index === phase.bands.length - 1;
    if (band.from !== next) {
      issues.push(`Fase liga, tramo ${index + 1}: debe empezar en el puesto ${next}.`);
      return issues;
    }
    if (band.to === undefined) {
      if (!isLast) issues.push(`Fase liga, tramo ${index + 1}: sólo el último tramo puede llegar hasta el final.`);
      return issues;
    }
    if (teamCount > 0 && band.to > teamCount) {
      issues.push(`Fase liga, tramo ${index + 1}: no puede superar los ${teamCount} equipos.`);
      return issues;
    }
    next = band.to + 1;
  }
  if (teamCount > 0 && next <= teamCount) {
    issues.push(`Fase liga: los tramos no cubren los puestos ${next} a ${teamCount}.`);
  }
  return issues;
}

/** Tramo al que corresponde una posición (1 = primero) de la tabla de la fase liga. */
export function leaguePhaseBandAt(phase: LeaguePhase, position: number): LeaguePhaseBand | undefined {
  return phase.bands.find((band) => position >= band.from && (band.to === undefined || position <= band.to));
}

export interface LeaguePhaseStandingRow {
  readonly position: number;
  readonly standing: TeamStanding;
  readonly outcome?: LeaguePhaseBandOutcome;
}

export interface LeaguePhaseStandings {
  readonly phaseName: string;
  readonly rows: readonly LeaguePhaseStandingRow[];
  readonly unresolvedTies: readonly UnresolvedStandingsTieDetail[];
  /** Partidos de la fase con resultado válido. */
  readonly playedFixtures: number;
  /** Partidos de la fase en el calendario. */
  readonly scheduledFixtures: number;
  /** Partidos del calendario completo (144 con 36 equipos y 8 partidos). */
  readonly expectedFixtures?: number;
  /** Calendario completo y jugado: la tabla deja de ser provisional. */
  readonly final: boolean;
}

/**
 * Tabla de la fase liga: todos los equipos del torneo con sólo los partidos de las fechas
 * de la fase (nunca los de las eliminatorias) y el tramo de cada posición. Mientras falten
 * partidos la tabla es provisional (`final: false`). Sin `leaguePhase`, undefined.
 */
export function leaguePhaseStandings(tournament: Tournament): LeaguePhaseStandings | undefined {
  const phase = tournament.leaguePhase;
  if (!phase) return undefined;
  const matchdays = leaguePhaseMatchdays(tournament);
  const phaseTournament: Tournament = { ...tournament, matchdays };
  const { standings, unresolvedTies } = calculateStandingsWithResolution(phaseTournament);
  const fixtures = matchdays.flatMap((matchday) => matchday.fixtures.map((fixture) => ({ matchday, fixture })));
  const playedFixtures = fixtures
    .filter(({ matchday, fixture }) => isValidFixtureResult(phaseTournament, matchday, fixture)).length;
  const expectedFixtures = expectedLeaguePhaseFixtures(tournament);
  return {
    phaseName: phase.phaseName,
    rows: standings.map((standing, index) => {
      const outcome = leaguePhaseBandAt(phase, index + 1)?.outcome;
      return { position: index + 1, standing, ...(outcome ? { outcome } : {}) };
    }),
    unresolvedTies,
    playedFixtures,
    scheduledFixtures: fixtures.length,
    ...(expectedFixtures !== undefined ? { expectedFixtures } : {}),
    final: expectedFixtures !== undefined
      && fixtures.length === expectedFixtures
      && playedFixtures === expectedFixtures,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
