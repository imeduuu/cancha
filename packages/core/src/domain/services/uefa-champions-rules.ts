import type { Fixture, MatchEvent, Tournament } from "../entities/tournament";
import type { TieBreaker } from "../value-objects/tie-breaker";

export const UEFA_CHAMPIONS_LEAGUE_IDENTITY = "uefa-champions-league";
export const UEFA_CHAMPIONS_ART_18_URL =
  "https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-18-Equality-of-points-league-phase-Online";

/**
 * Art. 18.01 del reglamento 2026/27, criterios 1 a 9 en su orden. El criterio 10
 * (coeficiente de club, Anexo D) no se calcula: un empate que llega ahí queda sin
 * resolver hasta registrar la decisión oficial.
 */
export const UEFA_CHAMPIONS_TIE_BREAKERS: readonly TieBreaker[] = [
  "goalDifference",
  "goalsFor",
  "awayGoals",
  "wins",
  "awayWins",
  "opponentsPoints",
  "opponentsGoalDifference",
  "opponentsGoalsFor",
  "disciplinaryPoints",
];

/** Se reconoce por competición (no por el año): la regla vale desde la temporada 2026/27. */
export function isUefaChampionsLeague(tournament: Pick<Tournament, "id" | "competitionId" | "season">): boolean {
  return (tournament.competitionId ?? tournament.id.replace(/-\d{4}(?:-\d{2})?$/, "")) === UEFA_CHAMPIONS_LEAGUE_IDENTITY
    && Number.isSafeInteger(tournament.season) && tournament.season! >= 2026;
}

/**
 * Puntos disciplinarios de cada equipo en un partido (Art. 18.01, criterio 9): amarilla = 1,
 * roja directa = 3 y expulsión por dos amarillas = 3 en total (sin sumar sus amarillas).
 * Se cuenta por persona (jugador o cuerpo técnico): `playerId` o, si falta, el nombre.
 *
 * Hay dos casos que el reglamento o los datos no deciden, y por eso se dan dos valores
 * (`minimum` y `maximum`); el empate sólo se resuelve si el orden es el mismo con ambos:
 * - amarilla y roja directa a la misma persona: el Art. 18 no dice si valen 3 o 4;
 * - una roja sin `redCardReason` a quien también tiene amarilla: si fue por doble amarilla
 *   vale 3 y, si fue directa, el caso anterior. Sin amarillas vale 3 de cualquier forma.
 */
export interface FixtureDisciplinaryPoints {
  readonly minimum: ReadonlyMap<string, number>;
  readonly maximum: ReadonlyMap<string, number>;
}

export function fixtureDisciplinaryPoints(fixture: Pick<Fixture, "events">): FixtureDisciplinaryPoints {
  const people = new Map<string, { teamId: string; yellows: number; reds: MatchEvent[] }>();
  for (const event of fixture.events ?? []) {
    if (event.type !== "yellow-card" && event.type !== "red-card") continue;
    const key = `${event.teamId}\u0000${event.playerId ?? `name:${event.playerName.trim().toLocaleLowerCase("es")}`}`;
    const person = people.get(key) ?? { teamId: event.teamId, yellows: 0, reds: [] };
    if (event.type === "yellow-card") person.yellows += 1;
    else person.reds.push(event);
    people.set(key, person);
  }
  const minimum = new Map<string, number>();
  const maximum = new Map<string, number>();
  const add = (teamId: string, low: number, high: number) => {
    minimum.set(teamId, (minimum.get(teamId) ?? 0) + low);
    maximum.set(teamId, (maximum.get(teamId) ?? 0) + high);
  };
  for (const { teamId, yellows, reds } of people.values()) {
    if (reds.length === 0) add(teamId, yellows, yellows);
    else if (reds.some((red) => red.redCardReason === "second-yellow")) add(teamId, 3, 3);
    else add(teamId, 3, 3 + yellows);
  }
  return { minimum, maximum };
}
