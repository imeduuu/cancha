/**
 * Destino de un tramo de la tabla de una fase liga: pasa directo a la ronda siguiente,
 * juega un play-off previo o queda eliminado.
 */
export type LeaguePhaseBandOutcome = "next-round" | "playoff" | "eliminated";

/** Tramo de posiciones de la tabla de la fase liga (ambos extremos incluidos). */
export interface LeaguePhaseBand {
  readonly from: number;
  /** Sin `to`, el tramo llega hasta el último puesto. Sólo el último tramo puede omitirlo. */
  readonly to?: number;
  readonly outcome: LeaguePhaseBandOutcome;
}

/**
 * Fase liga de una copa por etapas (p. ej. la UEFA Champions League desde 2024/25):
 * una sola tabla con todos los equipos, cada uno con un número fijo de partidos contra
 * rivales distintos y sin todos contra todos. Campo opcional de v7.
 */
export interface LeaguePhase {
  readonly schemaVersion: 1;
  /** `phaseName` de las fechas que forman la fase liga. */
  readonly phaseName: string;
  /** Partidos de cada equipo en la fase (8 en la Champions). */
  readonly matchesPerTeam: number;
  /** Partidos de local de cada equipo (4 en la Champions); el resto son de visita. */
  readonly homeMatchesPerTeam: number;
  /** Tramos de la tabla, contiguos desde el puesto 1. */
  readonly bands: readonly LeaguePhaseBand[];
}
