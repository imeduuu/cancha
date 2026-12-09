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
  officialRefresh: "Actualizar con resultados oficiales",
  competitions: "Competiciones y temporadas",
  saveRecovery: "Copias y recuperación",
} as const;

/** Origen de los datos de una temporada, un partido o un registro. */
export const provenanceLabels = {
  local: "Datos creados o modificados aquí",
  provider: "Datos externos sin verificar",
  unknown: "Origen sin confirmar",
  /** Partido que el calendario oficial omite y se agregó desde otra publicación oficial. */
  documentedSupplement: "Corrección documentada de la fuente",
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
  regularPhase: "Fase regular",
} as const;

/** Temporadas con reglas provisionales (Liga Profesional desde 2027): etiqueta visible en la tabla y el cuadro. */
export const unofficialDataCopy = {
  label: "Datos no oficiales",
  provisionalLeague: (season: number | undefined) =>
    `La tabla y el cuadro se basan en el reglamento 2026 hasta que exista el reglamento ${season ?? "de la temporada"}.`,
} as const;

/** Selector de tema de la cabecera. */
export const themeCopy = {
  label: "Tema",
  options: { system: "Sistema", light: "Claro", dark: "Oscuro" },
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

/** Asistente «Crear torneo» (`/torneos/nuevo`). */
export const createWizardCopy = {
  eyebrow: "NUEVO TORNEO",
  title: "Crea tu torneo",
  lead: "Sigue los pasos. Puedes volver atrás sin perder lo que escribiste.",
  progressLabel: "Pasos para crear el torneo",
  stepOf: (step: number, total: number) => `Paso ${step} de ${total}`,
  steps: ["Cómo empezar", "Equipos", "Formato y desempates", "Revisar y crear"],
  startTitle: "¿Cómo quieres empezar?",
  startLead: "Importa una liga real o arma tu propio torneo.",
  importTitle: "Importar una liga real",
  importText: "Trae equipos y partidos de la temporada 2026. Elige un país.",
  countryGroup: "País o categoría",
  createTitle: "Crear desde cero",
  createText: "Elige tú los equipos, las ruedas, los puntos y los desempates.",
  createAction: "Crear desde cero",
  teamsTitle: "Equipos",
  teamsLead: "Ponle nombre al campeonato y escribe los equipos que participan.",
  teamListTitle: (count: number) => `Lista de equipos (${count})`,
  pasteTitle: "Pegar una lista de equipos",
  pasteLabel: "Lista de equipos",
  pasteHint: "Un equipo por línea (también sirven comas). Se quitan las líneas vacías y los nombres repetidos. La lista reemplaza a la actual.",
  pasteAction: "Usar esta lista",
  pasteEmpty: "La lista está vacía. Escribe al menos dos equipos.",
  pasteDone: (count: number) => `Lista cargada: ${count} equipos.`,
  formatTitle: "Formato y desempates",
  formatLead: "Ya vienen valores habituales. Cámbialos sólo si tu torneo usa otras reglas.",
  defaultsNote: "Por defecto: dos ruedas (ida y vuelta), 3 puntos por victoria, 1 por empate y 0 por derrota, y desempate por diferencia de goles, goles a favor y partidos ganados, como en la mayoría de las ligas.",
  legsHelp: "Con 2 ruedas cada equipo juega una vez de local y otra de visita contra cada rival.",
  pointsHelp: "Lo que suma cada equipo según el resultado de cada partido.",
  tieBreakersHelp: "Si dos equipos terminan con los mismos puntos, se ordenan por estos criterios, en este orden.",
  resetDefaults: "Volver a los valores por defecto",
  reviewTitle: "Revisar y crear",
  reviewLead: "Comprueba que todo esté bien. Después podrás simular o anotar los resultados.",
  reviewName: "Nombre",
  reviewTeams: "Equipos",
  reviewLegs: "Ruedas",
  reviewSchedule: "Calendario",
  reviewSchedulePlan: (matchdays: number, matches: number) => `${matchdays} fechas y ${matches} partidos`,
  reviewPoints: "Puntos",
  reviewPointsPlan: (win: number, draw: number, loss: number) => `Victoria ${win} · Empate ${draw} · Derrota ${loss}`,
  reviewTieBreakers: "Desempates",
  change: (section: string) => `Cambiar ${section.toLocaleLowerCase("es")}`,
  next: "Siguiente",
  back: "Atrás",
  create: "Crear campeonato",
  createError: "No se pudo crear el campeonato.",
  incidentsHint: "Si una liga real trae datos con problemas, puedes revisarlos en Herramientas → Diagnóstico de datos.",
  importErrorDetails: "Más información",
} as const;

/** Avisos breves, estados vacíos y confirmaciones que se repiten entre vistas. */
export const feedbackCopy = {
  closeNotice: "Cerrar aviso",
  overwriteEyebrow: "REEMPLAZAR RESULTADOS",
  overwriteTitle: "¿Reemplazar resultados?",
  overwriteDescription: (count: number) =>
    `Se volverán a simular ${count} ${count === 1 ? "partido que ya tiene resultado" : "partidos que ya tienen resultado"}. Los resultados actuales se perderán.`,
  overwriteWarning: "Esta acción no se puede deshacer. Si quieres conservar una copia, crea antes un punto de guardado.",
  overwriteConfirm: "Sí, reemplazar resultados",
  goToMatches: "Ir a Partidos",
  /** Confirmación de guardado dentro de un torneo (permanente en escritorio, aviso breve en móvil). */
  savedOnDevice: "Cambio guardado en este dispositivo. Cada operación se confirma al escribirla.",
} as const;

/** Vista del torneo en pantallas angostas: herramientas agrupadas y detalles plegados. */
export const compactViewCopy = {
  toolsMenu: "Herramientas",
  /** Nombre accesible del menú (empieza con el texto visible): lo distingue de la pestaña «Herramientas». */
  toolsMenuLabel: "Herramientas de esta vista",
  moreInformation: "Más información",
} as const;

/** Aviso mientras la API despierta (el servidor gratuito duerme sin uso). */
export const serverWakeCopy = {
  waking: "Despertando el servidor, puede tardar hasta un minuto…",
} as const;

/** Contenedores con desplazamiento horizontal (tablas anchas): nombre del grupo enfocable. */
export const scrollCopy = {
  label: (name: string) => `${name}, con desplazamiento horizontal`,
} as const;

/** Planificación de temporadas: estados y textos sin identificadores internos. */
export const planningCopy = {
  participantStatus: (status: string) =>
    status === "confirmed" ? "Confirmado por cálculo" : status === "provisional" ? "Provisional" : "Pendiente",
  documentStatus: (status: string) =>
    status === "verified" ? "Verificado por el usuario" : status === "provisional" ? "Provisional" : "Pendiente",
  linkedHistory: "Con historial vinculado",
  noLinkedHistory: "Sin vínculo histórico",
  noSeason: "sin año",
  unavailableOrigin: "Origen no disponible",
  otherCompetition: "Otra competición",
  supersededDecision: "Reemplazada por una revisión posterior",
  lowerChampion: (names: string) => `Campeón de la Liga de Segunda calculado en esta biblioteca: ${names}.`,
  useLowerChampion: "Usar la propuesta de la Liga de Segunda",
} as const;

/** Fila del partido: desempates que se ingresan junto al marcador. */
export const fixtureCopy = {
  resolutionGroup: (home: string, away: string) => `Desempate de ${home} contra ${away}`,
  penaltiesNeeded: "El empate se define por penales: ingresa la tanda antes de guardar.",
  extraTimeNeeded: "El empate obliga a jugar prórroga: ingresa sus goles y, si siguen igualados, los penales.",
} as const;

/** Página para rutas desconocidas (main.tsx con `isKnownAppPath`). */
export const notFoundCopy = {
  documentTitle: "Página no encontrada · Cancha",
  eyebrow: "ERROR 404",
  title: "Página no encontrada",
  description: "La dirección que abriste no existe o cambió. Tus torneos siguen guardados.",
  homeAction: "Ir al inicio",
} as const;

/** «Actualizar con resultados oficiales» (Herramientas): revisar y aplicar una nueva lectura de la fuente. */
export const officialRefreshCopy = {
  cardDescription: "Consulta de nuevo la fuente oficial y revisa qué cambió antes de aplicarlo.",
  intro: (source: string) =>
    `Vuelve a consultar ${source} y compara con lo guardado. No se cambia nada hasta que apliques los cambios.`,
  notAvailable: "Este torneo no se importó desde una fuente oficial que se pueda volver a consultar (por ejemplo, es una copia o se creó aquí).",
  review: "Revisar cambios oficiales",
  reviewAgain: "Volver a consultar",
  loading: "Consultando la fuente oficial…",
  apply: "Aplicar cambios oficiales",
  applying: "Aplicando cambios…",
  sourceFailed: "No se pudo leer la fuente oficial. No se cambió nada.",
  noChanges: "La fuente oficial no publica cambios respecto de lo guardado.",
  summaryTitle: "Cambios encontrados",
  newFixtures: "Partidos nuevos",
  newResults: "Resultados oficiales nuevos",
  rescheduled: "Partidos reprogramados",
  conflicts: "Resultados tuyos distintos del oficial",
  removed: "Partidos que la fuente ya no publica",
  keptLocalResults: (count: number) =>
    `Se conservan ${count} ${count === 1 ? "resultado cargado" : "resultados cargados"} aquí para partidos que todavía no se juegan.`,
  origin: {
    simulated: "simulado aquí",
    edited: "editado aquí",
    "earlier-import": "de una importación anterior",
    unknown: "cargado aquí",
  },
  official: "oficial",
  status: { postponed: "postergado", suspended: "suspendido", cancelled: "cancelado" },
  noSchedule: "sin horario",
  mustReplace: "Estos resultados no se pueden conservar: lo que publicó la fuente depende de los resultados oficiales.",
  moreInformation: "Más información",
  dialogTitle: (count: number) =>
    count === 1 ? "Hay un resultado tuyo distinto del oficial" : `Hay ${count} resultados tuyos distintos de los oficiales`,
  dialogDescription: "Elige si los reemplazas por los resultados oficiales o si conservas los tuyos. El resto de los cambios se aplica igual.",
  dialogDescriptionMustReplace: "Para aplicar la actualización hay que reemplazarlos por los resultados oficiales.",
  dialogWarning: (matches: number) =>
    `Si los reemplazas, se borran los goleadores y eventos cargados aquí en ${matches} ${matches === 1 ? "partido" : "partidos"}.`,
  replace: "Reemplazar por los oficiales",
  keep: "Conservar los míos",
  applied: "Torneo actualizado con los resultados oficiales.",
  keptOnly: "Conservaste tus resultados y la fuente no trae otros cambios: el torneo queda igual.",
  rules: {
    title: "Reglas desactualizadas",
    intro: "Este torneo se guardó con reglas anteriores a la ficha vigente. Puedes actualizarlas sin cambiar ningún resultado.",
    kinds: {
      "tie-breakers": "Desempates",
      points: "Puntos por partido",
      zones: "Zonas de la tabla",
      verification: "Verificación del reglamento",
      notes: "Notas y fuentes del reglamento",
    },
    none: "ninguno",
    noZones: "sin zonas",
    verification: { verified: "verificado", provisional: "provisional", pending: "pendiente" },
    standings: "tabla",
    placements: "cupos y descensos",
    points: (win: number, draw: number, loss: number) => `${win}, ${draw} y ${loss}`,
    zone: {
      championPlaces: "Campeón",
      libertadoresPlaces: "Copa Libertadores",
      libertadoresQualifyingPlaces: "Fase previa de la Libertadores",
      sudamericanaPlaces: "Copa Sudamericana",
      playoffPlaces: "Liguilla",
      relegationPlayoffPlaces: "Promoción",
      relegationPlaces: "Descenso",
    },
    places: (from: number, to: number) => from === to ? `${from}.º` : `${from}.º–${to}.º`,
    firstPlaces: (count: number) => count === 1 ? "1.º" : `1.º–${count}.º`,
    lastPlaces: (count: number) => count === 1 ? "último" : `${count} últimos`,
    standingsChange: "La tabla puede reordenarse o cambiar de zona algún equipo.",
    update: "Actualizar también las reglas a la ficha vigente",
    applyRules: "Actualizar reglas",
    dialogTitle: "Actualizar las reglas a la ficha vigente",
    dialogDescription: "Se cambian sólo las reglas; los resultados quedan como están.",
    dependents: {
      closure: () => "El cierre confirmado deberá revisarse de nuevo",
      continental: (name: string) => `la ${name} quedará marcada como desactualizada`,
      "national-cup": (name: string) => `la ${name} quedará marcada como desactualizada`,
      "next-season": (name: string) => `los participantes de ${name} deberán revisarse`,
    },
    confirm: "Actualizar reglas",
    applied: "Reglas actualizadas a la ficha vigente. Los resultados no cambiaron.",
  },
} as const;

/** Temporada preparada cuyo origen cambió sus reglas después («Calendario y reglamento»). */
export const seasonPreparationReviewCopy = {
  sourceRulesChanged: (source: string, date: string) =>
    `Las reglas de ${source} cambiaron el ${date} y su tabla cambió: revisa los participantes planificados de esta temporada.`,
} as const;

/** Imagen PNG de la tabla de posiciones («Tabla» → «Descargar imagen»). */
/** Aviso «Orden provisional» de la tabla: los partidos que faltan se listan con nombres, nunca con identificadores. */
export const standingsTieCopy = {
  moreInformation: "Más información",
  missingFixtures: "Partidos sin los datos que necesita el desempate:",
  fixture: (home: string, away: string, when: string) => `${home}–${away}, ${when}`,
  matchday: (number: number) => `fecha ${number}`,
} as const;

export const standingsImageCopy = {
  button: "Descargar imagen",
  downloaded: "Imagen de la tabla descargada.",
  failed: "No se pudo crear la imagen de la tabla en este navegador.",
  defaultHeading: "Tabla de posiciones",
  date: (formatted: string) => `Actualizada al ${formatted}`,
  columns: { position: "#", team: "Club", played: "PJ", goalDifference: "DIF", points: "PTS" },
  zones: {
    champion: "Campeón",
    libertadores: "Libertadores",
    "libertadores-qualifying": "Libertadores · fase previa",
    sudamericana: "Sudamericana",
    playoff: "Playoff",
    "relegation-playoff": "Playoff de descenso",
    relegation: "Descenso",
  },
  footer: "Cancha",
} as const;

/** Cupos de la Libertadores y la Sudamericana desde «Cerrar temporada» (`continental-slots-panel.tsx`). */
/** Liga Profesional: official relegations recorded from the AFA/LPF document when the averages are missing. */
export const lpfRelegationsCopy = {
  title: (season: number) => `Descensos oficiales ${season}`,
  intro: "Si la app no puede calcular los promedios, registra los dos descensos que publicó la AFA o la Liga Profesional, con el documento.",
  missing: "Por qué no se calculan los descensos",
  recorded: (average: string, annual: string) => `Descensos registrados: ${average} (promedios) y ${annual} (tabla anual).`,
  computed: "Los descensos se calculan con los promedios y la tabla anual; no hace falta registrarlos.",
  byAverage: "Desciende por promedios",
  byAnnualTable: "Desciende por la tabla anual",
  choose: "Selecciona un club",
  url: "Enlace al documento (HTTPS, afa.com.ar o ligaprofesional.ar)",
  reference: "Referencia del documento",
  verified: "Comprobé los dos clubes en el documento oficial",
  submit: "Registrar descensos oficiales",
  replace: "Reemplazar descensos registrados",
  saved: "Descensos oficiales registrados. Vuelve a revisar y confirmar el cierre para usarlos.",
  failed: "No se pudieron registrar los descensos.",
  revokeReason: "Motivo para revocar el registro",
  revoke: "Revocar descensos registrados",
  revoked: "Registro de descensos revocado; el historial se conserva.",
  revokeFailed: "No se pudo revocar el registro.",
} as const;

export const continentalSlotsCopy = {
  cupName: { libertadores: "Copa Libertadores", sudamericana: "Copa Sudamericana" },
  shortName: { libertadores: "Libertadores", sudamericana: "Sudamericana" },
  status: { verified: "Verificado", provisional: "Provisional", pending: "Por definir" },
  title: (cup: string) => `Cupos de la ${cup}`,
  intro: (cup: string, closures: number) =>
    `Arma la ${cup} con los clubes que clasifican según los reglamentos de cada país y los cierres ${closures} confirmados. Los cupos sin club quedan «Por definir» y se completan después.`,
  prepare: (short: string, edition: number) => `Preparar ${short} ${edition}`,
  reviewLabel: (cup: string) => `Revisión de cupos de la ${cup}`,
  counts: (verified: number, provisional: number, pending: number) =>
    `${verified} verificados · ${provisional} provisionales · ${pending} por definir.`,
  warnings: "Advertencias de los cupos",
  reviewTable: (cup: string) => `Cupos revisados de la ${cup}`,
  moreInformation: "Más información",
  create: (cup: string) => `Crear ${cup}`,
  creating: "Creando…",
  cancelReview: "Cancelar revisión de cupos",
  reviewFailed: "No se pudo revisar los cupos.",
  createFailed: "No se pudo crear la edición.",
  created: (name: string, clubs: number, pending: number) => `Se creó la ${name} con ${clubs} clubes y ${pending} cupos por definir.`,
  summary: (name: string, assigned: number, pending: number) => `${name}: ${assigned} clubes asignados · ${pending} cupos por definir.`,
  open: (name: string) => `Abrir ${name}`,
  participants: (name: string) => `Participantes de la ${name}`,
  columns: { slot: "Cupo", club: "Club", status: "Estado", phase: "Fase", detail: "Detalle" },
  pending: "Por definir",
  manualDetail: (note: string, url?: string) => `Asignado a mano: ${note}${url ? ` (${url})` : ""}`,
  chile4: {
    title: "Partido por Chile 4",
    recorded: { libertadores: (club: string) => `Registrado: ${club} ganó el partido.`,
      sudamericana: (club: string) => `Registrado: ${club} perdió el partido y juega la Sudamericana.` },
    winner: "Ganador del partido único (va a la Libertadores; el otro, a la Sudamericana)",
    note: "Nota del partido por Chile 4",
    reference: "Referencia del partido (HTTPS, opcional)",
    submit: "Registrar partido por Chile 4",
    unknown: "Todavía no se sabe quiénes juegan por Chile 4: confirma el cierre de la Liga de Primera y sus copas.",
    done: (winner?: string, loser?: string) => `Partido por Chile 4 registrado: ${winner} va a la Libertadores y ${loser} a la Sudamericana.`,
    failed: "No se pudo registrar el partido.",
  },
  assign: {
    title: "Asignar un cupo por definir",
    slot: "Cupo",
    choose: "Selecciona un cupo",
    club: "Club",
    note: "Nota de la asignación",
    reference: "Referencia de la asignación (HTTPS, opcional)",
    submit: "Asignar cupo",
    done: (label: string, club: string) => `Cupo ${label} asignado a ${club}.`,
    failed: "No se pudo asignar el cupo.",
  },
} as const;
