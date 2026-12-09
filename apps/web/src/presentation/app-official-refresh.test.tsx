// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OfficialLeagueSeason } from "@cancha/core/application/ports/official-league-source";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import { InMemoryTournamentRepository } from "@cancha/core/application/services/in-memory-library";
import { importOfficialSeason } from "@cancha/core/application/use-cases/import-official-tournament";
import { updateMatchResult } from "@cancha/core/application/use-cases/update-match-result";
import { createTournament } from "@cancha/core/application/use-cases/create-tournament";
import { EspnSouthAmericanLeagueSource } from "../infrastructure/external-services/espn-south-american-league-source";
import { LocalStorageTournamentRepository } from "../infrastructure/persistence/local-storage-tournament-repository";
import { sessionHintKey } from "../infrastructure/api/session-hint";
import { createFakeLibraryServer } from "../test-utils/fake-library-server";
import { deriveEarlierEspnReading } from "../test-utils/fixtures/live/derive-earlier-reading";
import serieBSample from "../test-utils/fixtures/live/espn-serie-b-2026.json";
import { renderApplication } from "../test-utils/render-application";
import { installTestWebLocks } from "../test-utils/web-locks";
import { officialRefreshCopy, toolNames } from "./copy";
import { App } from "./app";

// Real ESPN capture (later reading) and an earlier reading derived from it (fixtures/live/README.md).
type Sample = { events: { id: string; date: string; competitions: { leg?: unknown }[] }[] };
const later = serieBSample as unknown as Sample;
const earlier = deriveEarlierEspnReading(later, { cutoff: "2026-11-01T00:00:00Z" });
const unplayed = later.events
  .filter(event => event.competitions[0]?.leg === undefined && Date.parse(event.date) >= Date.parse("2026-11-01T00:00:00Z"))
  .map(event => `official-2026-${event.id}`);

const espnResponse = (sample: Sample) => new Response(JSON.stringify({ events: sample.events }), { status: 200 });

async function readSeason(sample: Sample): Promise<OfficialLeagueSeason> {
  vi.stubGlobal("fetch", vi.fn(async () => espnResponse(sample)));
  try { return await new EspnSouthAmericanLeagueSource().fetchSeason("brasil-serie-b"); }
  finally { vi.unstubAllGlobals(); }
}

async function seed(repository: TournamentRepository, editFirstUnplayed: boolean) {
  const imported = importOfficialSeason(await readSeason(earlier), repository, () => new Date("2026-11-01T12:00:00Z"), {}, "brasil-serie-b");
  if (editFirstUnplayed) updateMatchResult(imported, unplayed[0]!, { homeGoals: 7, awayGoals: 0 }, repository);
}

/** ESPN answers with the later reading; anything else goes to `fallback` (the account server). */
function stubFetch(fallback?: typeof fetch, reading: Sample = later) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("site.api.espn.com")) return espnResponse(reading);
    if (fallback) return fallback(input, init);
    throw new Error(`Petición inesperada: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
}

async function openRefreshTool(user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(await screen.findByRole("navigation", { name: "Secciones del torneo" })).getByRole("button", { name: "Herramientas" }));
  const card = await screen.findByRole("article", { name: toolNames.officialRefresh });
  await user.click(within(card).getByRole("button", { name: "Abrir" }));
  const panel = await screen.findByRole("region", { name: toolNames.officialRefresh });
  await user.click(within(panel).getByRole("button", { name: officialRefreshCopy.review }));
  return panel;
}

const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
beforeEach(() => {
  installTestWebLocks();
  localStorage.clear();
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute("open", ""); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute("open"); } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const [key, descriptor] of [["showModal", showModal], ["close", close]] as const) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, key, descriptor); else Reflect.deleteProperty(HTMLDialogElement.prototype, key);
  }
});

/** A Série B saved before its REC tie-breakers: the generic ones of the app. */
async function seedWithOldRules(repository: TournamentRepository) {
  await seed(repository, false);
  const saved = repository.findAll()[0]!;
  repository.save({ ...saved, tieBreakers: ["goalDifference", "goalsFor", "wins", "headToHead"] });
  return repository.findAll()[0]!;
}

async function updateOldRules(user: ReturnType<typeof userEvent.setup>) {
  const panel = await openRefreshTool(user);
  expect(await within(panel).findByRole("heading", { name: officialRefreshCopy.rules.title }, { timeout: 8000 })).toBeInTheDocument();
  expect(within(panel).getByText(/^Desempates: Diferencia de goles, Goles a favor, Partidos ganados/)).toBeInTheDocument();
  await user.click(within(panel).getByRole("button", { name: officialRefreshCopy.rules.applyRules }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.click(dialog.getByRole("button", { name: officialRefreshCopy.rules.confirm }));
  expect(await screen.findByText(officialRefreshCopy.rules.applied)).toBeInTheDocument();
}

const results = (tournament: { matchdays: readonly { fixtures: readonly { id: string; result?: unknown }[] }[] }) =>
  tournament.matchdays.flatMap(day => day.fixtures.map(f => [f.id, f.result ?? null]));

describe("App · Actualizar con resultados oficiales", () => {
  it("sin sesión: actualiza las reglas viejas a la ficha vigente sin tocar resultados", async () => {
    const before = await seedWithOldRules(new LocalStorageTournamentRepository(false));
    stubFetch(undefined, earlier);
    await renderApplication(<App />);
    await updateOldRules(userEvent.setup());
    const saved = new LocalStorageTournamentRepository(false).findAll()[0]!;
    expect(saved.tieBreakers).toEqual(["wins", "goalDifference", "goalsFor", "headToHeadGoalDifference", "redCards", "yellowCards"]);
    expect(results(saved)).toEqual(results(before));
  });

  it("con sesión: el servidor recibe las reglas actualizadas y el evento", async () => {
    const seedRepository = new InMemoryTournamentRepository();
    const before = await seedWithOldRules(seedRepository);
    const server = createFakeLibraryServer({ tournaments: seedRepository.findAll(), activity: seedRepository.findActivity(), libraryVersion: 1 });
    localStorage.setItem(sessionHintKey, "1");
    stubFetch(server.fetch, earlier);
    await renderApplication(<App />);
    await updateOldRules(userEvent.setup());
    const saved = server.state.tournaments[0]!;
    expect(saved.tieBreakers).toEqual(["wins", "goalDifference", "goalsFor", "headToHeadGoalDifference", "redCards", "yellowCards"]);
    expect(results(saved)).toEqual(results(before));
    expect(server.state.activity.at(-1)?.after).toMatchObject({ mode: "official-refresh", rulesUpdated: { kinds: ["tie-breakers"] } });
    expect(localStorage.getItem("cancha.tournaments")).toBeNull();
  });

  it("sin sesión: revisa la nueva lectura y la aplica en este navegador", async () => {
    await seed(new LocalStorageTournamentRepository(false), false);
    stubFetch();
    const user = userEvent.setup();
    await renderApplication(<App />);
    const panel = await openRefreshTool(user);

    expect(await within(panel).findByText(`${officialRefreshCopy.newResults}: ${unplayed.length}`, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(within(panel).getByText(`${officialRefreshCopy.newFixtures}: 4`)).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: officialRefreshCopy.apply }));

    expect(await screen.findByText(officialRefreshCopy.applied)).toBeInTheDocument();
    const saved = new LocalStorageTournamentRepository(false).findAll()[0]!;
    const fixtures = saved.matchdays.flatMap(day => day.fixtures);
    expect(unplayed.every(id => fixtures.find(f => f.id === id)?.result)).toBe(true);
    expect(fixtures.filter(f => f.id.startsWith("official-2026-") && !f.result)).toEqual([]);
  });

  it("con sesión: un resultado propio que contradice al oficial sólo se reemplaza al confirmarlo", async () => {
    const seedRepository = new InMemoryTournamentRepository();
    await seed(seedRepository, true);
    const server = createFakeLibraryServer({ tournaments: seedRepository.findAll(), activity: seedRepository.findActivity(), libraryVersion: 1 });
    localStorage.setItem(sessionHintKey, "1");
    stubFetch(server.fetch);
    const user = userEvent.setup();
    await renderApplication(<App />);
    const panel = await openRefreshTool(user);

    expect(await within(panel).findByText(`${officialRefreshCopy.conflicts}: 1`, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(within(panel).getByText(officialRefreshCopy.mustReplace)).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: officialRefreshCopy.apply }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(officialRefreshCopy.dialogWarning(1))).toBeInTheDocument();
    // The published playoffs only fit the official table: keeping is not offered.
    expect(dialog.queryByRole("button", { name: officialRefreshCopy.keep })).toBeNull();
    await user.click(dialog.getByRole("button", { name: officialRefreshCopy.replace }));

    expect(await screen.findByText(officialRefreshCopy.applied)).toBeInTheDocument();
    const saved = server.state.tournaments[0]!.matchdays.flatMap(day => day.fixtures).find(f => f.id === unplayed[0]);
    expect(saved?.result).not.toEqual({ homeGoals: 7, awayGoals: 0 });
    expect(server.operations).toContain("commitLibraryChanges");
    expect(server.state.activity.at(-1)?.after).toMatchObject({ mode: "official-refresh", conflictsReplaced: [unplayed[0]] });
    expect(localStorage.getItem("cancha.tournaments")).toBeNull();
  });

  it("no ofrece la herramienta para un torneo creado aquí", async () => {
    createTournament({ name: "Liga propia", teamNames: ["Norte", "Sur", "Este", "Oeste"], legs: 1, tieBreakers: ["goalDifference"] },
      new LocalStorageTournamentRepository(false));
    stubFetch();
    const user = userEvent.setup();
    await renderApplication(<App />);
    await user.click(within(await screen.findByRole("navigation", { name: "Secciones del torneo" })).getByRole("button", { name: "Herramientas" }));
    expect(await screen.findByRole("region", { name: "Herramientas del torneo" })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: toolNames.officialRefresh })).toBeNull();
  });
});
