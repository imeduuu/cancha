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

/** Inicio: primera visita (sin torneos) y regreso (con torneos). */
export const homeCopy = {
  eyebrow: "FÚTBOL SUDAMERICANO",
  welcomeTitle: "Arma tu campeonato y juégalo fecha a fecha",
  welcomeLead: "Cancha es un simulador de campeonatos de fútbol: trae una liga real o crea la tuya, simula o anota los resultados y mira cómo cambia la tabla.",
  pathsTitle: "Elige cómo empezar",
  importTitle: "Importar una liga real",
  importText: "Trae equipos y partidos de la temporada 2026.",
  importGroup: "Elige de dónde importar",
  createTitle: "Crear mi propio torneo",
  createText: "Elige los equipos, las ruedas, los puntos y los desempates.",
  createAction: "Crear mi propio torneo",
  sampleTitle: "Probar con un ejemplo",
  sampleText: "Una liga de 8 equipos con 4 fechas jugadas, lista para seguir.",
  sampleAction: "Probar con un ejemplo",
  stepsTitle: "Cómo funciona",
  steps: [
    { title: "Elige o crea", text: "Importa una liga real o arma un torneo con tus reglas." },
    { title: "Simula o ingresa resultados", text: "Juega fecha a fecha, partido a partido o la temporada completa." },
    { title: "Mira la tabla", text: "Posiciones, desempates y estadísticas se actualizan solas." },
  ],
  restoreHint: "¿Ya tienes una copia de seguridad?",
  restoreAction: "Restaurarla en Mis torneos",
  returningEyebrow: "SIGUE DONDE QUEDASTE",
  returningTitle: "Tus campeonatos",
  continueAction: (name: string) => `Continuar con ${name}`,
  sampleCreated: "Liga de ejemplo creada y abierta. Simula la próxima fecha o ingresa un resultado.",
} as const;

/** Países y categorías que se ofrecen para importar desde el inicio. */
export const homeImportOptions = [
  { country: "chile", label: "Chile" },
  { country: "argentina", label: "Argentina" },
  { country: "brasil", label: "Brasil" },
  { country: "continental", label: "Conmebol" },
] as const;
