/**
 * Glosario de textos visibles que se repiten en varias vistas.
 *
 * Usa estas constantes en vez de escribir el texto a mano para que los
 * nombres de herramientas, botones y títulos no vuelvan a desalinearse.
 * Criterios en `docs/ux/inventario.md` y en la guía de CLAUDE.md: español
 * simple y sin jerga interna («centro de», «operativos», «legado», «modelo»,
 * «JSON v7», «proveedor», «certificación»).
 */

/** Nombres de herramientas: tarjetas, títulos de ruta, botones que las abren y regiones. */
export const toolNames = {
  calendar: "Ver calendario",
  programCalendar: "Programar calendario",
  programCalendars: "Programar calendarios",
  pending: "Pendientes de la temporada",
  decisions: "Decisiones deportivas",
  regulations: "Revisar reglamentos",
  sourceIncidents: "Incidencias de fuentes",
  associations: "Asociaciones y afiliaciones",
  draws: "Sorteos y cruces",
  archive: "Archivo histórico",
  activity: "Historial de actividad",
  closeSeason: "Cerrar temporada",
  closure: "Revisar y cerrar temporada",
  simulation: "Simular temporadas",
  planning: "Planificar temporadas",
  diagnostics: "Diagnóstico de datos",
  competitions: "Competiciones y temporadas",
  saveRecovery: "Copias y recuperación",
} as const;

/** Origen de los datos de una temporada, un partido o un registro. */
export const provenanceLabels = {
  local: "Datos creados o modificados aquí",
  provider: "Datos externos sin verificar",
  unknown: "Origen sin confirmar",
} as const;

/** Otros términos compartidos. */
export const terms = {
  tournamentCode: "Código del torneo",
  backup: "copia de seguridad",
  matchStatus: "Estado del partido",
  pendingMatches: "Partidos pendientes",
  relatedSeasons: "Temporadas relacionadas",
  reviewNotices: "Avisos para revisar",
  staleReviews: "Revisiones que necesitan actualizarse",
  registerDecision: "Registrar una decisión disponible",
  notInUniverse: "No está incluida en este grupo de torneos",
} as const;
