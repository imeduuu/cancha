import {ClubAssociationsNavigation} from "./components/club-associations-access";
import {SportsDecisionsNavigation} from "./components/sports-decisions-access";
import {DrawCenterNavigation} from "./components/draw-center-access";
import { HistoricalArchiveNavigation } from "./components/historical-archive-access";
import { SeasonClosureNavigation } from "./components/season-closure-access";
import { withParticipantNames } from "./participant-name";
import { LibraryWriteContext } from "./library-write-context";
import { sportingStorageKeys } from "../infrastructure/persistence/library-write-lock";
import { SaveRecoveryNavigation, type SaveRecoveryRequest } from "./components/save-recovery-access";
import { SaveCheckpoints } from "@cancha/core/application/services/save-checkpoints";
import { IndexedDbSaveCheckpointStore } from "../infrastructure/persistence/indexed-db-save-checkpoint-store";
import { SeasonSimulationNavigation } from "./components/season-simulation-access";
import { SeasonSimulationCenter } from "./components/season-simulation-center";
import {registerNationalCupRegulation} from "@cancha/core/application/use-cases/register-national-cup-regulation";
import { planSeason } from "./plan-season-module";
import {HeadToHeadAccess} from "./components/head-to-head-access";
import {clubOccurrenceKey} from "@cancha/core/application/services/club-history";
import { reviewContinentalEdition, confirmContinentalEdition } from "@cancha/core/application/use-cases/prepare-continental-edition";
import { SessionDraftProvider, useClearSessionDrafts } from "./session-drafts";
import { AccountProvider, useAccount } from "./account-context";
import { AccountAccess } from "./components/account-access";
import { ThemeSelect } from "./components/theme-select";
import { localLibraryNeedsMigration } from "../infrastructure/persistence/local-library-migration";
import { DeferredPanel } from "./components/deferred-panel";
import { canonicalPath, navigate, routeTournamentId, tournamentPath, usePathname } from "./client-routing";
import { publishedSeasonSource } from "../infrastructure/external-services/load-official-league-source";
import { groupCompetitions } from "@cancha/core/application/services/competition-center";
import { lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GoalScorer, KnockoutResolution, Matchday, MatchSchedule, Tournament } from "@cancha/core/domain/entities/tournament";
import type { ActivityEvent } from "@cancha/core/domain/entities/activity-event";
import type { SportsUniverseLibrary } from "@cancha/core/domain/entities/sports-universe";
import {
  activityInUniverse,
  createSportsUniverse,
  createScopedTournamentRepository,
  deleteSportsUniverse,
  setTournamentUniverseAssignments,
  tournamentsInUniverse,
  renameSportsUniverse,
} from "@cancha/core/application/services/sports-universes";
import type { MatchResult } from "@cancha/core/domain/entities/tournament";
import type { OperationalMatchStatus } from "@cancha/core/domain/entities/tournament";
import { calculateStandings, getUnresolvedStandingsTieDetails } from "@cancha/core/domain/services/standings";
import { calculateInternationalQualifications } from "@cancha/core/domain/services/international-qualification";
import { calculateRelegationAverages } from "@cancha/core/domain/services/relegation-averages";
import { isValidFixtureResult } from "@cancha/core/domain/services/match-result-validation";
import { persistTournamentProgress } from "@cancha/core/application/use-cases/persist-tournament-progress";
import { simulateFixtures, type SimulationMode } from "@cancha/core/application/use-cases/simulate-fixtures";
import { simulateArgentinaHalf, type ArgentinaTournamentHalf } from "@cancha/core/application/use-cases/simulate-argentina-half";
import { simulateChampionship } from "@cancha/core/application/use-cases/simulate-championship";
import { canGenerateSeasonCalendar, generateSeasonCalendar } from "@cancha/core/application/use-cases/generate-season-calendar";
import { chileanAscensoRegularMatchdays, isChileanAscenso } from "@cancha/core/domain/services/chilean-ascenso-playoff-progression";
import { regularDivisionTournament } from "@cancha/core/domain/services/second-division-progression";
import { updateMatchResult } from "@cancha/core/application/use-cases/update-match-result";
import { updateMatchGoalScorers } from "@cancha/core/application/use-cases/update-match-goal-scorers";
import { updateFixtureDetails } from "@cancha/core/application/use-cases/update-fixture-details";
import { updateFixtureSchedule } from "@cancha/core/application/use-cases/update-fixture-schedule";
import { updateFixtureOperationalState } from "@cancha/core/application/use-cases/update-fixture-operational-state";
import type { CalendarProgrammingProposal } from "@cancha/core/application/use-cases/program-season-calendar";
import { updateTournamentRegulations, updateTournamentRoster } from "@cancha/core/application/use-cases/update-tournament-records";
import { recordRejectedImport } from "@cancha/core/application/services/activity-log";
import { getOperationalStatusLabel } from "@cancha/core/domain/services/match-operational-status";
import type { FixtureDetailsUpdate } from "@cancha/core/domain/services/match-details";
import { createTournamentSeason } from "@cancha/core/application/use-cases/create-tournament-season";
import { setTournamentArchived } from "@cancha/core/application/use-cases/set-tournament-archived";
import {
  duplicateTournament,
  renameTournament,
  type DuplicateResultsMode,
} from "@cancha/core/application/use-cases/manage-tournaments";
import { importTournamentArchive } from "@cancha/core/application/use-cases/import-tournament-archive";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";
import type { LibraryBackend } from "../infrastructure/persistence/library-backend";
import type { CheckpointService } from "../infrastructure/persistence/checkpoint-service";
import { StandingsTable } from "./components/standings-table";
import { TournamentSummary } from "./components/tournament-summary";
import { MatchSimulationDialog, type MatchSimulationScope } from "./components/match-simulation-dialog";
import { CreateTournamentWizard, createWizardStepHeadingId } from "./components/create-tournament-wizard";
import { TournamentLibrary } from "./components/tournament-library";
import { TournamentDataDiagnostics } from "./components/tournament-data-diagnostics";
import { CompetitionAlertCenter } from "./components/competition-alert-center";
import { ActivityHistory } from "./components/activity-history";
import type {
  BackupRestoreMode,
  TournamentImportMode,
} from "./components/tournament-library";

function getTournamentPhases(matchdays: readonly Matchday[]) {
  const phases = new Map<number, string>();
  for (const matchday of matchdays) {
    if (matchday.phaseName) {
      phases.set(matchday.leg, matchday.phaseName);
    }
  }
  return [...phases].map(([leg, name]) => ({ leg, name }));
}

function getInitialTournamentLeg(tournament: Tournament): number {
  const pendingMatchday = tournament.matchdays.find(
    (matchday) => matchday.fixtures.some((fixture) =>
      !isValidFixtureResult(tournament, matchday, fixture)),
  );
  const lastMatchday = tournament.matchdays[tournament.matchdays.length - 1];
  return pendingMatchday?.leg ?? lastMatchday?.leg ?? 1;
}

import { secondDivisionKind } from "@cancha/core/domain/services/second-division-rules";
import { compactViewCopy, feedbackCopy, homeCopy, officialRefreshCopy, terms, toolNames, unofficialDataCopy } from "./copy";
import { officialRefreshTarget } from "@cancha/core/application/services/official-refresh-target";
import { isArgentinaAnnualLeague } from "@cancha/core/domain/services/argentina-league-champion";
import { argentinaLeagueFormat, isProvisionalLigaProfesional } from "@cancha/core/domain/services/argentina-league-format";
import { useCompactViewport } from "./use-compact-viewport";
import { ToastProvider, useToast, type ToastTone } from "./components/toast-region";
import { ServerWakeNotice } from "./components/server-wake-notice";
import { LoadingSkeleton } from "./components/loading-skeleton";
import { ConfirmationDialog } from "./components/confirmation-dialog";
import { HomeScreen } from "./components/home-screen";
import type { CountryId } from "./components/import-official-tournament";
import { createSampleTournament } from "@cancha/core/application/use-cases/create-sample-tournament";

const SeasonPreparationPanel = lazy(() => import("./components/season-preparation-panel").then(module => ({ default: module.SeasonPreparationPanel })));
const ChampionCards = lazy(() => import("./components/champion-card").then(module => ({ default: module.ChampionCards })));
const TournamentStatisticsPanel = lazy(() => import("./components/tournament-statistics-panel").then(module => ({ default: module.TournamentStatisticsPanel })));
const FixtureList = lazy(() => import("./components/fixture-list").then(module => ({ default: module.FixtureList })));
const ImportOfficialTournament = lazy(() => import("./components/import-official-tournament").then(module => ({ default: module.ImportOfficialTournament })));
const MatchCalendar = lazy(() => import("./components/match-calendar").then(module => ({ default: module.MatchCalendar })));
const CalendarProgrammingCenter = lazy(() => import("./components/calendar-programming-center").then(module => ({ default: module.CalendarProgrammingCenter })));
const AccountMigration = lazy(() => import("./components/account-migration").then(module => ({ default: module.AccountMigration })));
const SecondDivisionPanel = lazy(() => import("./components/second-division-panel").then(module => ({ default: module.SecondDivisionPanel })));

export interface AppProps {
  /**
   * Biblioteca que usa la aplicación durante toda su vida (para cambiarla, vuelve a
   * montar con otra `key`). Sin indicarla: localStorage, el modo sin sesión.
   */
  readonly libraryBackend?: LibraryBackend;
}

export function App({ libraryBackend }: AppProps = {}) {
  return <AccountProvider><ToastProvider><LibraryHost libraryBackend={libraryBackend} /><ServerWakeNotice /></ToastProvider></AccountProvider>;
}

type SessionLibrary =
  | { readonly userId: string; readonly backend: LibraryBackend & { dispose(): void } }
  | { readonly userId: string; readonly error: string };

async function loadSessionLibrary(account: NonNullable<ReturnType<typeof useAccount>>, userId: string) {
  const [{ SessionLibraryBackend }, session] = await Promise.all([
    import("../infrastructure/api/session-library-backend"),
    account.session(),
  ]);
  return SessionLibraryBackend.load(session, userId);
}

/**
 * Elige la biblioteca (fase 5G): sin sesión, la de este navegador (localStorage), tal
 * como antes; con sesión, la réplica de la biblioteca de la cuenta. Cada una se monta
 * con su propia `key`, así que los borradores de sesión no pasan de una a otra.
 */
function LibraryHost({ libraryBackend }: AppProps) {
  const account = useAccount();
  const userId = account?.status === "signed-in" ? account.user?.id ?? null : null;
  const [remote, setRemote] = useState<SessionLibrary | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** Usuario para el que ya se resolvió (o se pospuso) la migración en este ingreso. */
  const [migrationHandledFor, setMigrationHandledFor] = useState<string | null>(null);
  const accountRef = useRef(account);
  accountRef.current = account;

  useEffect(() => {
    const current = accountRef.current;
    if (!userId || !current) { setRemote(null); setMigrationHandledFor(null); return; }
    let active = true;
    let loaded: (LibraryBackend & { dispose(): void }) | null = null;
    setRemote(null);
    loadSessionLibrary(current, userId).then(
      backend => {
        if (!active) { backend.dispose(); return; }
        loaded = backend;
        setRemote({ userId, backend });
      },
      (error: unknown) => {
        if (active) setRemote({ userId, error: error instanceof Error ? error.message : "Error desconocido." });
      },
    );
    return () => { active = false; loaded?.dispose(); };
  }, [userId, attempt]);

  if (account?.status === "restoring") return <SessionShell><p role="status">Recuperando tu sesión…</p></SessionShell>;
  if (!userId) {
    return <SessionDraftProvider key="local"><Application key="local" libraryBackend={libraryBackend} /></SessionDraftProvider>;
  }
  if (!remote || remote.userId !== userId) return <SessionShell><p role="status">Cargando la biblioteca de tu cuenta…</p></SessionShell>;
  if ("error" in remote) {
    return <SessionShell>
      <div role="alert">
        <p>No se pudo cargar la biblioteca de tu cuenta. {remote.error}</p>
        <p>Puedes reintentar o cerrar sesión desde Cuenta para usar la biblioteca de este navegador.</p>
      </div>
      <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button>
    </SessionShell>;
  }
  if (migrationHandledFor !== userId && localLibraryNeedsMigration(userId)) {
    return <SessionShell>
      <DeferredPanel fallback={<p role="status">Cargando…</p>}>
        <AccountMigration userId={userId} backend={remote.backend} onDone={() => setMigrationHandledFor(userId)} />
      </DeferredPanel>
    </SessionShell>;
  }
  return <SessionDraftProvider key={`session:${userId}`}>
    <Application key={`session:${userId}`} libraryBackend={remote.backend} />
  </SessionDraftProvider>;
}

/** Cabecera mínima mientras se recupera la sesión o se carga la biblioteca de la cuenta. */
function SessionShell({ children }: { readonly children: ReactNode }) {
  return <main className="page-shell" aria-busy="true">
    <header className="topbar">
      <a className="brand" href="/" aria-label="Cancha, inicio">
        <span className="brand-mark" aria-hidden="true" />
        <span>cancha<span className="brand-period">.</span></span>
      </a>
      <div className="topbar-actions"><ThemeSelect /><AccountAccess /></div>
    </header>
    <section className="session-shell">{children}</section>
  </main>;
}

const SportsDecisionsCenter = lazy(()=>import("./components/sports-decisions-center").then(m=>({default:m.SportsDecisionsCenter})));
const DrawAndBracketCenter = lazy(()=>import("./components/draw-and-bracket-center").then(m=>({default:m.DrawAndBracketCenter})));
const HistoricalArchive = lazy(() => import("./components/historical-archive").then(module => ({default: module.HistoricalArchive})));
const SeasonClosureCenter = lazy(() => import("./components/season-closure-center").then(module => ({default: module.SeasonClosureCenter})));
const OfficialRefreshPanel = lazy(() => import("./components/official-refresh-panel").then(module => ({default: module.OfficialRefreshPanel})));

const tournamentToolGroups = [
  {
    name: "Calendario",
    tools: [
      {name: toolNames.calendar, description: "Consulta fechas, partidos y resultados.", route: "calendario"},
      {name: toolNames.programCalendar, description: "Organiza fechas y horarios antes de confirmar.", route: "programacion"},
      {name: toolNames.pending, description: "Revisa avisos y asuntos que necesitan atención.", route: "pendientes"},
      {name: toolNames.officialRefresh, description: officialRefreshCopy.cardDescription, route: "resultados-oficiales", officialOnly: true},
    ],
  },
  {
    name: "Reglas y decisiones",
    tools: [
      {name: toolNames.decisions, description: "Revisa decisiones pendientes y sus efectos en la temporada.", route: "decisiones"},
      {name: toolNames.regulations, description: "Consulta las reglas del partido y los criterios de desempate.", route: "reglamentos"},
      {name: toolNames.sourceIncidents, description: "Consulta correcciones documentadas para partidos importados.", route: "incidencias"},
      {name: toolNames.associations, description: "Registra y revisa asociaciones de clubes.", route: "asociaciones"},
    ],
  },
  {
    name: toolNames.draws,
    tools: [
      {name: toolNames.draws, description: "Revisa sorteos, grupos y cuadros de eliminación.", route: "sorteos"},
    ],
  },
  {
    name: "Historia y archivo",
    tools: [
      {name: toolNames.archive, description: "Consulta temporadas anteriores y sus antecedentes.", route: "archivo"},
      {name: toolNames.activity, description: "Revisa los cambios registrados en esta temporada.", route: "actividad"},
    ],
  },
  {
    name: "Cierre de temporada",
    tools: [
      {name: toolNames.closeSeason, description: "Revisa resultados y condiciones antes de confirmar el cierre.", route: "cierre"},
      {name: toolNames.simulation, description: "Prepara y revisa una simulación antes de aplicarla.", route: "simulacion"},
    ],
  },
  {
    name: toolNames.diagnostics,
    tools: [
      {name: "Revisar datos", description: "Comprueba la coherencia de los datos de este torneo y revisa ligas importadas con datos dudosos.", route: "diagnostico"},
    ],
  },
] as const;

function simulationCompletionMessage(simulatedCount: number, replacedResultCount: number, notices: readonly string[] = []) {
  if (simulatedCount === 0) return "No había partidos pendientes en esta selección.";
  const simulated = `Se simularon ${simulatedCount} ${simulatedCount === 1 ? "partido" : "partidos"}`;
  const summary = replacedResultCount === 0
    ? `${simulated}.`
    : `${simulated}; se reemplazaron ${replacedResultCount} ${replacedResultCount === 1 ? "resultado existente" : "resultados existentes"}.`;
  // Core explains constraints it respected (e.g. a decider implied by the published Liguilla).
  return [summary, ...new Set(notices)].join(" ");
}

function Application({ libraryBackend }: AppProps) {
  const pathname = usePathname();
  const account = useAccount();
  const [repository] = useState<LibraryBackend>(() => libraryBackend ?? new LocalStorageTournamentRepository(true));
  const [initialSnapshot] = useState(() => { try { return repository.snapshot(); } catch { return null; } });
  const acknowledgedLibrary = useRef(initialSnapshot);
  const writing = useRef(false);
  const [externalChange, setExternalChange] = useState(false);
  const toast = useToast();
  const compact = useCompactViewport();
  const [viewToolsOpen, setViewToolsOpen] = useState(false);
  /** Hora del último aviso breve y de la última confirmación de guardado (ver `savedSerial`). */
  const lastNoticeAt = useRef(Number.NEGATIVE_INFINITY);
  const lastSavedAt = useRef(0);
  /** Aviso breve (simular, guardar, importar, eliminar); sin región de avisos, mensaje en la pantalla. */
  const notify = useCallback((message: string, tone: ToastTone = "success") => {
    lastNoticeAt.current = Date.now();
    if (toast) toast(message, tone);
    else setFeedback(message);
  }, [toast]);
  const [persistenceStatus, setPersistenceStatusState] = useState<"ready" | "saved" | "error">("ready");
  /** Cuenta cada confirmación de guardado: en móvil cada una se avisa como aviso breve. */
  const [savedSerial, setSavedSerial] = useState(0);
  const setPersistenceStatus = useCallback((status: "ready" | "saved" | "error") => {
    setPersistenceStatusState(status);
    if (status === "saved") { lastSavedAt.current = Date.now(); setSavedSerial(serial => serial + 1); }
  }, []);
  // En móvil la confirmación no ocupa espacio fijo sobre los partidos: es un aviso breve. Si la misma
  // acción ya dio su propio aviso (p. ej. «Se simularon…»), no se reemplaza por uno genérico.
  useEffect(() => {
    if (savedSerial === 0) return;
    const ownNotice = Math.abs(lastSavedAt.current - lastNoticeAt.current) < 1000;
    if (compact && screen === "tournament" && toast && !ownNotice) toast(feedbackCopy.savedOnDevice);
    // Sólo reacciona a una confirmación nueva, no a cambios de pantalla o de ancho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSerial]);
  const runWrite = useCallback(async function runWrite<T>(action: () => T): Promise<T> {
    if (writing.current) { setFeedback("Ya hay una escritura en curso. Espera a que termine."); throw new Error("Ya hay una escritura en curso. Espera a que termine."); }
    writing.current = true;
    const expected = acknowledgedLibrary.current;
    if (expected === null) { writing.current = false; throw new Error("No se pudo leer el almacenamiento. Descarga los datos de recuperación antes de editar."); }
    try {
      const committed = await repository.coordinate(expected, () => {
        const result = action();
        if (result instanceof Promise) { void result.catch(() => {}); throw new Error("La escritura debe finalizar dentro del bloqueo."); }
        return {result, snapshot: repository.snapshot()};
      });
      acknowledgedLibrary.current = committed.snapshot;
      return committed.result;
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "No se pudo guardar.");
      setPersistenceStatus("error");
      try { setExternalChange(repository.snapshot() !== acknowledgedLibrary.current); }
      catch { setExternalChange(true); }
      throw error;
    } finally { writing.current = false; }
  }, [repository, setPersistenceStatus]);
  useEffect(() => repository.subscribeExternalChanges?.(() => {
    try { setExternalChange(repository.snapshot() !== acknowledgedLibrary.current); }
    catch { setExternalChange(true); }
  }), [repository]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === null || sportingStorageKeys.some(key => key === event.key)) {
        try { setExternalChange(repository.snapshot() !== acknowledgedLibrary.current); }
        catch { setExternalChange(true); }
      }
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [repository]);
  function refreshExternalLibrary() {
    // Keep the current editor and its drafts mounted. Refresh the read models only;
    // continuing a stale editor still requires reopening it from the library.
    try {
      setSavedTournaments(repository.findAll());
      setActivityEvents(repository.findActivity());
      setExternalChange(true);
      setFeedback("Biblioteca actualizada. Tus borradores siguen abiertos. Para editar con los datos actuales, vuelve a abrir la competición desde la Biblioteca.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "No se pudo actualizar la biblioteca.");
    }
  }
  function reopenExternalLibrary() {
    if (!window.confirm("Se cerrarán los formularios y revisiones abiertos. Los borradores de sesión se conservarán; al abrir un partido modificado se usarán sus datos guardados actuales. ¿Continuar?")) return;
    showCurrentLibrary();
  }
  /** Vuelve a la biblioteca guardada actual, cerrando formularios y revisiones (los borradores se conservan). */
  function showCurrentLibrary() {
    try {
      const snapshot = repository.snapshot();
      const current = repository.findAll(), universes = repository.getSportsUniverseLibrary();
      const activity = repository.findActivity();
      if (repository.snapshot() !== snapshot) throw new Error("La biblioteca volvió a cambiar. Revisa nuevamente.");
      acknowledgedLibrary.current = snapshot;
      setSavedTournaments(current);setUniverseLibrary(universes);setActivityEvents(activity);
      setScreen("library");setTournament(null);setSimulationCenterOpen(false);setSaveOrigin(null);setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);
      setLibraryRevision(value => value + 1);setExternalChange(false);setFeedback("");
    } catch (error) { setFeedback(error instanceof Error ? error.message : "No se pudo abrir la biblioteca actual."); }
  }
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const activeCompetition = tournament ? groupCompetitions([tournament])[0] : null;
  const [savedTournaments, setSavedTournaments] = useState<readonly Tournament[]>([]);
  const [screen, setScreen] = useState<"home" | "library" | "setup" | "tournament">(
    () => typeof window !== "undefined" && window.location.pathname === "/" ? "home" : "library");
  const [setupEntry, setSetupEntry] = useState<{country: CountryId; focus: "import" | "custom" | null; request: number}>({country: "chile", focus: null, request: 0});
  const [sampleState, setSampleState] = useState<{busy: boolean; error: string}>({busy: false, error: ""});
  const clearSessionDrafts = useClearSessionDrafts();
  const [libraryRevision, setLibraryRevision] = useState(0);
  const [saveRecoveryRequest, setSaveRecoveryRequest] = useState<SaveRecoveryRequest | null>(null);
  const saveRequestCounter = useRef(0);
  const [saveOrigin, setSaveOrigin] = useState<{screen: typeof screen; universeId: string | null; trigger: HTMLElement | null} | null>(null);
  const showCurrentLibraryRef = useRef(showCurrentLibrary);
  showCurrentLibraryRef.current = showCurrentLibrary;
  const handleRestoreBackupRef = useRef(handleRestoreBackup);
  handleRestoreBackupRef.current = handleRestoreBackup;
  const checkpointService = useMemo<CheckpointService>(() => repository.createCheckpointService?.(() => {
      showCurrentLibraryRef.current();
      setFeedback("Biblioteca restaurada desde el punto de guardado de tu cuenta.");
    })
    ?? new SaveCheckpoints(new IndexedDbSaveCheckpointStore(), () => {
    const report = repository.findAllWithRecoveryReport();
    if (report.warnings.length) throw new Error(`No se puede proteger una biblioteca incompleta: ${report.warnings.join(" ")}`);
    return {tournaments: report.tournaments, activity: repository.findActivity(), universes: repository.getSportsUniverseLibrary()};
  }, (parsed, lease) => {
    const committed = repository.commitUnderLibraryLock(repository.snapshot(), () => {
      const result = handleRestoreBackupRef.current(parsed.tournaments, "replace", parsed.activity, parsed.universes);
      return {result, snapshot: repository.snapshot()};
    }, lease);
    acknowledgedLibrary.current = committed.snapshot;
    return committed.result;
  }), [repository]);
  const [h2hFocus,setH2HFocus]=useState<{a:string;b:string}|null>(null);
  const activityReturnToLibrary = useRef(false);
  const [simulationTargetId, setSimulationTargetId] = useState<string>();
  const [simulationCenterOpen, setSimulationCenterOpen] = useState(false);
  const [decisionsOpen,setDecisionsOpen]=useState(false);
  const [decisionsTargetId,setDecisionsTargetId]=useState<string>();
  const [drawOpen,setDrawOpen]=useState(false);
  const [drawTargetId,setDrawTargetId]=useState<string>();
  const [affiliationRequest,setAffiliationRequest]=useState<{teamId?:string;request:number}>();
  const affiliationRequestSerial=useRef(0);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [closureOpen, setClosureOpen] = useState(false);
  const [closureTargetId, setClosureTargetId] = useState<string>();
  const [closurePlanningRequest, setClosurePlanningRequest] = useState<{request: number; tournamentId: string; kind?: "planning" | "qualification" | "competitions"}>();
  const closureRequestCounter = useRef(0);
  const closureTrigger = useRef<HTMLElement | null>(null);
  function openDecisions(target?:Tournament){if (target) navigate(tournamentPath(target.id, "herramientas/decisiones"));setDecisionsTargetId(target?.id);setDecisionsOpen(true);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);setSimulationCenterOpen(false);setH2HFocus(null);setActivityFocus(null);}
  function openDraws(target?:Tournament){if (target) navigate(tournamentPath(target.id, "herramientas/sorteos"));setAffiliationRequest(undefined);setDecisionsOpen(false);setDrawTargetId(target?.id);setDrawOpen(true);setArchiveOpen(false);setClosureOpen(false);setSimulationCenterOpen(false);setH2HFocus(null);setActivityFocus(null);}
  /** Ruta desde la que se abrió el cierre o el archivo, para «Volver al contexto anterior». */
  const overlayReturnPath = useRef<string | null>(null);
  function rememberOverlayOrigin() {
    const current = window.location.pathname;
    overlayReturnPath.current = /\/herramientas\/(cierre|archivo)$/.test(current) ? overlayReturnPath.current : current;
  }
  function returnFromOverlay() {
    const origin = overlayReturnPath.current;
    overlayReturnPath.current = null;
    if (origin) navigate(origin);
    else returnToTools();
  }
  function openArchive() {
    rememberOverlayOrigin();
    if (tournament) navigate(tournamentPath(tournament.id, "herramientas/archivo"));
    setDecisionsOpen(false);setDrawOpen(false);
    setArchiveOpen(true);setClosureOpen(false);setSimulationCenterOpen(false);setH2HFocus(null);setActivityFocus(null);
  }
  function archiveFlow(kind: "planning" | "qualification" | "competitions", target?: Tournament) {
    setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setScreen("library");closureRequestCounter.current += 1;
    setClosurePlanningRequest({request:closureRequestCounter.current,tournamentId:target?.id ?? "",kind});
  }
  function openClosure(target?: Tournament) {
    const routeTournament = target ?? tournament;
    rememberOverlayOrigin();
    if (routeTournament) navigate(tournamentPath(routeTournament.id, "herramientas/cierre"));
    setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);
    const active = document.activeElement;
    closureTrigger.current = active instanceof HTMLElement && active.matches("button, a[href], input, select, textarea, [tabindex]") ? active : null;
    setClosureTargetId(target?.id);setClosureOpen(true);setSimulationCenterOpen(false);setH2HFocus(null);setActivityFocus(null);
  }
  function returnToTools() {
    if (tournament) navigate(tournamentPath(tournament.id, "herramientas"));
  }
  function closeClosure() {
    setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);
    returnFromOverlay();
    requestAnimationFrame(() => closureTrigger.current?.isConnected && closureTrigger.current.focus());
  }
  function closurePlanning(target: Tournament) {
    setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);setScreen("library");closureRequestCounter.current += 1;
    setClosurePlanningRequest({request: closureRequestCounter.current, tournamentId: target.id});
    setFeedback(`Planificación abierta desde ${target.name}. Selecciona expresamente el origen y la edición de destino; sus validaciones se mantienen.`);
  }
  const [calendarView, setCalendarView] = useState(false);
  const [programmingView, setProgrammingView] = useState(false);
  const [programmingReturnToCalendar, setProgrammingReturnToCalendar] = useState(false);
  const [alertsView, setAlertsView] = useState(false);
  const [activityFocus, setActivityFocus] = useState<{
    tournamentId?: string;
    fixtureId?: string;
  } | null>(null);
  const [calendarInitialized, setCalendarInitialized] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [simulationMode, setSimulationMode] = useState<SimulationMode>("pendingOnly");
  /** Simulación que reemplaza resultados existentes: espera confirmación explícita. */
  const [overwriteRequest, setOverwriteRequest] = useState<{ readonly count: number; readonly run: () => void } | null>(null);
  const [simulationDialogOpen, setSimulationDialogOpen] = useState(false);
  const [simulationScope, setSimulationScope] = useState<MatchSimulationScope>("nextMatchday");
  const [selectedLeg, setSelectedLeg] = useState(1);
  const [argentinaTableView, setArgentinaTableView] = useState("zona-a");
  const [feedback, setFeedback] = useState("");
  const [loadError, setLoadError] = useState("");
  const [recoveryWarning, setRecoveryWarning] = useState("");
  const [pendingScrollFixtureId, setPendingScrollFixtureId] = useState<string | null>(null);
  const [pendingFocusTargetId, setPendingFocusTargetId] = useState<string | null>(null);
  const [activityEvents, setActivityEvents] = useState<readonly ActivityEvent[]>([]);
  const [universeLibrary, setUniverseLibrary] = useState<SportsUniverseLibrary>({
    version: 1,
    activeUniverseId: null,
    universes: [],
    assignments: {},
  });
  const scopedRepository = useMemo(
    () => createScopedTournamentRepository(
      repository,
      universeLibrary.activeUniverseId,
      () => repository.getSportsUniverseLibrary(),
    ),
    [repository, universeLibrary.activeUniverseId],
  );
  const scopedTournaments = useMemo(
    () => tournamentsInUniverse(savedTournaments, universeLibrary),
    [savedTournaments, universeLibrary],
  );
  const scopedTournamentIds = useMemo(
    () => new Set(scopedTournaments.map(({ id }) => id)),
    [scopedTournaments],
  );
  const allTournamentIds = useMemo(
    () => new Set(savedTournaments.map(({ id }) => id)),
    [savedTournaments],
  );
  const scopedActivityEvents = useMemo(
    () => activityInUniverse(
      activityEvents,
      scopedTournamentIds,
      universeLibrary.activeUniverseId,
      allTournamentIds,
    ),
    [activityEvents, scopedTournamentIds, universeLibrary.activeUniverseId, allTournamentIds],
  );
  function refreshSourceActivity() {
    try { setActivityEvents(repository.findActivity?.() ?? []); }
    catch (error) { setLoadError(error instanceof Error ? error.message : "No se pudo leer el historial."); }
  }
  const [recoverySnapshotAvailable, setRecoverySnapshotAvailable] = useState(false);
  const isCreatingTournament = screen === "setup";
  const phases = useMemo(() => tournament?.format === "staged"
    ? getTournamentPhases(tournament.matchdays)
    : [], [tournament?.format, tournament?.matchdays]);
  const activeLeg = tournament ? Math.min(selectedLeg, tournament.legs) : 1;
  const activePhase = phases.find((phase) => phase.leg === activeLeg);
  const visibleMatchdays = useMemo(() => tournament && activePhase
    ? tournament.matchdays.filter((matchday) => matchday.phaseName === activePhase.name)
    : tournament?.matchdays ?? [], [activePhase, tournament]);
  const secondKind = tournament ? secondDivisionKind(tournament) : undefined;
  const isSecondDivisionPlayoffPhase = Boolean(secondKind && activePhase && activePhase.name !== "Fase regular");
  // Liga Profesional with Apertura and Clausura: zones in 2026, one table of 30 from 2027 (by competition and phase).
  const isArgentinaTournament = !!tournament && isArgentinaAnnualLeague(tournament);
  const argentinaZones = isArgentinaTournament && argentinaLeagueFormat(tournament!) === "zones";
  const unofficialLeague = isArgentinaTournament && isProvisionalLigaProfesional(tournament!);
  const isChileanAscensoTournament = !!tournament && isChileanAscenso(tournament);
  const isChileanAscensoPlayoffPhase = isChileanAscensoTournament
    && Boolean(activePhase?.name.startsWith("Liguilla de Ascenso"));
  const isContinentalTournament = tournament?.id.startsWith("conmebol-") ?? false;
  const isContinentalGroupPhase = isContinentalTournament
    && Boolean(activePhase?.name.includes("Fase de grupos"));
  const isCupKnockoutPhase = tournament?.competitionType === "cup"
    && Boolean(activePhase)
    && !Boolean(activePhase?.name.toLocaleLowerCase("es").includes("grupo"));
  const activeCupStage = tournament?.knockoutStages?.find((stage) =>
    activePhase?.name.toLocaleLowerCase("es").startsWith(stage.name.toLocaleLowerCase("es")),
  );
  const regularSeasonMatchdays = tournament?.matchdays.filter((matchday) =>
    matchday.phaseName?.includes("Fase regular")
    || matchday.phaseName?.includes("Fase de grupos"),
  ) ?? [];
  const selectedTournamentHalf = activePhase?.name.includes("Clausura") ? "Clausura" : "Apertura";
  const selectedArgentinaGroup = argentinaTableView === "zona-b" ? "Zona B" : "Zona A";
  const argentinaStandingsMatchdays = argentinaTableView === "annual"
    ? regularSeasonMatchdays
    : regularSeasonMatchdays.filter((matchday) =>
      matchday.phaseName?.includes(selectedTournamentHalf),
    );
  const argentinaStandingsTeams = argentinaTableView === "annual" || !argentinaZones
    ? tournament?.teams ?? []
    : tournament?.teams.filter((team) => team.groupName === selectedArgentinaGroup) ?? [];
  const visibleTeamIds = new Set(visibleMatchdays.flatMap((matchday) =>
    matchday.fixtures.flatMap((fixture) => [fixture.homeTeamId, fixture.awayTeamId]),
  ));
  const standingsTournament = isArgentinaTournament && tournament
    ? {
      ...tournament,
      teams: argentinaStandingsTeams,
      matchdays: argentinaStandingsMatchdays,
    }
    : tournament && activePhase
      ? {
        ...tournament,
        teams: tournament.teams.filter((team) => visibleTeamIds.has(team.id)),
        matchdays: visibleMatchdays,
      }
      : tournament;
  const continentalGroupStandings = isContinentalGroupPhase && tournament
    ? [...new Set(tournament.teams
      .map((team) => team.groupName)
      .filter((groupName): groupName is string => Boolean(groupName)))].map((groupName) => {
      const groupTeams = tournament.teams.filter((team) => team.groupName === groupName);
      return {
        groupName,
        standingsTournament: {
          ...tournament,
          teams: groupTeams,
          matchdays: visibleMatchdays,
        },
        standings: calculateStandings({
          ...tournament,
          teams: groupTeams,
          matchdays: visibleMatchdays,
        }),
      };
    })
    : [];
  const standings = withParticipantNames(standingsTournament ? calculateStandings(standingsTournament) : [], standingsTournament);
  // Resumen: leagues with a single regular-phase table keep showing it during their decider or playoffs.
  // Primera Nacional (two zones) keeps its own panel.
  const summaryRegularTournament = tournament && isChileanAscensoTournament
    ? { ...tournament, matchdays: chileanAscensoRegularMatchdays(tournament) }
    : tournament && secondKind === "brasil" ? regularDivisionTournament(tournament) : undefined;
  const summaryStandings = summaryRegularTournament && screen === "tournament"
    ? calculateStandings(summaryRegularTournament)
    : undefined;
  const unresolvedStandingTies = standingsTournament
    ? getUnresolvedStandingsTieDetails(standingsTournament, standings)
    : [];
  const internationalQualifications = standingsTournament?.competitionRules?.internationalQualification
    ? calculateInternationalQualifications(
      standings,
      standingsTournament,
      scopedTournaments,
      standingsTournament.competitionRules.internationalQualification,
      standingsTournament.competitionRules.verification.placements,
    )
    : undefined;
  const relegationAverages = standingsTournament?.competitionRules?.relegationAverage
    ? calculateRelegationAverages(
      standingsTournament,
      scopedTournaments,
      standingsTournament.competitionRules.relegationAverage,
    )
    : undefined;
  const nextPendingMatchday = tournament?.matchdays.find((matchday) =>
    matchday.fixtures.some((fixture) => !isValidFixtureResult(tournament, matchday, fixture)),
  );
  const nextPendingFixture = tournament && nextPendingMatchday?.fixtures.find((fixture) =>
    !isValidFixtureResult(tournament, nextPendingMatchday, fixture));
  const simulationFixtureIds = useMemo(() => {
    if (!tournament) return [];
    if (simulationScope === "argentinaHalf") {
      const phasePrefix = `Torneo ${selectedTournamentHalf} ·`;
      return tournament.matchdays
        .filter((matchday) => matchday.phaseName?.startsWith(phasePrefix))
        .flatMap((matchday) => matchday.fixtures.map((fixture) => fixture.id));
    }
    if (simulationScope === "championship") {
      return tournament.matchdays.flatMap((matchday) => matchday.fixtures.map((fixture) => fixture.id));
    }

    const targetMatchday = simulationScope === "nextMatchday"
      ? nextPendingMatchday
      : tournament.matchdays.find((matchday) => matchday.leg === activeLeg) ?? nextPendingMatchday;
    if (!targetMatchday) return [];
    if (simulationScope === "nextMatchday") {
      return targetMatchday.fixtures.map((fixture) => fixture.id);
    }

    const stageMatchdays = tournament.format === "staged"
      ? tournament.matchdays.filter((matchday) => matchday.phaseName === targetMatchday.phaseName)
      : tournament.matchdays.filter((matchday) => matchday.leg === targetMatchday.leg);
    return stageMatchdays.flatMap((matchday) => matchday.fixtures.map((fixture) => fixture.id));
  }, [activeLeg, nextPendingMatchday, selectedTournamentHalf, simulationScope, tournament]);
  const selectedSimulationFixtures = tournament
    ? tournament.matchdays.flatMap((matchday) => matchday.fixtures)
      .filter((fixture) => simulationFixtureIds.includes(fixture.id))
    : [];
  const simulationCount = selectedSimulationFixtures.filter((fixture) =>
    simulationMode === "overwrite" || !fixture.result,
  ).length;
  const existingSimulationResultCount = selectedSimulationFixtures.filter((fixture) => fixture.result).length;

  useEffect(() => {
    async function load() { try {
      const recoveryReport = repository.findAllWithRecoveryReport();
      const savedUniverseLibrary = repository.getSportsUniverseLibrary();
      setUniverseLibrary(savedUniverseLibrary);
      setSavedTournaments(recoveryReport.tournaments);
      setActivityEvents(repository.findActivity?.() ?? []);
      const snapshotStatus = repository.getRecoverySnapshotStatus();
      setRecoverySnapshotAvailable(snapshotStatus.available);
      const recoveryWarnings = [
        ...recoveryReport.warnings,
        ...(snapshotStatus.warning ? [snapshotStatus.warning] : []),
      ];
      if (recoveryWarnings.length > 0) {
        setRecoveryWarning(recoveryWarnings.join(" "));
      }
      const activeId = repository.getActiveTournamentId();
      const inUniverse = tournamentsInUniverse(recoveryReport.tournaments, savedUniverseLibrary);
      // Un enlace directo abre su torneo desde el primer cuadro: nunca se pinta antes el activo.
      const routeId = routeTournamentId(window.location.pathname);
      const routeTournament = routeId === undefined ? undefined : inUniverse.find(({ id }) => id === routeId);
      const savedTournament = routeTournament
        ?? (routeId === undefined ? inUniverse.find(({ id }) => id === activeId) ?? inUniverse[0] : undefined);
      if (savedTournament) {
        const loadingScopedRepository = createScopedTournamentRepository(
          repository,
          savedUniverseLibrary.activeUniverseId,
          () => savedUniverseLibrary,
        );
        const preparedTournament = navigator.locks ? await runWrite(() => persistTournamentProgress(savedTournament, loadingScopedRepository)) : savedTournament;
        repository.setActiveTournamentId(preparedTournament.id);
        setTournament(preparedTournament);
        setSavedTournaments(repository.findAll());
        setSelectedLeg(getInitialTournamentLeg(preparedTournament));
        // En el inicio se ofrece «Continuar con…»; «Mis torneos» y «Crear torneo» los pone la ruta;
        // las demás rutas abren el torneo.
        const path = canonicalPath(window.location.pathname);
        if (path !== "/" && path !== "/torneos" && path !== "/torneos/nuevo") setScreen("tournament");
      } else if (!inUniverse.length) {
        repository.setActiveTournamentId(null);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "No se pudieron cargar los campeonatos.");
    } finally {
      setLibraryLoading(false);
    } }
    void load();
  }, [repository, runWrite]);

  useEffect(() => {
    if (libraryLoading) return;
    try {
      setActivityEvents(repository.findActivity?.() ?? []);
      const snapshotStatus = repository.getRecoverySnapshotStatus();
      setRecoverySnapshotAvailable(snapshotStatus.available);
      if (snapshotStatus.warning) {
        setRecoveryWarning((current) => current.includes(snapshotStatus.warning!)
          ? current
          : [current, snapshotStatus.warning].filter(Boolean).join(" "));
      }
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "No se pudo leer el historial o la copia de recuperación.";
      setLoadError((current) => current || message);
    }
  }, [libraryLoading, repository, savedTournaments, tournament]);

  useEffect(() => {
    if (!pendingScrollFixtureId) {
      return;
    }

    // La lista de partidos se carga en diferido: se reintenta unos cuadros hasta que el partido exista.
    let frame = 0;
    let attempts = 0;
    const focusFixture = () => {
      const target = document.getElementById(
        `${calendarView ? "calendar-fixture" : "fixture"}-${pendingScrollFixtureId}`,
      );
      if (target) {
        target.scrollIntoView?.({ behavior: "smooth", block: "center" });
        target.focus({ preventScroll: true });
      } else if (++attempts < 60) {
        frame = window.requestAnimationFrame(focusFixture);
        return;
      }
      setPendingScrollFixtureId(null);
    };
    frame = window.requestAnimationFrame(focusFixture);

    return () => window.cancelAnimationFrame(frame);
  }, [calendarView, pendingScrollFixtureId, visibleMatchdays]);

  useEffect(() => {
    if (!pendingFocusTargetId) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(pendingFocusTargetId);
      if (target) {
        if (target instanceof HTMLDetailsElement) target.open = true;
        target.scrollIntoView?.({ behavior: "smooth", block: "center" });
        target.focus({ preventScroll: true });
      }
      setPendingFocusTargetId(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingFocusTargetId, alertsView, calendarView]);

  function simulateSingleFixture(fixtureId: string) {
    const run = () => handleSimulate([fixtureId], "overwrite");
    const hasResult = tournament?.matchdays.some((matchday) =>
      matchday.fixtures.some((fixture) => fixture.id === fixtureId && fixture.result));
    if (hasResult) setOverwriteRequest({ count: 1, run });
    else run();
  }

  function handleSimulate(fixtureIds: readonly string[], mode = simulationMode) {
    void runWrite(() => simulateWithinWrite(fixtureIds, mode)).catch(() => {});
  }

  function simulateWithinWrite(fixtureIds: readonly string[], mode = simulationMode) {
    if (!tournament) {
      return;
    }

    try {
      const selectedIds = new Set(fixtureIds);
      const replacedResultCount = mode === "overwrite"
        ? tournament.matchdays.flatMap((matchday) => matchday.fixtures)
          .filter((fixture) => selectedIds.has(fixture.id) && fixture.result).length
        : 0;
      const result = simulateFixtures(tournament, fixtureIds, mode, scopedRepository);
      const advancedTournament = persistTournamentProgress(result.tournament, scopedRepository);
      setTournament(advancedTournament);
      setSavedTournaments(repository.findAll());
      notify(simulationCompletionMessage(result.simulatedCount, replacedResultCount, result.notices));
      setPersistenceStatus("saved");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudieron simular los partidos.", "error");
      setPersistenceStatus("error");
    }
  }

  function handleSimulateChampionship(mode = simulationMode) {
    if (!tournament) return;

    try {
      const replacedResultCount = mode === "overwrite"
        ? tournament.matchdays.flatMap((matchday) => matchday.fixtures)
          .filter((fixture) => fixture.result).length
        : 0;
      const result = simulateChampionship(tournament, mode, scopedRepository);
      setTournament(result.tournament);
      setSavedTournaments(repository.findAll());
      notify(simulationCompletionMessage(result.simulatedCount, replacedResultCount, result.notices));
      setPersistenceStatus("saved");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo simular el campeonato.", "error");
      setPersistenceStatus("error");
    }
  }

  function simulateArgentinaHalfWithinWrite(half: ArgentinaTournamentHalf, mode = simulationMode) {
    if (!tournament) return;

    try {
      const selectedIds = new Set(simulationFixtureIds);
      const replacedResultCount = mode === "overwrite"
        ? tournament.matchdays.flatMap((matchday) => matchday.fixtures)
          .filter((fixture) => selectedIds.has(fixture.id) && fixture.result).length
        : 0;
      const result = simulateArgentinaHalf(tournament, half, true, mode, scopedRepository);
      setTournament(result.tournament);
      setSavedTournaments(repository.findAll());
      const halfPhases = getTournamentPhases(result.tournament.matchdays)
        .filter((phase) => phase.name.startsWith(`Torneo ${half} ·`));
      const finalPhase = halfPhases[halfPhases.length - 1];
      if (finalPhase) setSelectedLeg(finalPhase.leg);
      notify(simulationCompletionMessage(result.simulatedCount, replacedResultCount));
      setPersistenceStatus("saved");
    } catch (error) {
      notify(error instanceof Error ? error.message : `No se pudo simular el Torneo ${half}.`, "error");
      setPersistenceStatus("error");
    }
  }

  /** Planned Chilean season without fixtures (created before calendars were generated automatically). */
  function handleGenerateSeasonCalendar() {
    if (!tournament) return;
    try {
      const next = generateSeasonCalendar(tournament.id, scopedRepository);
      setTournament(next);
      setSavedTournaments(repository.findAll());
      notify(`Se generó un calendario local: ${next.matchdays.length} jornadas, sin fechas. No es un fixture oficial.`);
      setPersistenceStatus("saved");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo generar el calendario.", "error");
      setPersistenceStatus("error");
    }
  }

  function handleSaveResult(
    fixtureId: string,
    result: MatchResult,
    knockoutResolution: KnockoutResolution | null,
  ) {
    if (!tournament) {
      return;
    }

    try {
      const updatedTournament = updateMatchResult(
        tournament,
        fixtureId,
        result,
        scopedRepository,
        knockoutResolution,
      );
      const advancedTournament = persistTournamentProgress(updatedTournament, scopedRepository);
      setTournament(advancedTournament);
      setSavedTournaments(repository.findAll());
      notify("Resultado guardado.");
      setPersistenceStatus("saved");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo guardar el resultado.", "error");
      setPersistenceStatus("error");
    }
  }

  function handleOfficialRefreshApplied(updatedTournament: Tournament, message: string = officialRefreshCopy.applied) {
    setTournament(updatedTournament);
    setSavedTournaments(repository.findAll());
    refreshSourceActivity();
    notify(message);
    setPersistenceStatus("saved");
  }

  function handleSaveGoalScorers(fixtureId: string, goalScorers: readonly GoalScorer[]) {
    if (!tournament) return;
    try {
      const updatedTournament = updateMatchGoalScorers(
        tournament,
        fixtureId,
        goalScorers,
        scopedRepository,
      );
      setTournament(updatedTournament);
      setSavedTournaments(repository.findAll());
      notify("Autores de goles guardados. El marcador se mantuvo sin cambios.");
      setPersistenceStatus("saved");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudieron guardar los autores de goles.", "error");
      setPersistenceStatus("error");
    }
  }

  function handleSaveFixtureDetails(fixtureId: string, update: FixtureDetailsUpdate) {
    if (!tournament) return;
    try {
      const updatedTournament = updateFixtureDetails(tournament, fixtureId, update, scopedRepository);
      setTournament(updatedTournament);
      setSavedTournaments(repository.findAll());
      notify("Detalles del partido guardados. El marcador se mantuvo sin cambios.");
      setPersistenceStatus("saved");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudieron guardar los detalles del partido.";
      notify(message, "error");
      setPersistenceStatus("error");
      throw new Error(message);
    }
  }

  function handleSaveFixtureSchedule(fixtureId: string, schedule: MatchSchedule | null): boolean {
    if (!tournament) return false;
    try {
      const updatedTournament = updateFixtureSchedule(tournament, fixtureId, schedule, scopedRepository);
      setTournament(updatedTournament);
      setSavedTournaments(repository.findAll());
      notify("Programación del partido guardada.");
      setPersistenceStatus("saved");
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo guardar la programación.", "error");
      setPersistenceStatus("error");
      return false;
    }
  }

  function handleUpdateOperationalStatus(
    fixtureId: string,
    status: OperationalMatchStatus,
    note: string,
    confirmedAmbiguousResult: boolean,
  ): boolean {
    if (!tournament) return false;
    try {
      const updatedTournament = updateFixtureOperationalState(
        tournament,
        fixtureId,
        status,
        note,
        scopedRepository,
        undefined,
        confirmedAmbiguousResult,
      );
      setTournament(updatedTournament);
      setSavedTournaments(repository.findAll());
      notify(`Estado del partido actualizado a ${getOperationalStatusLabel(status)}. Los datos deportivos se conservaron.`);
      setPersistenceStatus("saved");
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo actualizar el estado del partido.", "error");
      setPersistenceStatus("error");
      return false;
    }
  }

  function handleSaveRoster(updatedTournament: Tournament) {
    try {
      const previous = tournament?.id === updatedTournament.id
        ? tournament
        : scopedTournaments.find(({ id }) => id === updatedTournament.id);
      if (!previous) throw new Error("No se encontró la temporada cuya plantilla quieres guardar.");
      const saved = updateTournamentRoster(previous, updatedTournament, scopedRepository);
      setTournament(saved);
      setSavedTournaments(repository.findAll());
      notify("Plantilla guardada para esta temporada.");
      setPersistenceStatus("saved");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo guardar la plantilla.", "error");
      setPersistenceStatus("error");
      throw error;
    }
  }

  function handleSaveRegulations(updatedTournament: Tournament) {
    try {
      const previous = tournament?.id === updatedTournament.id
        ? tournament
        : scopedTournaments.find(({ id }) => id === updatedTournament.id);
      if (!previous) throw new Error("No se encontró la temporada cuyo reglamento quieres guardar.");
      const saved = updateTournamentRegulations(previous, updatedTournament, scopedRepository);
      setTournament(saved);
      setSavedTournaments(repository.findAll());
      notify("Reglamento de la temporada guardado. Revisa las advertencias de los partidos existentes.");
      setPersistenceStatus("saved");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo guardar el reglamento.";
      notify(message, "error");
      setPersistenceStatus("error");
      throw new Error(message);
    }
  }

  function applyUniverseLibrary(next: SportsUniverseLibrary) {
    const previous = repository.getSportsUniverseLibrary();
    repository.setSportsUniverseLibrary(next);
    setUniverseLibrary(next);
    if (previous.activeUniverseId !== next.activeUniverseId) {
      setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);setClosureTargetId(undefined);setClosurePlanningRequest(undefined);
      setH2HFocus(null);
      setActivityFocus(null);
      setSimulationDialogOpen(false);
      setPendingScrollFixtureId(null);
      setPendingFocusTargetId(null);
      setFeedback("");
    }
    if (tournament && !tournamentsInUniverse(repository.findAll(), next)
      .some(({ id }) => id === tournament.id)) {
      setTournament(null);
      setScreen("library");
      setCalendarView(false);
      setProgrammingView(false);
      setProgrammingReturnToCalendar(false);
      setAlertsView(false);
    }
  }

  function handleSelectUniverse(id: string | null) {
    try {
      applyUniverseLibrary({ ...repository.getSportsUniverseLibrary(), activeUniverseId: id });
      setPersistenceStatus("saved");
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "No se pudo cambiar el universo activo.");
      setPersistenceStatus("error");
    }
  }

  function handleCreateUniverse(name: string, description: string) {
    const next = createSportsUniverse(repository.getSportsUniverseLibrary(), name, description);
    applyUniverseLibrary(next);
    setPersistenceStatus("saved");
  }

  function handleRenameUniverse(id: string, name: string, description: string) {
    const current = repository.getSportsUniverseLibrary();
    if (current.activeUniverseId !== id) {
      throw new Error("El universo activo cambió. Revisa nuevamente antes de editar.");
    }
    const next = renameSportsUniverse(current, id, name, description);
    applyUniverseLibrary(next);
    setPersistenceStatus("saved");
  }

  function handleDeleteUniverse(id: string) {
    const current = repository.getSportsUniverseLibrary();
    if (current.activeUniverseId !== id) {
      throw new Error("El universo activo cambió. Revisa nuevamente antes de eliminar.");
    }
    const next = deleteSportsUniverse(current, id);
    applyUniverseLibrary(next);
    setPersistenceStatus("saved");
  }

  function handleAssignTournaments(ids: readonly string[], targetId: string | null) {
    const current = repository.getSportsUniverseLibrary();
    if (current.activeUniverseId !== universeLibrary.activeUniverseId) {
      throw new Error("El universo activo cambió. Revisa nuevamente la reorganización.");
    }
    if (targetId !== null && targetId !== current.activeUniverseId) {
      throw new Error("Solo puedes incorporar torneos al universo activo. Revisa nuevamente.");
    }
    const next = setTournamentUniverseAssignments(
      current,
      ids,
      targetId,
      repository.findAll(),
      repository.findActivity?.() ?? [],
    );
    applyUniverseLibrary(next);
    setPersistenceStatus("saved");
  }

  function assignNewTournaments(ids: readonly string[], requestedUniverseId?: string | null) {
    const current = repository.getSportsUniverseLibrary();
    const universeId = requestedUniverseId === undefined
      ? current.activeUniverseId
      : requestedUniverseId;
    if (current.activeUniverseId !== universeId) {
      throw new Error("El universo activo cambió. Revisa nuevamente antes de guardar.");
    }
    if (!universeId) return;
    const next = setTournamentUniverseAssignments(
      current,
      ids,
      universeId,
      repository.findAll(),
      repository.findActivity?.() ?? [],
    );
    repository.setSportsUniverseLibrary(next);
    setUniverseLibrary(next);
  }

  function createTournament(tournament: Tournament) {
    try {
      if (repository.getSportsUniverseLibrary().activeUniverseId !== universeLibrary.activeUniverseId) {
        throw new Error("El universo activo cambió. Revisa nuevamente antes de crear el torneo.");
      }
      assignNewTournaments([tournament.id]);
      if (openTournament(persistTournamentProgress(tournament, scopedRepository))) {
        notify("Campeonato guardado y abierto. Puedes simular o ingresar resultados.");
        setPersistenceStatus("saved");
        setLoadError("");
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "No se pudo abrir el campeonato.");
      setPersistenceStatus("error");
    }
  }

  function openTournament(selectedTournament: Tournament, section = "resumen"): boolean {
    try {
      const openingSnapshot = repository.snapshot();
      const allTournaments = repository.findAll();
      const currentUniverseLibrary = repository.getSportsUniverseLibrary();
      const inUniverse = tournamentsInUniverse(allTournaments, currentUniverseLibrary);
      const current = allTournaments.find(item => item.id === selectedTournament.id);
      if (!current || !inUniverse.some(({ id }) => id === current.id)) {
        setSavedTournaments(allTournaments);
        throw new Error("El torneo no pertenece al universo activo o ya no está guardado. Revisa la biblioteca actualizada.");
      }
      repository.setActiveTournamentId(current.id);
      if (repository.snapshot() !== openingSnapshot) throw new Error("La biblioteca cambió mientras se abría. Vuelve a abrir el torneo.");
      acknowledgedLibrary.current = openingSnapshot;
      setExternalChange(false);
      setTournament(current);
      navigate(tournamentPath(current.id, section));
      setSelectedLeg(getInitialTournamentLeg(current));
      setScreen("tournament");
      setCalendarView(false);
      setAlertsView(false);
      setSavedTournaments(allTournaments);
      setFeedback("");
      // Abrir sólo recuerda el torneo activo: mantiene la confirmación de escritorio, pero en móvil
      // no es un cambio de la persona que merezca un aviso breve.
      setPersistenceStatusState("saved");
      setLoadError("");
      return true;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "No se pudo abrir el campeonato.");
      setPersistenceStatus("error");
      return false;
    }
  }

  function openTournamentCalendar(selectedTournament: Tournament) {
    if (openTournament(selectedTournament, "herramientas/calendario")) {
      setCalendarInitialized(true);
      setCalendarView(true);
      setProgrammingView(false);
    }
  }

  function handleConfirmCalendarProgramming(
    proposal: CalendarProgrammingProposal,
    current: Tournament,
  ): Promise<Tournament> {
    try {
      return import("@cancha/core/application/use-cases/program-season-calendar").then(async ({ confirmCalendarProgramming }) => {
        const currentUniverseId = repository.getSportsUniverseLibrary().activeUniverseId;
        const saved = await runWrite(() => confirmCalendarProgramming(proposal, current, scopedRepository, currentUniverseId));
        setSavedTournaments(repository.findAll());
        setActivityEvents(repository.findActivity?.() ?? []);
        if (tournament?.id === saved.id) setTournament(saved);
        setPersistenceStatus("saved");
        notify("Calendario local guardado. Resultados y simulación no fueron modificados.");
        return saved;
      }).catch((error: unknown) => {
        setPersistenceStatus("error");
        throw error;
      });
    } catch (error) {
      setPersistenceStatus("error");
      return Promise.reject(error);
    }
  }

  function toggleCalendarView() {
    if (!tournament) return;
    if (calendarView) {
      navigate(tournamentPath(tournament.id, "resumen"));
      setCalendarView(false);
    } else {
      openTournamentCalendar(tournament);
    }
    setProgrammingView(false);
  }

  function handleDuplicate(
    tournamentToDuplicate: Tournament,
    mode: DuplicateResultsMode,
  ) {
    try {
      const duplicated = duplicateTournament(tournamentToDuplicate, mode, scopedRepository);
      assignNewTournaments([duplicated.id], universeLibrary.assignments[tournamentToDuplicate.id] ?? null);
      setSavedTournaments(repository.findAll());
      setPersistenceStatus("saved");
    } catch (error) {
      setPersistenceStatus("error");
      throw error;
    }
  }

  function handleCreateSeason(
    sourceTournament: Tournament,
    season: number,
    includeSquad: boolean,
  ): Tournament {
    try {
      const created = createTournamentSeason(
        sourceTournament,
        season,
        scopedRepository,
        undefined,
        undefined,
        includeSquad,
      );
      assignNewTournaments(
        [created.id],
        universeLibrary.assignments[sourceTournament.id] ?? null,
      );
      setSavedTournaments(repository.findAll());
      if (!openTournament(created)) {
        repository.deleteById(created.id);
        setSavedTournaments(repository.findAll());
        throw new Error("La temporada se guardó, pero no se pudo seleccionarla como activa.");
      }
      notify(`Temporada ${season} creada y seleccionada.`);
      setPersistenceStatus("saved");
      return created;
    } catch (error) {
      setPersistenceStatus("error");
      throw error;
    }
  }

  function handleSetArchived(sourceTournament: Tournament, archived: boolean) {
    try {
      const updated = setTournamentArchived(sourceTournament, archived, scopedRepository);
      setSavedTournaments(repository.findAll());
      setPersistenceStatus("saved");
      if (tournament?.id === updated.id) setTournament(updated);
    } catch (error) {
      setPersistenceStatus("error");
      throw error;
    }
  }

  function handleRename(tournamentToRename: Tournament, name: string) {
    try {
      const renamed = renameTournament(tournamentToRename, name, scopedRepository);
      setSavedTournaments(repository.findAll());
      setPersistenceStatus("saved");
      if (tournament?.id === renamed.id) setTournament(renamed);
    } catch (error) {
      setPersistenceStatus("error");
      throw error;
    }
  }

  function handleDelete(tournamentToDelete: Tournament) {
    let remaining: Tournament[];
    try {
      if (!scopedTournaments.some(({ id }) => id === tournamentToDelete.id)) {
        throw new Error("El torneo ya no pertenece al universo activo. Revisa la biblioteca actualizada.");
      }
      repository.deleteById(tournamentToDelete.id);
      remaining = repository.findAll();
      setUniverseLibrary(repository.getSportsUniverseLibrary());
      setSavedTournaments(remaining);
      setPersistenceStatus("saved");
    } catch (error) {
      setPersistenceStatus("error");
      throw error;
    }
    if (tournament?.id !== tournamentToDelete.id) return;

    const nextTournament = tournamentsInUniverse(
      remaining,
      repository.getSportsUniverseLibrary(),
    )[0];
    let selectionWarning = "";
    try {
      repository.setActiveTournamentId(nextTournament?.id ?? null);
    } catch (error) {
      setPersistenceStatus("error");
      selectionWarning = error instanceof Error
        ? error.message
        : "No se pudo guardar la selección del campeonato activo.";
    }
    if (nextTournament) {
      setTournament(nextTournament);
      setSelectedLeg(getInitialTournamentLeg(nextTournament));
      setScreen("tournament");
      setFeedback(selectionWarning
        ? `Se eliminó el torneo activo. Ahora estás en "${nextTournament.name}". ${selectionWarning}`
        : `Se eliminó el torneo activo. Ahora estás en "${nextTournament.name}".`);
    } else {
      setTournament(null);
      setScreen("library");
      setFeedback("");
      if (selectionWarning) setLoadError(selectionWarning);
    }
  }

  function handleImportTournament(
    importedTournament: Tournament,
    mode: TournamentImportMode,
  ) {
    try {
      if (repository.getSportsUniverseLibrary().activeUniverseId !== universeLibrary.activeUniverseId) {
        throw new Error("El universo activo cambió. Revisa nuevamente antes de importar el torneo.");
      }
      const tournamentToSave = importTournamentArchive(importedTournament, mode, repository);
      if (!tournamentToSave) return;
      if (mode === "add" || mode === "copy") {
        assignNewTournaments([tournamentToSave.id], universeLibrary.activeUniverseId);
      }
      const refreshed = repository.findAll();
      setSavedTournaments(refreshed);
      if (tournament?.id === tournamentToSave.id) setTournament(tournamentToSave);
      return tournamentToSave;
    } catch (error) {
      setPersistenceStatus("error");
      setSavedTournaments(repository.findAll());
      throw error;
    }
  }

  function handleRestoreBackup(
    importedTournaments: readonly Tournament[],
    mode: BackupRestoreMode,
    restoredActivity: readonly ActivityEvent[] = [],
    restoredUniverses?: SportsUniverseLibrary,
  ) {
    let result: { added: number; skipped: number };
    try {
      result = repository.importTournaments(
        importedTournaments,
        mode,
        restoredActivity,
        false,
        restoredUniverses,
      );
      const refreshedUniverses = repository.getSportsUniverseLibrary();
      setUniverseLibrary(refreshedUniverses);
      setPersistenceStatus("saved");
      setLoadError("");
    } catch (error) {
      setPersistenceStatus("error");
      const reason = error instanceof Error ? error.message : "Error desconocido al restaurar el respaldo.";
      try {
        recordRejectedImport(repository, reason, importedTournaments[0]);
        setSavedTournaments(repository.findAll());
      } catch (auditError) {
        const auditReason = auditError instanceof Error ? auditError.message : "error de almacenamiento";
        throw new Error(`${reason} No se pudo guardar el rechazo en el historial: ${auditReason}`);
      }
      throw error;
    }
    const refreshed = repository.findAll();
    setActivityEvents(repository.findActivity());
    setRecoverySnapshotAvailable(repository.getRecoverySnapshotStatus().available);
    if (mode === "replace") resetRestoredInterface();
    setSavedTournaments(refreshed);
    const activeUniverseTournaments = tournamentsInUniverse(
      refreshed,
      repository.getSportsUniverseLibrary(),
    );
    const activeId = repository.getActiveTournamentId();
    const activeTournament = activeUniverseTournaments.find(({ id }) => id === activeId);
    if (mode === "replace" || (activeId && !activeTournament)) {
      const nextTournament = activeUniverseTournaments[0] ?? null;
      setTournament(nextTournament);
      if (nextTournament) {
        setSelectedLeg(getInitialTournamentLeg(nextTournament));
        setScreen("tournament");
      } else {
        setScreen("library");
      }
      if (mode === "replace") setRecoveryWarning("");
    } else if (activeTournament) {
      setTournament(activeTournament);
    }
    return result;
  }

  function handleRestoreRecoverySnapshot() {
    const result = repository.restoreRecoverySnapshot();
    resetRestoredInterface();
    const refreshed = repository.findAll();
    const restoredUniverses = repository.getSportsUniverseLibrary();
    setUniverseLibrary(restoredUniverses);
    setSavedTournaments(refreshed);
    setActivityEvents(repository.findActivity?.() ?? []);
    const snapshotStatus = repository.getRecoverySnapshotStatus();
    setRecoverySnapshotAvailable(snapshotStatus.available);
    const activeId = repository.getActiveTournamentId();
    const activeScope = tournamentsInUniverse(refreshed, restoredUniverses);
    const activeTournament = activeScope.find(({ id }) => id === activeId) ?? activeScope[0] ?? null;
    setTournament(activeTournament);
    if (activeTournament) {
      setSelectedLeg(getInitialTournamentLeg(activeTournament));
      setScreen("tournament");
    } else {
      setScreen("library");
    }
    notify("Se recuperó el estado anterior con su historial de actividad.");
    setPersistenceStatus("saved");
    setLoadError("");
    return result;
  }

  function resetRestoredInterface() {
    setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);setClosureTargetId(undefined);setClosurePlanningRequest(undefined);
    clearSessionDrafts("");setLibraryRevision(value => value + 1);
    setSimulationCenterOpen(false);setSimulationTargetId(undefined);setSaveOrigin(null);setSaveRecoveryRequest(null);
    setCalendarInitialized(false);setCalendarView(false);setProgrammingView(false);setProgrammingReturnToCalendar(false);
    setAlertsView(false);setActivityFocus(null);setH2HFocus(null);setSimulationDialogOpen(false);
    setSimulationScope("nextMatchday");
    setSimulationMode("pendingOnly");setArgentinaTableView("zona-a");setSelectedLeg(1);
    setPendingScrollFixtureId(null);setPendingFocusTargetId(null);setFeedback("");
  }
  function openSaveRecovery(name = "") {
    setSaveOrigin({screen, universeId: universeLibrary.activeUniverseId, trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null});
    saveRequestCounter.current += 1;
    setSaveRecoveryRequest({id: saveRequestCounter.current, name});setScreen("library");
  }
  function returnFromSaveRecovery() {
    const origin = saveOrigin;
    const actualUniverses = repository.getSportsUniverseLibrary(), actualTournaments = repository.findAll();
    setSavedTournaments(actualTournaments);setUniverseLibrary(actualUniverses);refreshSourceActivity();
    setSaveOrigin(null);setSaveRecoveryRequest(null);
    const available = origin?.universeId === actualUniverses.activeUniverseId
      && (!tournament || actualTournaments.some(t => t.id === tournament.id));
    if (origin && available) {
      setScreen(origin.screen);
      requestAnimationFrame(() => { if (origin.trigger?.isConnected) origin.trigger.focus(); });
    } else { setScreen("library");setSimulationCenterOpen(false); }
  }
  useEffect(() => {
    if (!libraryRevision) return;
    const frame = requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>(".workspace h2, .workspace h3");
      heading?.setAttribute("tabindex", "-1");heading?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [libraryRevision]);

  const openTournamentRef = useRef(openTournament);
  openTournamentRef.current = openTournament;
  const route = useMemo(() => {
    const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const defaultTitle = pathname === "/" ? "Inicio"
      : pathname === "/torneos" ? "Mis torneos"
      : pathname === "/torneos/nuevo" ? "Crear torneo"
        : pathname === "/cuenta" ? "Cuenta"
          : parts[0] === "torneos" && parts[1]
            ? ({ resumen: "Resumen", partidos: "Partidos", tabla: "Tabla", estadisticas: "Estadísticas", plantel: "Plantel", herramientas: "Herramientas" } as Record<string, string>)[parts[2] ?? ""] ?? "Resumen"
            : "Mis torneos";
    const toolTitles: Record<string, string> = { calendario: toolNames.calendar, programacion: toolNames.programCalendar, pendientes: toolNames.pending, actividad: toolNames.activity, decisiones: toolNames.decisions, reglamentos: toolNames.regulations, sorteos: toolNames.draws, incidencias: toolNames.sourceIncidents, asociaciones: toolNames.associations, archivo: toolNames.archive, cierre: toolNames.closeSeason, simulacion: toolNames.simulation, diagnostico: toolNames.diagnostics, "resultados-oficiales": toolNames.officialRefresh, planificacion: "Planificación", "clasificacion-internacional": "Clasificación internacional" };
    const title = parts[2] === "herramientas" ? toolTitles[parts[3] ?? ""] ?? defaultTitle : defaultTitle;
    return { parts, title };
  }, [pathname]);
  const routeSection = route.parts[2];
  const routeTool = route.parts[3];
  const isTournamentSummary = screen === "tournament"
    && (!routeSection || routeSection === "resumen");

  useEffect(() => {
    document.title = `${route.title} · Cancha`;
    if (libraryLoading) return;
    const [root, id, section, subSection] = route.parts;
    // El origen recordado sólo vale mientras el cierre o el archivo siguen abiertos.
    if (!(root === "torneos" && section === "herramientas" && (subSection === "cierre" || subSection === "archivo")))
      overlayReturnPath.current = null;
    if (pathname === "/") {
      setScreen("home");
      setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);setSimulationCenterOpen(false);
      account?.setPanelOpen(false);
    } else if (pathname === "/torneos") {
      setScreen("library");
      account?.setPanelOpen(false);
    } else if (pathname === "/torneos/nuevo") {
      setScreen("setup");
      account?.setPanelOpen(false);
    } else if (pathname === "/cuenta") {
      account?.setPanelOpen(true);
    } else if (root === "torneos" && id && id !== "nuevo") {
      const selected = repository.findAll().find((item) => item.id === id);
      if (!selected) {
        setScreen("library");
      } else {
        const routeSection = section === "herramientas" && subSection
          ? `herramientas/${subSection}`
          : section ?? "resumen";
        const tool = section === "herramientas" ? subSection : undefined;
        if (!(tool === "actividad" && activityReturnToLibrary.current)) {
          openTournamentRef.current(selected, routeSection);
        }
        const isCalendar = section === "herramientas" && subSection === "calendario";
        setCalendarInitialized(isCalendar);
        setCalendarView(isCalendar);
        setAlertsView(tool === "pendientes");
        setProgrammingView(tool === "programacion");
        setDecisionsOpen(tool === "decisiones" || tool === "incidencias");
        setDrawOpen(tool === "sorteos" || tool === "asociaciones");
        setAffiliationRequest(tool === "asociaciones" ? {request: ++affiliationRequestSerial.current} : undefined);
        setArchiveOpen(tool === "archivo");
        setClosureOpen(tool === "cierre");
        setSimulationCenterOpen(tool === "simulacion");
        if (tool === "decisiones" || tool === "incidencias") setDecisionsTargetId(id);
        if (tool === "sorteos" || tool === "asociaciones") setDrawTargetId(id);
        if (tool === "cierre") setClosureTargetId(id);
        if (tool === "actividad") setActivityFocus({ tournamentId: id });
        else setActivityFocus(null);
        if (tool === "reglamentos") setPendingFocusTargetId("match-regulations-editor");
      }
      account?.setPanelOpen(false);
    }
    const frame = requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>("main.page-shell h1");
      heading?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, route, libraryLoading, repository, account]);

  useEffect(() => {
    if (screen !== "setup" || setupEntry.focus !== "custom") return;
    let inner = 0;
    // Dos cuadros: después del foco que la ruta pone en el título de la página.
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        const heading = document.getElementById(createWizardStepHeadingId);
        heading?.scrollIntoView?.({ behavior: "smooth", block: "start" });
        heading?.focus({ preventScroll: true });
      });
    });
    return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
  }, [screen, setupEntry]);

  function openLibrary() {
    navigate("/torneos");setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);setScreen("library");
  }

  function openSetup(country: CountryId, focus: "import" | "custom" | null) {
    navigate("/torneos/nuevo");setLoadError("");
    setSetupEntry(entry => ({country, focus, request: entry.request + 1}));
    setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);setScreen("setup");
  }

  async function createSample() {
    setSampleState({busy: true, error: ""});
    try {
      await runWrite(() => createTournament(createSampleTournament(repository)));
      notify(homeCopy.sampleCreated);
      setSampleState({busy: false, error: ""});
    } catch (error) {
      setSampleState({busy: false, error: error instanceof Error ? error.message : "No se pudo crear la liga de ejemplo."});
    }
  }

  function readRawTournamentDataForRecovery() {
    return repository.readRawTournamentDataForRecovery();
  }

  const showWelcome = savedTournaments.length === 0 && !loadError && !recoveryWarning;
  const homeTournament = scopedTournaments.find(item => item.id === tournament?.id) ?? scopedTournaments[0];
  const homeHasHeading = screen === "home" && !libraryLoading && (showWelcome || Boolean(homeTournament));
  // Un solo h1 visible por pantalla. Inicio, Resumen y el asistente de creación tienen el suyo;
  // en las demás lo pone la aplicación. En herramientas, el h1 nombra la sección y cada
  // herramienta lleva su propio h2 (sin títulos repetidos).
  const showPageTitle = !isTournamentSummary && !homeHasHeading && screen !== "setup";
  const pageTitle = route.parts[0] === "torneos" && route.parts[1] && route.parts[1] !== "nuevo" && tournament
    ? { context: tournament.name, title: routeSection === "herramientas" ? "Herramientas" : route.title }
    : { context: null, title: route.title };
  const libraryContent = (
    <>
      {loadError && <p className="error-message" role="alert">{loadError}</p>}
      <TournamentLibrary
        planningNavigationRequest={closurePlanningRequest}
        onPlanningNavigationHandled={() => setClosurePlanningRequest(undefined)}
        key={universeLibrary.activeUniverseId ?? "unassigned"}
        onReviewContinental={input => reviewContinentalEdition(input,scopedRepository)}
        onConfirmContinental={review => {
          const saved=confirmContinentalEdition(review,scopedRepository,true);
          assignNewTournaments([saved.id]);
          setSavedTournaments(repository.findAll());
          return saved;
        }}
        activeTournamentId={tournament?.id ?? null}
        backupUnavailableReason={recoveryWarning || loadError}
        recoverySnapshotAvailable={recoverySnapshotAvailable}
        activityEvents={scopedActivityEvents}
        allActivityEvents={activityEvents}
        loading={libraryLoading}
        tournaments={scopedTournaments}
        allTournaments={savedTournaments}
        universeLibrary={universeLibrary}
        onSelectUniverse={handleSelectUniverse}
        onCreateUniverse={handleCreateUniverse}
        onRenameUniverse={handleRenameUniverse}
        onDeleteUniverse={handleDeleteUniverse}
        onAssignTournaments={handleAssignTournaments}
        onOpen={openTournament}
        onOpenCalendar={openTournamentCalendar}
        onConfirmCalendarProgramming={handleConfirmCalendarProgramming}
        onOpenAlerts={(selectedTournament) => {
          if (openTournament(selectedTournament, "herramientas/pendientes")) setAlertsView(true);
        }}
        onOpenActivity={(selectedTournament) => {
          activityReturnToLibrary.current = true;
          navigate(tournamentPath(selectedTournament.id, "herramientas/actividad"));
          setActivityFocus({ tournamentId: selectedTournament.id });
        }}
        onRejectedImport={(reason) => {
          recordRejectedImport(repository, reason);
          setSavedTournaments(repository.findAll());
        }}
        onCreate={() => openSetup("chile", null)}
        createButtonVariant={screen === "home" ? "secondary" : "primary"}
        showHeading={screen === "home"}
        onDuplicate={handleDuplicate}
        onCreateSeason={handleCreateSeason}
        onRegisterCupRegulation={(sourceId,input)=>{const saved=registerNationalCupRegulation(sourceId,input,scopedRepository,true);setSavedTournaments(repository.findAll());refreshSourceActivity();return saved;}}
        onReviewPlanning={input=>planSeason().reviewSeasonPlanning(input,scopedRepository)}
        onConfirmPlanning={review=>{try{const created=planSeason().confirmSeasonPlanning(review,scopedRepository,true);assignNewTournaments(created.map(({id})=>id));setSavedTournaments(repository.findAll());refreshSourceActivity();setPersistenceStatus("saved");return created;}catch(e){setPersistenceStatus("error");throw e;}}}
        onSetArchived={handleSetArchived}
        onRename={handleRename}
        onDelete={handleDelete}
        onImportTournament={handleImportTournament}
        onRestoreBackup={handleRestoreBackup}
        onRestoreRecoverySnapshot={handleRestoreRecoverySnapshot}
        onExportRecoveryData={readRawTournamentDataForRecovery}
      />
    </>
  );

  return (
    <ClubAssociationsNavigation.Provider value={{universeId:universeLibrary.activeUniverseId,open:(target,teamId)=>{openDraws(target);setAffiliationRequest({teamId,request:++affiliationRequestSerial.current});}}}><SportsDecisionsNavigation.Provider value={openDecisions}><DrawCenterNavigation.Provider value={openDraws}><HistoricalArchiveNavigation.Provider value={openArchive}><SeasonClosureNavigation.Provider value={openClosure}><LibraryWriteContext.Provider value={runWrite}><SaveRecoveryNavigation.Provider value={{service: checkpointService, open: openSaveRecovery, request: saveRecoveryRequest,
      acknowledge: () => setSaveRecoveryRequest(null), returnToOrigin: saveOrigin ? returnFromSaveRecovery : undefined}}>
    <SeasonSimulationNavigation.Provider value={target => {setSimulationTargetId(target?.id);setSimulationCenterOpen(true);}}><main className="page-shell" aria-busy={libraryLoading}>
      {feedback && screen !== "tournament" && <p role="status">{feedback}</p>}
      {externalChange && <aside role="alert" aria-label="Cambios externos en la biblioteca" className="preview-panel"><p>La biblioteca cambió en {repository.origin === "server" ? "otra pestaña o dispositivo" : "otra pestaña"}. Tus borradores se conservan; las confirmaciones antiguas no se guardarán.</p><button type="button" onClick={refreshExternalLibrary}>Actualizar biblioteca conservando borradores</button><button type="button" onClick={reopenExternalLibrary}>Abrir biblioteca actual y cerrar formularios</button></aside>}
      <header className="topbar">
        <a className="brand" href="/" aria-label="Cancha, inicio">
          <span className="brand-mark" aria-hidden="true" />
          <span>cancha<span className="brand-period">.</span></span>
        </a>
        <div className="topbar-actions">
          <button className="topbar-nav" disabled={libraryLoading} onClick={openLibrary} type="button">
            Mis torneos
          </button>
          <button className="topbar-nav" disabled={libraryLoading} onClick={() => openSetup("chile", null)} type="button">
            Crear torneo
          </button>
          <ThemeSelect />
          <AccountAccess />
        </div>
      </header>

      {/* Fuera del torneo (inicio y asistente de creación) la barra no aplica; en «Mis torneos» queda
          como acceso rápido al torneo activo, sin pestaña actual. */}
      {tournament && activeCompetition && screen !== "home" && screen !== "setup" && (
        <section className="active-tournament-bar" aria-label="Torneo activo">
          <label className="active-tournament-selector">Torneo activo
            <select aria-label="Cambiar torneo activo" value={tournament.id} onChange={event => {
              const selected = scopedTournaments.find(item => item.id === event.currentTarget.value);
              if (selected) openTournament(selected);
            }}>
              {scopedTournaments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <nav className="tournament-route-nav" aria-label="Secciones del torneo">
            {([ ["Resumen", "resumen"], ["Partidos", "partidos"], ["Tabla", "tabla"], ["Estadísticas", "estadisticas"], ["Plantel", "plantel"], ["Herramientas", "herramientas"] ] as const).map(([label, section]) => (
              <button key={section} className="topbar-nav" type="button" aria-current={screen === "tournament" && (routeSection === section || (!routeSection && section === "resumen")) ? "page" : undefined}
                onClick={() => navigate(tournamentPath(tournament.id, section))}>{label}</button>
            ))}
          </nav>
          {routeSection === "herramientas" && routeTool && (
            <button className="small-action tournament-tools-back" type="button" onClick={returnToTools}>
              Volver a herramientas
            </button>
          )}
        </section>
      )}

      {showPageTitle && (
        <header className="page-title">
          <h1 id="page-title" tabIndex={-1}>
            {pageTitle.context && <span className="page-title-context">{pageTitle.context}<span className="sr-only"> · </span></span>}
            {pageTitle.title}
          </h1>
        </header>
      )}

      <section key={libraryRevision} className={`workspace${decisionsOpen || drawOpen || archiveOpen || closureOpen || screen !== "tournament" ? " workspace-setup" : ""}`}>
        {h2hFocus && <div id="head-to-head-calendar" tabIndex={-1}>
          <button type="button" className="small-action" onClick={()=>setH2HFocus(null)}>Cerrar comparación del calendario</button>
          <HeadToHeadAccess tournaments={scopedTournaments} activity={scopedActivityEvents} onOpen={t=>{openTournament(t);setH2HFocus(null);}} contextKey={`h2h:calendar:${h2hFocus.a}:${h2hFocus.b}`} label="Calendario" initialA={h2hFocus.a} initialB={h2hFocus.b} initiallyOpen/>
        </div>}
        {/* La confirmación es del torneo abierto: fuera de él (asistente, biblioteca) la dan los avisos breves.
            El error, en cambio, se muestra siempre. */}
        {persistenceStatus === "saved" && screen === "tournament" && !compact && (
          <p className="persistence-status persistence-status-saved" aria-live="polite">
            {feedbackCopy.savedOnDevice}
          </p>
        )}
        {persistenceStatus === "error" && (
          <p className="persistence-status persistence-status-error" aria-live="assertive">
            No se confirmó el último cambio; se conservó el estado anterior cuando fue posible.
          </p>
        )}
        {recoveryWarning && <p className="error-message" role="alert">{recoveryWarning}</p>}
        {simulationCenterOpen && <div hidden={!!saveOrigin} className="simulation-center-host"><SeasonSimulationCenter key={`${universeLibrary.activeUniverseId}:${simulationTargetId}`} initialTournamentId={simulationTargetId}
          tournaments={scopedTournaments} repository={scopedRepository} universeId={universeLibrary.activeUniverseId}
          getUniverseId={() => repository.getSportsUniverseLibrary().activeUniverseId}
          onChanged={updated => { if (tournament?.id === updated.id) setTournament(updated); setSavedTournaments(repository.findAll()); refreshSourceActivity(); setPersistenceStatus("saved"); }}
          onCalendar={selected => {setSimulationCenterOpen(false);openTournamentCalendar(selected);}}
          onReview={selected => {setSimulationCenterOpen(false);if (openTournament(selected)) setAlertsView(true);}}
          onClose={() => {setSimulationCenterOpen(false);returnToTools();}} /></div>}
        {decisionsOpen ? <DeferredPanel fallback={<LoadingSkeleton label="Cargando decisiones deportivas..." variant="list" />}><SportsDecisionsCenter
          key={`${universeLibrary.activeUniverseId}:${decisionsTargetId}`} repository={scopedRepository} universeId={universeLibrary.activeUniverseId}
          universeName={universeLibrary.universes.find(u=>u.id===universeLibrary.activeUniverseId)?.name ?? "Biblioteca anterior"}
          initialTournamentId={decisionsTargetId} getUniverseId={()=>repository.getSportsUniverseLibrary().activeUniverseId}
          onChanged={updated=>{if(tournament?.id===updated.id)setTournament(updated);setSavedTournaments(repository.findAll());refreshSourceActivity();setPersistenceStatus("saved");}}
          onClose={()=>{setDecisionsOpen(false);returnToTools();}}
          onCalendar={(selected,fixtureId)=>{setDecisionsOpen(false);openTournamentCalendar(selected);if(fixtureId){const day=selected.matchdays.find(d=>d.fixtures.some(f=>f.id===fixtureId));if(day)setSelectedLeg(day.leg);setPendingScrollFixtureId(fixtureId);}}}
          onRules={selected=>{setDecisionsOpen(false);if(openTournament(selected)){setAlertsView(true);setProgrammingView(false);}}}
          onDraw={openDraws} onSimulation={selected=>{setDecisionsOpen(false);setSimulationTargetId(selected.id);setSimulationCenterOpen(true);}}
          onClosure={openClosure} onPlanning={selected=>archiveFlow("planning",selected)} onQualification={selected=>archiveFlow("qualification",selected)}
        /></DeferredPanel> : drawOpen ? <DeferredPanel fallback={<LoadingSkeleton label="Cargando sorteos y cruces..." variant="list" />}><DrawAndBracketCenter
          key={`${universeLibrary.activeUniverseId}:${drawTargetId}:${affiliationRequest?.request ?? 0}`} affiliationRequest={affiliationRequest} repository={scopedRepository} universeId={universeLibrary.activeUniverseId}
          universeName={universeLibrary.universes.find(u=>u.id===universeLibrary.activeUniverseId)?.name ?? "Biblioteca anterior"}
          initialTournamentId={drawTargetId} getUniverseId={()=>repository.getSportsUniverseLibrary().activeUniverseId}
          onChanged={updated=>{if(tournament?.id===updated.id)setTournament(updated);setSavedTournaments(repository.findAll());refreshSourceActivity();setPersistenceStatus("saved");}}
          onClose={()=>{setDecisionsOpen(false);setDrawOpen(false);returnToTools();}}
          onCalendar={selected=>{setDecisionsOpen(false);setDrawOpen(false);openTournamentCalendar(selected);}}
          onProgram={selected=>{setDecisionsOpen(false);setDrawOpen(false);if(openTournament(selected))setProgrammingView(true);}}
          onSimulation={selected=>{setDecisionsOpen(false);setDrawOpen(false);setSimulationTargetId(selected.id);setSimulationCenterOpen(true);}}
          onAlerts={selected=>{setDecisionsOpen(false);setDrawOpen(false);if(openTournament(selected)){setAlertsView(true);setProgrammingView(false);}}}
          onClosure={openClosure}
        /></DeferredPanel> : archiveOpen ? <DeferredPanel fallback={<LoadingSkeleton label="Cargando archivo histórico…" variant="list" />}><HistoricalArchive
          key={universeLibrary.activeUniverseId ?? "unassigned"}
          read={() => ({tournaments:repository.findAll(),activity:repository.findActivity(),library:repository.getSportsUniverseLibrary()})}
          onClose={() => {setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);returnFromOverlay();}}
          onOpen={selected => {setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);if(openTournament(selected))setProgrammingView(false);}}
          onCalendar={selected => {setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);openTournamentCalendar(selected);}}
          onClosure={openClosure} onPlanning={selected=>archiveFlow("planning",selected)}
          onQualification={selected=>archiveFlow("qualification",selected)} onCompetitions={()=>archiveFlow("competitions")}
        /></DeferredPanel> : closureOpen ? <DeferredPanel fallback={<LoadingSkeleton label="Cargando revisión de cierre…" variant="list" />}><SeasonClosureCenter
          key={`${universeLibrary.activeUniverseId}:${closureTargetId}`} tournaments={scopedTournaments} repository={scopedRepository}
          universeId={universeLibrary.activeUniverseId} universeName={universeLibrary.universes.find(u => u.id === universeLibrary.activeUniverseId)?.name ?? "Biblioteca anterior · sin asignar"}
          initialTournamentId={closureTargetId} getUniverseId={() => repository.getSportsUniverseLibrary().activeUniverseId}
          onChanged={() => {refreshSourceActivity();setPersistenceStatus("saved");}} onClose={closeClosure}
          onCalendar={selected => {setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);openTournamentCalendar(selected);}}
          onAlerts={selected => {setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);if(openTournament(selected))setAlertsView(true);}}
          onEdit={selected => {setDecisionsOpen(false);setDrawOpen(false);setArchiveOpen(false);setClosureOpen(false);openTournament(selected);}} onPlanning={closurePlanning}
        /></DeferredPanel> : screen === "home" && !libraryLoading ? (
          showWelcome || homeTournament ? <HomeScreen
            lastTournament={showWelcome ? undefined : homeTournament}
            library={libraryContent}
            sampleBusy={sampleState.busy}
            sampleError={sampleState.error}
            onImport={country => openSetup(country, "import")}
            onCreate={() => openSetup("chile", "custom")}
            onSample={() => void createSample()}
            onContinue={selected => openTournament(selected)}
            onOpenLibrary={openLibrary}
          /> : libraryContent
        ) : screen === "library" || screen === "home" ? (
          libraryContent
        ) : isCreatingTournament ? (
          <>
            <CreateTournamentWizard
              repository={repository}
              onCreated={createTournament}
              draftScope={`setup:${universeLibrary.activeUniverseId ?? "unassigned"}`}
              entry={setupEntry}
              renderImporter={country => (
                <DeferredPanel fallback={<LoadingSkeleton label="Cargando competiciones…" variant="list" />}><ImportOfficialTournament
                  key={`import:${country}`}
                  country={country}
                  repository={scopedRepository}
                  onImported={createTournament}
                  onActivityChanged={refreshSourceActivity}
                /></DeferredPanel>
              )}
            />
            {loadError && <p className="error-message" role="alert">{loadError}</p>}
          </>
        ) : tournament ? (
          <>
          {routeSection === "herramientas" && !routeTool && <section className="tournament-tools-home" aria-label="Herramientas del torneo">
            <div className="tournament-tools-groups">
              {tournamentToolGroups.map((group, groupIndex) => (
                <section key={group.name} className="tournament-tools-group" aria-labelledby={`tournament-tools-group-${groupIndex}`}>
                  <h2 id={`tournament-tools-group-${groupIndex}`}>{group.name}</h2>
                  <div className="tournament-tools-grid">
                    {group.tools.filter(tool => !("officialOnly" in tool) || officialRefreshTarget(tournament)).map((tool) => (
                      <article key={tool.route} className="tournament-tool-card" aria-label={tool.name}>
                        <h3>{tool.name}</h3>
                        <p>{tool.description}</p>
                        <button
                          id={tool.route === "decisiones" ? "open-sports-decisions"
                            : tool.route === "asociaciones" ? "open-club-associations"
                              : tool.route === "sorteos" ? "open-draw-center"
                                : tool.route === "archivo" ? "open-historical-archive"
                                                  : tool.route === "cierre" ? "open-season-closure"
                                    : undefined}
                          className="small-action"
                          type="button"
                          onClick={() => navigate(tournamentPath(tournament.id, `herramientas/${tool.route}`))}
                        >
                          Abrir
                        </button>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </section>}
          {routeTool === "diagnostico" ? (
            <TournamentDataDiagnostics tournament={tournament} repository={scopedRepository} onActivityChanged={refreshSourceActivity} />
          ) : routeTool === "resultados-oficiales" ? (
            <DeferredPanel fallback={<LoadingSkeleton label={officialRefreshCopy.loading} variant="list" />}>
              <OfficialRefreshPanel key={tournament.id} tournament={tournament} repository={scopedRepository} onApplied={handleOfficialRefreshApplied} />
            </DeferredPanel>
          ) : (
          <aside className="preview-panel">
              <div className="preview-topline">
                <div className="preview-topline-actions">
                  <span className="live-dot" />
                  {compact && <button
                    aria-controls="view-tools-menu"
                    aria-expanded={viewToolsOpen}
                    aria-label={compactViewCopy.toolsMenuLabel}
                    className="small-action view-tools-toggle"
                    onClick={() => setViewToolsOpen(open => !open)}
                    onKeyDown={event => { if (event.key === "Escape") setViewToolsOpen(false); }}
                    type="button"
                  >
                    {compactViewCopy.toolsMenu}
                  </button>}
                  {canGenerateSeasonCalendar(tournament) && <button className="small-action primary-library-action" type="button"
                    onClick={() => { void runWrite(handleGenerateSeasonCalendar).catch(() => {}); }}>
                    Generar calendario
                  </button>}
                  {/* En móvil, las herramientas van en un desplegable compacto; al elegir una se cierra. */}
                  <div
                    className={compact ? "view-tools-menu" : "view-tools-inline"}
                    hidden={compact && !viewToolsOpen}
                    id={compact ? "view-tools-menu" : undefined}
                    onClick={event => { if (compact && (event.target as HTMLElement).closest("button")) setViewToolsOpen(false); }}
                    onKeyDown={event => { if (compact && event.key === "Escape") { setViewToolsOpen(false); document.querySelector<HTMLElement>(".view-tools-toggle")?.focus(); } }}
                  >
                    {!alertsView && <button
                      aria-pressed={calendarView}
                      className="small-action"
                      onClick={toggleCalendarView}
                      type="button"
                    >
                      {calendarView ? "Volver al resumen" : toolNames.calendar}
                    </button>}
                    {!alertsView && <button className="small-action" type="button"
                      aria-pressed={programmingView}
                      onClick={() => {
                        navigate(tournamentPath(tournament.id, programmingView ? "resumen" : "herramientas/programacion"));
                        setProgrammingReturnToCalendar(false);
                        setProgrammingView((current) => !current);
                        setCalendarView(false);
                        setAlertsView(false);
                      }}>
                      {programmingView ? "Cerrar programación" : toolNames.programCalendar}
                    </button>}
                    <button
                      aria-pressed={alertsView}
                      className="small-action"
                      onClick={() => {
                        navigate(tournamentPath(tournament.id, alertsView ? "resumen" : "herramientas/pendientes"));
                        setAlertsView((current) => !current);
                        setCalendarView(false);
                      }}
                      type="button"
                    >
                      {alertsView ? "Volver al torneo" : toolNames.pending}
                    </button>
                    <button
                      className="small-action"
                      type="button"
                      onClick={() => { navigate(tournamentPath(tournament.id, "herramientas/actividad")); setActivityFocus({ tournamentId: tournament.id }); }}
                    >
                      {toolNames.activity}
                    </button>
                  </div>
                </div>
              </div>
              {alertsView ? (
                <CompetitionAlertCenter
                  tournament={tournament}
                  onBack={() => { navigate(tournamentPath(tournament.id, "herramientas")); setAlertsView(false); }}
                  onOpenFixture={(fixtureId) => {
                    navigate(tournamentPath(tournament.id, "herramientas/calendario"));
                    const matchday = tournament.matchdays.find(({ fixtures }) =>
                      fixtures.some(({ id }) => id === fixtureId));
                    if (matchday) setSelectedLeg(matchday.leg);
                    setPendingScrollFixtureId(fixtureId);
                    setCalendarInitialized(true);
                    setCalendarView(true);
                    setAlertsView(false);
                  }}
                  onOpenCalendar={() => {
                    navigate(tournamentPath(tournament.id, "herramientas/calendario"));
                    setCalendarInitialized(true);
                    setCalendarView(true);
                    setAlertsView(false);
                  }}
                  onOpenStatistics={() => {
                    navigate(tournamentPath(tournament.id, "estadisticas"));
                    setCalendarView(false);
                    setAlertsView(false);
                  }}
                  onOpenRegulations={() => {
                    navigate(tournamentPath(tournament.id, "herramientas/reglamentos"));
                    setCalendarView(false);
                    setAlertsView(false);
                    setPendingFocusTargetId("match-regulations-editor");
                  }}
                />
              ) : programmingView ? (
                <DeferredPanel fallback={<LoadingSkeleton label="Cargando programación…" variant="list" />}>
                  <CalendarProgrammingCenter
                    tournaments={scopedTournaments}
                    universeId={universeLibrary.activeUniverseId}
                    initialTournamentId={tournament.id}
                    onConfirm={handleConfirmCalendarProgramming}
                    onOpenCalendar={openTournamentCalendar}
                    onBack={() => {
                      navigate(tournamentPath(tournament.id, "herramientas"));
                      setProgrammingView(false);
                      setCalendarView(programmingReturnToCalendar);
                      setProgrammingReturnToCalendar(false);
                    }}
                  />
                </DeferredPanel>
              ) : (
              <div className="tournament-board-content">
              {isTournamentSummary && <TournamentSummary
                tournament={tournament}
                standings={summaryStandings ?? standings}
                standingsPhase={summaryStandings ? terms.regularPhase : undefined}
                showStandings={summaryStandings !== undefined || (!isCupKnockoutPhase && !isContinentalGroupPhase && !isChileanAscensoPlayoffPhase && !isSecondDivisionPlayoffPhase && secondKind !== "argentina")}
                nextMatchday={nextPendingMatchday}
                nextFixture={nextPendingFixture ?? undefined}
                onOpenNextFixture={(matchday, fixture) => {
                  navigate(tournamentPath(tournament.id, "partidos"));
                  setCalendarView(false);
                  setSelectedLeg(matchday.leg);
                  setPendingScrollFixtureId(fixture.id);
                }}
                onOpenMatches={() => {
                  navigate(tournamentPath(tournament.id, "partidos"));
                  setCalendarView(false);
                }}
                onOpenStandings={() => navigate(tournamentPath(tournament.id, "tabla"))}
              />}
              {!isTournamentSummary && <div className="tournament-board" hidden={calendarView}>
              <div className="board-controls" hidden={routeSection !== "partidos"}>
              <p className="preview-summary">
                {tournament.teams.length} equipos <span>·</span>{" "}
                {tournament.competitionType === "cup"
                  ? `${phases.length} etapas`
                  : tournament.format === "staged"
                    ? `${phases.length} ${phases.length === 1 ? "etapa" : "etapas"}`
                    : `${tournament.legs} ${tournament.legs === 1 ? "rueda" : "ruedas"}`} <span>·</span>{" "}
                {tournament.competitionType === "cup"
                  ? `${tournament.matchdays.reduce((total, matchday) => total + matchday.fixtures.length, 0)} partidos`
                  : `${tournament.matchdays.length} fechas`}
              </p>
              <div className="next-match-navigation">
                <div>
                  <span className="eyebrow">ACCESO RÁPIDO</span>
                  <p>
                    {nextPendingMatchday
                      ? tournament.competitionType === "cup"
                        ? `Siguiente sin resolver · ${nextPendingMatchday.phaseName ?? "Etapa eliminatoria"}`
                        : `Siguiente sin resolver · Fecha ${nextPendingMatchday.number}`
                        : "No quedan partidos por resolver"}
                  </p>
                </div>
                <button
                  className="next-match-button"
                  disabled={!nextPendingFixture || !nextPendingMatchday}
                  onClick={() => {
                    if (nextPendingFixture && nextPendingMatchday) {
                      setSelectedLeg(nextPendingMatchday.leg);
                      setPendingScrollFixtureId(nextPendingFixture.id);
                    }
                  }}
                  type="button"
                >
                  {/* El nombre accesible empieza con el texto visible (WCAG 2.5.3). */}
                  <span>{nextPendingFixture ? <>Ir al partido<span className="sr-only"> pendiente siguiente</span></> : "Campeonato completo"}</span>
                  <span aria-hidden="true">↓</span>
                </button>
              </div>
              {tournament.format === "staged" && (() => {
                const note = tournament.rulesNote ?? (isArgentinaTournament
                  ? "Los partidos de playoffs no se suman a las tablas de fase regular."
                  : "Se muestra únicamente la etapa seleccionada; sus resultados y clasificación se mantienen separados de las demás etapas.");
                // En móvil la descripción del formato se pliega para que los partidos queden a la vista.
                return compact
                  ? <details className="staged-format-note staged-format-details"><summary>{compactViewCopy.moreInformation}</summary><p>{note}</p></details>
                  : <p className="staged-format-note">{note}</p>;
              })()}
              {tournament.sourceUrl && (
                <p className="official-source-link">
                  Resultados importados desde {tournament.sourceName ?? "fuente externa"} ·{" "}
                  <a href={tournament.sourceUrl} target="_blank" rel="noreferrer">
                    Ver fuente ↗
                  </a>
                </p>
              )}
              <section className="simulation-controls" aria-label="Controles de simulación">
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => {
                    setSimulationScope("nextMatchday");
                    setSimulationDialogOpen(true);
                  }}
                >
                  Simular
                </button>
              </section>
              </div>
              <div className="board-extra" hidden={routeSection !== "estadisticas" && routeSection !== "plantel" && routeTool !== "reglamentos"}>
              <DeferredPanel fallback={<LoadingSkeleton label="Cargando estadísticas…" variant="table" />}><TournamentStatisticsPanel
                activity={scopedActivityEvents}
                tournament={tournament}
                tournaments={scopedTournaments}
                view={routeSection === "plantel" ? "roster" : routeSection === "estadisticas" ? "statistics" : "all"}
                onSaveTournament={handleSaveRoster}
                onSaveRegulations={handleSaveRegulations}
                onOpenMatches={() => { navigate(tournamentPath(tournament.id, "partidos")); setCalendarView(false); }}
                onSelectTournament={(tournamentId) => {
                  const selectedTournament = scopedTournaments.find(({ id }) => id === tournamentId);
                  if (selectedTournament) openTournament(selectedTournament);
                }}
              /></DeferredPanel>
              {(tournament.season ?? 0) > 2026 &&               <DeferredPanel fallback={<LoadingSkeleton label="Cargando preparación de temporada…" variant="list" />}><SeasonPreparationPanel onActivityChanged={refreshSourceActivity} source={publishedSeasonSource} key={`preparation-${tournament.id}`} tournament={tournament} repository={scopedRepository}
                onChange={(updated) => { setTournament(updated); setSavedTournaments(repository.findAll()); setPersistenceStatus("saved"); }} /></DeferredPanel>}
              {secondKind && <DeferredPanel fallback={<LoadingSkeleton label="Cargando ascensos y desempates…" variant="list" />}><SecondDivisionPanel key={tournament.id} tournament={tournament}
                tournaments={scopedTournaments} repository={scopedRepository}
                onChange={(updated) => { setTournament(updated); setSavedTournaments(repository.findAll()); setPersistenceStatus("saved"); }}
                onCreated={(created) => { assignNewTournaments(created.map(({id})=>id)); setSavedTournaments(repository.findAll()); notify(created.some(({matchdays})=>matchdays.length>0) ? "Se crearon ambas temporadas con participantes actualizados. La Primera trae un calendario local; los reglamentos quedan provisionales o pendientes." : "Se crearon ambas temporadas con participantes actualizados. Calendarios y reglamentos pendientes."); setPersistenceStatus("saved"); }} /></DeferredPanel>}
              </div>
              <div className="board-standings" hidden={routeSection !== "tabla"}>
              <DeferredPanel fallback={null}><ChampionCards tournament={tournament} activity={scopedActivityEvents} /></DeferredPanel>
              {unofficialLeague && (
                <p className="playoff-format-note unofficial-data-note">
                  <strong>{unofficialDataCopy.label}.</strong> {unofficialDataCopy.provisionalLeague(tournament.season)}
                </p>
              )}
              {isArgentinaTournament && (
                <label className="table-view-select">
                  <span>Tabla que quieres consultar</span>
                  <select
                    aria-label="Tabla que quieres consultar"
                    value={argentinaTableView}
                    onChange={(event) => setArgentinaTableView(event.target.value)}
                  >
                    {argentinaZones ? <>
                      <option value="zona-a">Apertura/Clausura · Zona A</option>
                      <option value="zona-b">Apertura/Clausura · Zona B</option>
                    </> : <option value="zona-a">Apertura/Clausura · Tabla del torneo</option>}
                    <option value="annual">Tabla anual acumulada</option>
                  </select>
                </label>
              )}
              {!isCupKnockoutPhase && !isContinentalGroupPhase && !isChileanAscensoPlayoffPhase && !isSecondDivisionPlayoffPhase && secondKind !== "argentina" && <StandingsTable
                standings={standings}
                imageTitle={tournament.name}
                unresolvedTies={unresolvedStandingTies}
                tieBreakers={tournament.competitionRules?.tieBreakers ?? tournament.tieBreakers}
                competitionRules={isArgentinaTournament && argentinaTableView !== "annual"
                  && tournament.competitionRules
                  ? {
                    ...tournament.competitionRules,
                    placementsNote: undefined,
                    conditionalPlacements: [],
                  }
                  : tournament.competitionRules}
                pointsSystem={tournament.pointsSystem}
                placementFixtures={standingsTournament?.matchdays.flatMap(({ fixtures }) => fixtures)}
                placementTournament={standingsTournament ?? undefined}
                placementRules={isArgentinaTournament
                  ? argentinaTableView === "annual"
                    ? tournament.placementRules
                    : { playoffPlaces: { from: 1, to: argentinaZones ? 8 : 16 } }
                  : tournament.placementRules}
                heading={isArgentinaTournament
                  ? argentinaTableView === "annual"
                    ? "Tabla anual acumulada"
                    : argentinaZones ? `${selectedArgentinaGroup} · ${selectedTournamentHalf}` : `Torneo ${selectedTournamentHalf}`
                  : undefined}
                placementNote={isArgentinaTournament && argentinaTableView !== "annual"
                  ? argentinaZones
                    ? "Avanzan a playoffs los ocho primeros de cada zona. La tabla incluye los partidos interzonales del Apertura o Clausura seleccionado."
                    : "Avanzan a playoffs los 16 primeros del Apertura o Clausura seleccionado: 1.º–16.º, 2.º–15.º y así sucesivamente."
                  : undefined}
                internationalQualifications={internationalQualifications}
                relegationAverages={relegationAverages}
              />}
              {continentalGroupStandings.map(({ groupName, standings, standingsTournament: groupTournament }) => (
                <StandingsTable
                  key={groupName}
                  imageTitle={tournament.name}
                  standings={standings}
                  unresolvedTies={getUnresolvedStandingsTieDetails(groupTournament, standings)}
                  tieBreakers={tournament.competitionRules?.tieBreakers ?? tournament.tieBreakers}
                  competitionRules={tournament.competitionRules}
                  pointsSystem={tournament.pointsSystem}
                  heading={`${groupName} · Fase de grupos`}
                />
              ))}
              {isCupKnockoutPhase && (
                <p className="playoff-format-note">
                  {activeCupStage?.legs === 2
                    ? "Eliminatoria a ida y vuelta. Si el marcador global queda igualado tras la vuelta, se define por penales."
                    : "Eliminatoria a partido único. Si hay empate, se define por penales."}
                </p>
              )}
              {isChileanAscensoPlayoffPhase && (
                <p className="playoff-format-note">
                  Liguilla basada en la estructura ANFP documentada para 2025, provisional para 2026.
                  Las llaves son a ida y vuelta y el empate global se define por penales.
                </p>
              )}
              {isArgentinaTournament && activePhase
                && !activePhase.name.includes("Fase regular")
                && !activePhase.name.includes("Fase de grupos") && (
                  <p className="playoff-format-note">
                    {unofficialLeague && <><strong>{unofficialDataCopy.label}.</strong>{" "}</>}
                    {activePhase.name.includes("Octavos")
                      ? argentinaZones
                        ? "Cruces entre zonas: 1.º A–8.º B, 2.º A–7.º B y así sucesivamente hasta 8.º A–1.º B."
                        : "Cruces de la tabla del torneo: 1.º–16.º, 2.º–15.º y así sucesivamente; desde cuartos, cuadro fijo (el ganador de 1.º–16.º con el de 8.º–9.º)."
                      : "Eliminación directa."}
                    {" "}Partido único en la cancha del mejor ubicado; si persiste el empate, se juega prórroga y luego penales.
                    {unofficialLeague && <>{" "}{unofficialDataCopy.provisionalLeague(tournament.season)}</>}
                  </p>
                )}
              </div>
              <div className="board-fixtures" hidden={routeSection !== "partidos"}>
              {feedback && <p className="simulation-feedback" role="status">{feedback}</p>}
              <DeferredPanel fallback={<LoadingSkeleton label="Cargando partidos…" variant="list" />}><FixtureList
                focusFixtureId={pendingScrollFixtureId}
                matchdays={tournament.matchdays}
                teams={tournament.teams}
                allMatchdays={tournament.matchdays}
                competitionType={tournament.competitionType}
                onSimulateMatchday={(matchday) =>
                  handleSimulate(matchday.fixtures.map((fixture) => fixture.id))
                }
                onSimulateFixture={simulateSingleFixture}
                onSaveResult={handleSaveResult}
                onSaveGoalScorers={handleSaveGoalScorers}
                tournament={tournament}
                onSaveDetails={handleSaveFixtureDetails}
                onSaveSchedule={handleSaveFixtureSchedule}
                onUpdateOperationalStatus={handleUpdateOperationalStatus}
                onCompareClubs={(a,b)=>{setH2HFocus({a:clubOccurrenceKey(tournament.id,a),b:clubOccurrenceKey(tournament.id,b)});setPendingFocusTargetId("head-to-head-calendar");}}
                onOpenActivity={(fixtureId) => setActivityFocus({
                  tournamentId: tournament.id,
                  fixtureId,
                })}
                players={tournament.players ?? []}
                playerRegistrations={tournament.playerRegistrations ?? []}
                otherTournaments={scopedTournaments.filter(({ id }) => id !== tournament.id)}
              /></DeferredPanel>
              </div>
              </div>}
              {calendarInitialized && (
                <div hidden={!calendarView}>
                  <DeferredPanel fallback={<LoadingSkeleton label="Cargando calendario…" variant="list" />}><MatchCalendar
                    matchdays={tournament.matchdays}
                    teams={tournament.teams}
                    allMatchdays={tournament.matchdays}
                    competitionType={tournament.competitionType}
                    onSimulateMatchday={(matchday) =>
                      handleSimulate(matchday.fixtures.map((fixture) => fixture.id))
                    }
                    onSimulateFixture={simulateSingleFixture}
                    onSaveResult={handleSaveResult}
                    onSaveGoalScorers={handleSaveGoalScorers}
                    tournament={tournament}
                    onSaveDetails={handleSaveFixtureDetails}
                    onSaveSchedule={handleSaveFixtureSchedule}
                    onUpdateOperationalStatus={handleUpdateOperationalStatus}
                    onCompareClubs={(a,b)=>{setH2HFocus({a:clubOccurrenceKey(tournament.id,a),b:clubOccurrenceKey(tournament.id,b)});setPendingFocusTargetId("head-to-head-calendar");}}
                onOpenActivity={(fixtureId) => setActivityFocus({
                      tournamentId: tournament.id,
                      fixtureId,
                    })}
                    players={tournament.players ?? []}
                    playerRegistrations={tournament.playerRegistrations ?? []}
                    otherTournaments={scopedTournaments.filter(({ id }) => id !== tournament.id)}
                    onBack={() => { navigate(tournamentPath(tournament.id, "resumen")); setCalendarView(false); }}
                    onOpenProgramming={() => {
                      setCalendarView(false);
                      setProgrammingReturnToCalendar(true);
                      setProgrammingView(true);
                    }}
                  /></DeferredPanel>
                </div>
              )}
              </div>
              )}
          </aside>
          )}
          </>
        ) : (
          <p className="error-message" role="alert">
            No hay un campeonato cargado. Crea o importa uno para continuar.
          </p>
        )}
      </section>

      {activityFocus !== null && (
        <ActivityHistory
          events={scopedActivityEvents}
          tournaments={scopedTournaments}
          focusTournamentId={activityFocus.tournamentId}
          focusFixtureId={activityFocus.fixtureId}
          onClose={() => {
            setActivityFocus(null);
            if (activityReturnToLibrary.current) {
              activityReturnToLibrary.current = false;
              navigate("/torneos", { replace: true });
            } else if (activityFocus?.tournamentId) {
              navigate(tournamentPath(activityFocus.tournamentId, "herramientas"), { replace: true });
            }
          }}
          onOpenTournament={(selected) => {
            setActivityFocus(null);
            openTournament(selected);
          }}
          onOpenMatch={(selected, fixtureId) => {
            setActivityFocus(null);
            setPendingScrollFixtureId(fixtureId);
            openTournamentCalendar(selected);
          }}
        />
      )}

      <MatchSimulationDialog
        open={simulationDialogOpen}
        scope={simulationScope}
        mode={simulationMode}
        simulationCount={simulationCount}
        existingResultCount={existingSimulationResultCount}
        argentinaHalfLabel={isArgentinaTournament ? `Completar el Torneo ${selectedTournamentHalf} y sus playoffs` : undefined}
        simulationSummary={simulationScope === "argentinaHalf"
          ? `Se simulará el Torneo ${selectedTournamentHalf} hasta completar sus playoffs.`
          : undefined}
        onScopeChange={setSimulationScope}
        onModeChange={setSimulationMode}
        onConfirm={() => {
          setSimulationDialogOpen(false);
          const mode = simulationMode;
          const half = selectedTournamentHalf;
          const fixtureIds = simulationFixtureIds;
          const run = simulationScope === "argentinaHalf"
            ? () => { void runWrite(() => simulateArgentinaHalfWithinWrite(half, mode)).catch(() => {}); }
            : simulationScope === "championship"
              ? () => { void runWrite(() => handleSimulateChampionship(mode)).catch(() => {}); }
              : () => handleSimulate(fixtureIds, mode);
          if (mode === "overwrite" && existingSimulationResultCount > 0) {
            setOverwriteRequest({ count: existingSimulationResultCount, run });
          } else {
            run();
          }
        }}
        onCancel={() => setSimulationDialogOpen(false)}
      />

      <ConfirmationDialog
        open={overwriteRequest !== null}
        title={feedbackCopy.overwriteTitle}
        description={feedbackCopy.overwriteDescription(overwriteRequest?.count ?? 0)}
        warning={feedbackCopy.overwriteWarning}
        eyebrow={feedbackCopy.overwriteEyebrow}
        icon="!"
        confirmLabel={feedbackCopy.overwriteConfirm}
        onCancel={() => setOverwriteRequest(null)}
        onConfirm={() => {
          const request = overwriteRequest;
          setOverwriteRequest(null);
          request?.run();
        }}
      />

      <footer className="page-footer">
        <span>CANCHA © 2026</span>
        <span>HECHO PARA LOS QUE VIVEN EL FÚTBOL</span>
      </footer>
    </main></SeasonSimulationNavigation.Provider></SaveRecoveryNavigation.Provider></LibraryWriteContext.Provider></SeasonClosureNavigation.Provider></HistoricalArchiveNavigation.Provider></DrawCenterNavigation.Provider></SportsDecisionsNavigation.Provider></ClubAssociationsNavigation.Provider>
  );
}
