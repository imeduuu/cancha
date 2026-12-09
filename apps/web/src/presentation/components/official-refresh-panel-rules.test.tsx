// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import type { OfficialLeagueSeason, OfficialLeagueSource, OfficialMatch } from "@cancha/core/application/ports/official-league-source";
import type { RulesDependent } from "@cancha/core/application/services/official-rules-drift";
import { InMemoryTournamentRepository } from "@cancha/core/application/services/in-memory-library";
import { createTournament } from "@cancha/core/application/use-cases/create-tournament";
import { importOfficialSeason } from "@cancha/core/application/use-cases/import-official-tournament";
import { officialRefreshCopy } from "../copy";
import { OfficialRefreshPanel } from "./official-refresh-panel";

/** Pieces the preview names, added on top of the real ones (a confirmed closure needs a whole season). */
const extraDependents = vi.hoisted(() => ({ value: [] as RulesDependent[] }));
vi.mock("@cancha/core/application/use-cases/refresh-official-tournament", async importOriginal => {
  const actual = await importOriginal<typeof import("@cancha/core/application/use-cases/refresh-official-tournament")>();
  return {
    ...actual,
    previewOfficialRefresh: (...args: Parameters<typeof actual.previewOfficialRefresh>) => {
      const preview = actual.previewOfficialRefresh(...args);
      return preview.rulesUpdate && extraDependents.value.length
        ? { ...preview, rulesUpdate: { ...preview.rulesUpdate, dependents: [...extraDependents.value, ...preview.rulesUpdate.dependents] } }
        : preview;
    },
  };
});

const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
beforeEach(() => {
  extraDependents.value = [];
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute("open", ""); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute("open"); } });
});
afterEach(() => {
  cleanup();
  for (const [key, descriptor] of [["showModal", showModal], ["close", close]] as const) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, key, descriptor); else Reflect.deleteProperty(HTMLDialogElement.prototype, key);
  }
});

const match = (id: string, home: string, away: string, extra: Partial<OfficialMatch> = {}): OfficialMatch =>
  ({ id, homeTeamName: home, awayTeamName: away, ...extra });
// The current sheet publishes a relegation zone; the saved copy has none and an older verification.
const current: OfficialLeagueSeason = {
  id: "anfp-liga-primera-2026", name: "Liga de Primera", season: 2026, sourceName: "Campeonato Chileno",
  sourceUrl: "https://www.campeonatochileno.cl/ligas/liga-de-primera-mercado-libre/",
  placementRules: { championPlaces: 1, relegationPlaces: 1 },
  matchdays: [{ number: 1, matches: [match("1", "Alfa", "Beta", { homeGoals: 1, awayGoals: 0 }), match("2", "Gama", "Delta")] }],
};
const withNewMatchday: OfficialLeagueSeason = {
  ...current,
  matchdays: [...current.matchdays, { number: 2, matches: [match("3", "Alfa", "Gama"), match("4", "Beta", "Delta")] }],
};

function setup(reading: OfficialLeagueSeason) {
  const seed = new InMemoryTournamentRepository();
  const imported = importOfficialSeason(current, seed, () => new Date("2026-03-01T12:00:00Z"), {}, "primera");
  const old: Tournament = { ...imported, placementRules: { championPlaces: 1 },
    competitionRules: { ...imported.competitionRules!, verification: { standings: "pending", placements: "pending" } } };
  const next: Tournament = { ...createTournament({ name: "Liga de Primera 2027", teamNames: ["Alfa", "Beta", "Gama", "Delta"], legs: 1,
    tieBreakers: ["goalDifference"] }, new InMemoryTournamentRepository(), () => new Date("2026-12-01T12:00:00Z")), id: "primera-2027",
    season: 2027, seasonPreparation: { schemaVersion: 1, sourceTournamentIds: [old.id], plannedParticipants: ["Alfa", "Beta", "Gama", "Delta"], calendarReviews: [] } };
  const repository = new InMemoryTournamentRepository({ tournaments: [old, next], activeTournamentId: old.id, activity: [] });
  const source: OfficialLeagueSource = { fetchSeason: vi.fn(async () => reading) };
  const onApplied = vi.fn();
  render(<OfficialRefreshPanel tournament={old} repository={repository} onApplied={onApplied} loadSource={async () => source} />);
  return { repository, old, onApplied };
}
const saved = (repository: InMemoryTournamentRepository) => repository.findAll().find(t => t.id === "anfp-liga-primera-2026")!;

describe("OfficialRefreshPanel · reglas desactualizadas", () => {
  it("ofrece actualizar sólo las reglas y, al confirmar, no cambia ningún resultado", async () => {
    const { repository, old, onApplied } = setup(current);
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.review }));
    const summary = await screen.findByRole("heading", { name: officialRefreshCopy.rules.title });
    expect(summary.parentElement).toHaveTextContent("Zonas de la tabla: Campeón 1.º → Campeón 1.º, Descenso último");
    expect(summary.parentElement).toHaveTextContent(
      "Verificación del reglamento: tabla pendiente, cupos y descensos pendiente → tabla pendiente, cupos y descensos provisional");
    expect(screen.queryByText(officialRefreshCopy.noChanges)).toBeNull();
    // Only rules change: no checkbox, the primary action says so.
    expect(screen.queryByRole("checkbox", { name: officialRefreshCopy.rules.update })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.rules.applyRules }));

    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(officialRefreshCopy.rules.dialogTitle)).toBeInTheDocument();
    expect(dialog.getByText("Los participantes de Liga de Primera 2027 deberán revisarse.")).toBeInTheDocument();
    expect(saved(repository)).toEqual(old);
    await userEvent.click(dialog.getByRole("button", { name: officialRefreshCopy.rules.confirm }));

    expect(onApplied).toHaveBeenCalledWith(expect.objectContaining({ id: old.id }), officialRefreshCopy.rules.applied);
    expect(saved(repository).placementRules).toMatchObject({ championPlaces: 1, relegationPlaces: 1 });
    const results = (t: Tournament) => t.matchdays.flatMap(day => day.fixtures.map(f => [f.id, f.result ?? null]));
    expect(results(saved(repository))).toEqual(results(old));
    expect(repository.findActivity().at(-1)?.after).toMatchObject({ mode: "official-refresh", rulesUpdated: { standingsChange: true } });
  });

  it("nombra el cierre confirmado y la edición continental que quedarán por revisar", async () => {
    extraDependents.value = [
      { kind: "closure", tournamentId: "anfp-liga-primera-2026", tournamentName: "Liga de Primera 2026" },
      { kind: "continental", tournamentId: "lib-2027", tournamentName: "Copa Libertadores 2027" },
    ];
    const { repository, old } = setup(current);
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.review }));
    await userEvent.click(await screen.findByRole("button", { name: officialRefreshCopy.rules.applyRules }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("El cierre confirmado deberá revisarse de nuevo; la Copa Libertadores 2027 quedará marcada como desactualizada; "
      + "los participantes de Liga de Primera 2027 deberán revisarse.")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
    expect(saved(repository)).toEqual(old);
    expect(repository.findActivity()).toHaveLength(0);
  });

  it("con partidos nuevos, la casilla desmarcada conserva las reglas guardadas", async () => {
    const { repository, onApplied } = setup(withNewMatchday);
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.review }));
    const checkbox = await screen.findByRole("checkbox", { name: officialRefreshCopy.rules.update });
    expect(checkbox).toBeChecked();
    await userEvent.click(checkbox);
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.apply }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onApplied).toHaveBeenCalledWith(expect.objectContaining({ id: "anfp-liga-primera-2026" }), undefined);
    expect(saved(repository).placementRules).toEqual({ championPlaces: 1 });
    expect(saved(repository).matchdays).toHaveLength(2);
  });
});
