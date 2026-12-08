// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import type { OfficialLeagueSeason, OfficialLeagueSource, OfficialMatch } from "@cancha/core/application/ports/official-league-source";
import { InMemoryTournamentRepository } from "@cancha/core/application/services/in-memory-library";
import { createTournament } from "@cancha/core/application/use-cases/create-tournament";
import { importOfficialSeason } from "@cancha/core/application/use-cases/import-official-tournament";
import { updateMatchResult } from "@cancha/core/application/use-cases/update-match-result";
import { updateMatchGoalScorers } from "@cancha/core/application/use-cases/update-match-goal-scorers";
import { officialRefreshCopy, toolNames } from "../copy";
import { OfficialRefreshPanel } from "./official-refresh-panel";

const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
beforeEach(() => {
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
const v1: OfficialLeagueSeason = {
  id: "anfp-liga-primera-2026", name: "Liga de Primera", season: 2026, sourceName: "Campeonato Chileno",
  sourceUrl: "https://www.campeonatochileno.cl/ligas/liga-de-primera-mercado-libre/",
  matchdays: [
    { number: 1, matches: [match("1", "Alfa", "Beta", { homeGoals: 1, awayGoals: 0 }), match("2", "Gama", "Delta")] },
  ],
};
const v2: OfficialLeagueSeason = {
  ...v1,
  matchdays: [
    { number: 1, matches: [match("1", "Alfa", "Beta", { homeGoals: 1, awayGoals: 0 }),
      match("2", "Gama", "Delta", { homeGoals: 0, awayGoals: 2 })] },
    { number: 2, matches: [match("3", "Alfa", "Gama"), match("4", "Beta", "Delta")] },
  ],
};

function setup(reading: OfficialLeagueSeason | Error) {
  const repository = new InMemoryTournamentRepository();
  const imported = importOfficialSeason(v1, repository, () => new Date("2026-03-01T12:00:00Z"), {}, "primera");
  const edited = updateMatchResult(imported, "official-2026-2", { homeGoals: 3, awayGoals: 1 }, repository);
  const fixture = edited.matchdays[0]!.fixtures[1]!;
  updateMatchGoalScorers(edited, fixture.id, [
    { teamId: fixture.homeTeamId, playerName: "Uno" }, { teamId: fixture.homeTeamId, playerName: "Dos" },
    { teamId: fixture.homeTeamId, playerName: "Tres" }, { teamId: fixture.awayTeamId, playerName: "Cuatro" },
  ], repository);
  const tournament = repository.findAll()[0]!;
  const source: OfficialLeagueSource = {
    fetchSeason: vi.fn(async () => { if (reading instanceof Error) throw reading; return reading; }),
  };
  const onApplied = vi.fn();
  render(<OfficialRefreshPanel tournament={tournament} repository={repository} onApplied={onApplied}
    loadSource={async () => source} />);
  return { repository, tournament, onApplied, source };
}

const stored = (repository: InMemoryTournamentRepository) =>
  repository.findAll()[0]!.matchdays.flatMap(day => day.fixtures).find(f => f.id === "official-2026-2")!;

describe("OfficialRefreshPanel", () => {
  it("shows the source error without writing anything", async () => {
    const { repository, tournament, onApplied } = setup(new Error("La fuente oficial respondió con HTTP 503."));
    const activity = repository.findActivity().length;
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.review }));

    expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 503");
    expect(screen.getByText(officialRefreshCopy.sourceFailed)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: officialRefreshCopy.apply })).toBeNull();
    expect(repository.findAll()[0]).toEqual(tournament);
    expect(repository.findActivity()).toHaveLength(activity);
    expect(onApplied).not.toHaveBeenCalled();
  });

  it("reviews the changes and keeps the local result when the user chooses so", async () => {
    const { repository, onApplied } = setup(v2);
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.review }));

    expect(await screen.findByText(`${officialRefreshCopy.newFixtures}: 2`)).toBeInTheDocument();
    expect(screen.getByText(`${officialRefreshCopy.conflicts}: 1`)).toBeInTheDocument();
    expect(screen.getByText("Fecha 1: Gama – Delta · 3–1 (editado aquí) → 0–2 (oficial)")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.apply }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(officialRefreshCopy.dialogTitle(1))).toBeInTheDocument();
    expect(dialog.getByText("Si los reemplazas, se borran los goleadores y eventos cargados aquí en 1 partido.")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: officialRefreshCopy.keep }));

    await vi.waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1));
    expect(stored(repository).result).toEqual({ homeGoals: 3, awayGoals: 1 });
    expect(stored(repository).goalScorers).toHaveLength(4);
    expect((onApplied.mock.calls[0]![0] as Tournament).matchdays).toHaveLength(2);
  });

  it("replaces the local result and its scorers only after confirming", async () => {
    const { repository } = setup(v2);
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.review }));
    await userEvent.click(await screen.findByRole("button", { name: officialRefreshCopy.apply }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: officialRefreshCopy.replace }));

    await vi.waitFor(() => expect(stored(repository).result).toEqual({ homeGoals: 0, awayGoals: 2 }));
    expect(stored(repository).goalScorers).toBeUndefined();
  });

  it("says when the source has nothing new", async () => {
    const repository = new InMemoryTournamentRepository();
    const tournament = importOfficialSeason(v1, repository, () => new Date("2026-03-01T12:00:00Z"), {}, "primera");
    render(<OfficialRefreshPanel tournament={tournament} repository={repository} onApplied={vi.fn()}
      loadSource={async () => ({ fetchSeason: async () => v1 })} />);
    await userEvent.click(screen.getByRole("button", { name: officialRefreshCopy.review }));
    expect(await screen.findByText(officialRefreshCopy.noChanges)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: officialRefreshCopy.apply })).toBeNull();
  });

  it("explains that a tournament created here cannot be refreshed", () => {
    const repository = new InMemoryTournamentRepository();
    const tournament = createTournament({ name: "Mi liga", teamNames: ["A", "B"], legs: 1, tieBreakers: ["goalDifference"] }, repository);
    render(<OfficialRefreshPanel tournament={tournament} repository={repository} onApplied={vi.fn()} />);
    expect(screen.getByRole("region", { name: toolNames.officialRefresh })).toHaveTextContent(officialRefreshCopy.notAvailable);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
