export const tieBreakerOptions = [
  { value: "goalDifference", label: "Diferencia de goles" },
  { value: "goalsFor", label: "Goles a favor" },
  { value: "wins", label: "Partidos ganados" },
  { value: "awayGoals", label: "Goles de visita" },
  { value: "awayWins", label: "Partidos ganados de visita" },
  { value: "opponentsPoints", label: "Puntos sumados por los rivales" },
  { value: "opponentsGoalDifference", label: "Diferencia de goles de los rivales" },
  { value: "opponentsGoalsFor", label: "Goles a favor de los rivales" },
  { value: "disciplinaryPoints", label: "Menos puntos disciplinarios" },
  { value: "redCards", label: "Menor cantidad de tarjetas rojas" },
  { value: "yellowCards", label: "Menor cantidad de tarjetas amarillas" },
  { value: "competitionNumber", label: "Numeración oficial del torneo" },
  { value: "headToHeadPoints", label: "Enfrentamiento directo · puntos" },
  { value: "headToHeadGoalDifference", label: "Enfrentamiento directo · diferencia de goles" },
  { value: "headToHeadGoalsFor", label: "Enfrentamiento directo · goles a favor" },
  { value: "headToHead", label: "Enfrentamientos directos entre los equipos empatados" },
] as const;

/** Criterios que sólo usan las competiciones cuyo reglamento verificado los exige. */
export const regulationOnlyTieBreakers: readonly string[] = [
  "awayGoals", "redCards", "yellowCards", "competitionNumber",
  "awayWins", "opponentsPoints", "opponentsGoalDifference", "opponentsGoalsFor", "disciplinaryPoints",
];

export const configurableTieBreakerOptions = tieBreakerOptions.filter(
  (option) => !regulationOnlyTieBreakers.includes(option.value),
);

export type TieBreaker = (typeof tieBreakerOptions)[number]["value"];
