import type { Fixture, Matchday, MatchResult, Tournament } from "../domain/entities/tournament";
import { advanceChileanAscensoPlayoff } from "../domain/services/chilean-ascenso-playoff-progression";
import { generateRoundRobinSchedule } from "../domain/services/round-robin-scheduler";

/**
 * Liga de Ascenso con las 30 fechas jugadas: team-01 gana todo y el resto empata,
 * así que el orden de la Liguilla es estable (2.º a 8.º = team-02 … team-08).
 */
export function createFinishedAscenso(): Tournament {
  const teams = Array.from({ length: 16 }, (_, index) => ({
    id: `team-${String(index + 1).padStart(2, "0")}`,
    name: `Equipo ${String(index + 1).padStart(2, "0")}`,
  }));
  return {
    id: "anfp-liga-de-ascenso-2026",
    name: "Liga de Ascenso 2026",
    teams,
    legs: 2,
    tieBreakers: [],
    matchdays: generateRoundRobinSchedule(teams, 2).map((day) => ({
      ...day,
      fixtures: day.fixtures.map((fixture) => ({
        ...fixture,
        result: fixture.homeTeamId === "team-01"
          ? { homeGoals: 1, awayGoals: 0 }
          : fixture.awayTeamId === "team-01"
            ? { homeGoals: 0, awayGoals: 1 }
            : { homeGoals: 0, awayGoals: 0 },
      })),
    })),
    createdAt: "2026-01-01T00:00:00.000Z",
    format: "round-robin",
    placementRules: { championPlaces: 1, playoffPlaces: { from: 2, to: 8 } },
  };
}

export function ascensoPhase(tournament: Tournament, stage: string, leg: "Ida" | "Vuelta"): Matchday {
  const matchday = tournament.matchdays.find(({ phaseName }) =>
    phaseName === `Liguilla de Ascenso · ${stage} · ${leg}`);
  if (!matchday) throw new Error(`Falta la etapa ${stage} · ${leg}.`);
  return matchday;
}

function withFixtures(
  tournament: Tournament,
  change: (fixture: Fixture, matchday: Matchday) => Fixture,
): Tournament {
  return {
    ...tournament,
    matchdays: tournament.matchdays.map((matchday) => ({
      ...matchday,
      fixtures: matchday.fixtures.map((fixture) => change(fixture, matchday)),
    })),
  };
}

/** Escribe `ida` y `vuelta` en cada llave de la etapa (sin avanzar la progresión). */
export function setAscensoStageResults(
  tournament: Tournament,
  stage: string,
  ida: MatchResult,
  vuelta: MatchResult,
): Tournament {
  const first = ascensoPhase(tournament, stage, "Ida").phaseName;
  const second = ascensoPhase(tournament, stage, "Vuelta").phaseName;
  return withFixtures(tournament, (fixture, matchday) =>
    matchday.phaseName === first ? { ...fixture, result: ida }
      : matchday.phaseName === second ? { ...fixture, result: vuelta }
        : fixture);
}

/** Cuartos y semifinales decididos (el peor ubicado gana 2-0 en el global), final por jugar. */
export function createAscensoWithFinalPending(): Tournament {
  const decisive = { homeGoals: 1, awayGoals: 0 };
  const returnWin = { homeGoals: 0, awayGoals: 1 };
  let tournament = advanceChileanAscensoPlayoff(createFinishedAscenso());
  tournament = advanceChileanAscensoPlayoff(
    setAscensoStageResults(tournament, "Cuartos de final", decisive, returnWin));
  tournament = advanceChileanAscensoPlayoff(
    setAscensoStageResults(tournament, "Semifinal", decisive, returnWin));
  return tournament;
}

/**
 * Torneo tal como lo guardaba la versión anterior: la vuelta de la final con la regla
 * de partido único `extra-time-then-penalties` y un resultado que esa regla aceptaba
 * (la vuelta no terminó empatada, sin prórroga) aunque el global quedó 1-1.
 * Con el art. 85 e) de las bases esa llave no está decidida: falta la prórroga.
 */
export function createLegacyAscensoFinalTournament(): Tournament {
  const pending = createAscensoWithFinalPending();
  const ida = ascensoPhase(pending, "Final", "Ida").phaseName;
  const vuelta = ascensoPhase(pending, "Final", "Vuelta").phaseName;
  return withFixtures(pending, (fixture, matchday) =>
    matchday.phaseName === ida ? { ...fixture, result: { homeGoals: 1, awayGoals: 0 } }
      : matchday.phaseName === vuelta
        ? { ...fixture, knockoutResolution: "extra-time-then-penalties", result: { homeGoals: 1, awayGoals: 0 } }
        : fixture);
}
