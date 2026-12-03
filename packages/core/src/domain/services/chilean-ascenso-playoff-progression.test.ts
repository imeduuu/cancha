import { describe, expect, it } from "vitest";
import type { Fixture, Matchday, Tournament } from "../entities/tournament";
import { generateRoundRobinSchedule } from "./round-robin-scheduler";
import {
  advanceChileanAscensoPlayoff,
  chileanAscensoRegularMatchdays,
  getChileanAscensoTitleWinner,
  getChileanAscensoPublishedTitleOutcome,
} from "./chilean-ascenso-playoff-progression";

function createFinishedAscenso(): Tournament {
  const teams = Array.from({ length: 16 }, (_, index) => ({
    id: `team-${String(index + 1).padStart(2, "0")}`,
    name: `Equipo ${String(index + 1).padStart(2, "0")}`,
  }));
  return {
    id: "anfp-liga-de-ascenso-2026",
    name: "Liga de Ascenso 2026",
    teams,
    legs: 2,
    tieBreakers: [],
    matchdays: generateRoundRobinSchedule(teams, 2).map((day) => ({
      ...day,
      fixtures: day.fixtures.map((fixture) => ({
        ...fixture,
        result: fixture.homeTeamId === "team-01"
          ? { homeGoals: 1, awayGoals: 0 }
          : fixture.awayTeamId === "team-01"
            ? { homeGoals: 0, awayGoals: 1 }
            : { homeGoals: 0, awayGoals: 0 },
      })),
    })),
    createdAt: "2026-01-01T00:00:00.000Z",
    format: "round-robin",
    placementRules: { championPlaces: 1, playoffPlaces: { from: 2, to: 8 } },
  };
}

function updateFixture(
  matchdays: readonly Matchday[],
  fixtureId: string,
  result: Fixture["result"],
): Matchday[] {
  return matchdays.map((day) => ({
    ...day,
    fixtures: day.fixtures.map((fixture) =>
      fixture.id === fixtureId ? { ...fixture, result } : fixture,
    ),
  }));
}

function setStageResults(matchdays: readonly Matchday[], stage: string): Matchday[] {
  const first = matchdays.find(({ phaseName }) =>
    phaseName === `Liguilla de Ascenso · ${stage} · Ida`,
  );
  const second = matchdays.find(({ phaseName }) =>
    phaseName === `Liguilla de Ascenso · ${stage} · Vuelta`,
  );
  if (!first || !second) throw new Error(`Falta la etapa ${stage}.`);

  let updated = [...matchdays];
  for (const fixture of first.fixtures) {
    updated = updateFixture(updated, fixture.id, { homeGoals: 1, awayGoals: 0 });
  }
  for (const fixture of second.fixtures) {
    updated = updateFixture(
      updated,
      fixture.id,
      stage === "Final" && fixture.id.endsWith("-vuelta")
        ? { homeGoals: 0, awayGoals: 1, extraTime: { homeGoals: 0, awayGoals: 0 }, penalties: { homeGoals: 4, awayGoals: 3 } }
        : stage === "Cuartos de final" && fixture.id.endsWith("-1-vuelta")
        ? { homeGoals: 1, awayGoals: 0, penalties: { homeGoals: 4, awayGoals: 3 } }
        : { homeGoals: 0, awayGoals: 1 },
    );
  }
  return updated;
}

/** Liguilla imported up to the semifinals: team-02 (2.º) plays them, so it lost the title decider. */
function importedWithPublishedSemifinals(): Tournament {
  const tied = createFinishedAscenso();
  const regular = tied.matchdays.map(day => ({
    ...day,
    fixtures: day.fixtures.map(fixture => ({ ...fixture, result: { homeGoals: 0, awayGoals: 0 } })),
  }));
  const quarterfinals = [["team-08", "team-03"], ["team-07", "team-04"], ["team-06", "team-05"]] as const;
  const official = (id: string, homeTeamId: string, awayTeamId: string, result?: Fixture["result"]) => ({
    id, homeTeamId, awayTeamId, calendarProvenance: "official-import" as const, ...(result ? { result } : {}),
  });
  const imported: Tournament = {
    ...tied,
    matchdays: [
      ...regular,
      { number: 1, leg: 2, phaseName: "Liguilla Ascenso · Ida", fixtures: quarterfinals.map(([home, away], index) =>
        official(`official-2026-qf-${index}-ida`, home, away, { homeGoals: 1, awayGoals: 0 })) },
      { number: 2, leg: 2, phaseName: "Liguilla Ascenso · Vuelta", fixtures: quarterfinals.map(([home, away], index) =>
        ({ ...official(`official-2026-qf-${index}-vuelta`, away, home, { homeGoals: 0, awayGoals: 1 }),
          knockoutResolution: "aggregate-then-penalties" as const })) },
      { number: 1, leg: 3, phaseName: "Liguilla Ascenso · Semifinales · Ida", fixtures: [
        official("official-2026-63282", "team-08", "team-02"),
        official("official-2026-63283", "team-07", "team-06"),
      ] },
      { number: 2, leg: 3, phaseName: "Liguilla Ascenso · Semifinales · Vuelta", fixtures: [
        official("official-2026-63284", "team-02", "team-08"),
        official("official-2026-63285", "team-06", "team-07"),
      ] },
    ],
  };
  return imported;
}

describe("advanceChileanAscensoPlayoff", () => {
  it("creates the title decider only when first place is tied and feeds its loser into the semifinals", () => {
    const tied = createFinishedAscenso();
    const level = {
      ...tied,
      matchdays: tied.matchdays.map(day => ({
        ...day,
        fixtures: day.fixtures.map(fixture => ({ ...fixture, result: { homeGoals: 0, awayGoals: 0 } })),
      })),
    };
    let advanced = advanceChileanAscensoPlayoff(level);
    const definition = advanced.matchdays.find(day => day.phaseName === "Definición del título")!;
    expect(definition.fixtures[0]).toMatchObject({ homeTeamId: "team-01", awayTeamId: "team-02", knockoutResolution: "penalties" });
    advanced = advanceChileanAscensoPlayoff({
      ...advanced,
      matchdays: updateFixture(advanced.matchdays, definition.fixtures[0].id, {
        homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 5, awayGoals: 4 },
      }),
    });
    advanced = advanceChileanAscensoPlayoff({
      ...advanced,
      matchdays: setStageResults(advanced.matchdays, "Cuartos de final"),
    });
    expect(advanced.matchdays.find(day => day.phaseName === "Definición del título")?.fixtures[0].result?.penalties)
      .toEqual({ homeGoals: 5, awayGoals: 4 });
    expect(advanced.matchdays.find(day => day.phaseName === "Liguilla de Ascenso · Semifinal · Ida")?.fixtures)
      .toContainEqual(expect.objectContaining({ awayTeamId: "team-02" }));
  });

  it("places a published decider as the first post-season matchday and accepts either home/away order", () => {
    const tied = createFinishedAscenso();
    const level: Tournament = {
      ...tied,
      matchdays: [
        ...tied.matchdays.map(day => ({
          ...day,
          fixtures: day.fixtures.map(fixture => ({ ...fixture, result: { homeGoals: 0, awayGoals: 0 } })),
        })),
        {
          number: 1,
          leg: 3,
          phaseName: "Definición del título",
          fixtures: [{
            id: "official-2026-definicion",
            homeTeamId: "team-02",
            awayTeamId: "team-01",
            knockoutResolution: "penalties",
            result: { homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 4, awayGoals: 5 } },
          }],
        },
      ],
    };
    const advanced = advanceChileanAscensoPlayoff(level);
    const definition = advanced.matchdays.find(day => day.phaseName === "Definición del título");
    expect(definition).toMatchObject({ number: 31, leg: 1 });
    expect(definition?.fixtures.map(({ id }) => id)).toEqual(["official-2026-definicion"]);
    expect(getChileanAscensoTitleWinner(advanced)).toBe("team-01");
  });

  it("keeps an officially published semifinal while the title decider is still pending", () => {
    const imported = importedWithPublishedSemifinals();
    const pending = advanceChileanAscensoPlayoff(imported);
    expect(getChileanAscensoTitleWinner(pending)).toBeUndefined();
    const semifinalIds = (tournament: Tournament) => tournament.matchdays
      .filter(({ phaseName }) => phaseName?.startsWith("Liguilla de Ascenso · Semifinal"))
      .flatMap(({ fixtures }) => fixtures.map(({ id }) => id));
    expect(semifinalIds(pending)).toEqual([
      "official-2026-63282", "official-2026-63283", "official-2026-63284", "official-2026-63285",
    ]);

    const definition = pending.matchdays.find(day => day.phaseName === "Definición del título")!.fixtures[0];
    const decided = advanceChileanAscensoPlayoff({
      ...pending,
      matchdays: updateFixture(pending.matchdays, definition.id, {
        homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 5, awayGoals: 4 },
      }),
    });
    expect(getChileanAscensoTitleWinner(decided)).toBe("team-01");
    expect(semifinalIds(decided)).toEqual(semifinalIds(pending));
  });

  it("never rewrites an imported semifinal when the recorded decider contradicts it", () => {
    const pending = advanceChileanAscensoPlayoff(importedWithPublishedSemifinals());
    expect(getChileanAscensoPublishedTitleOutcome(pending)).toEqual({
      winnerTeamId: "team-01", loserTeamId: "team-02", evidenceFixtureId: "official-2026-63282",
    });
    const semifinals = (tournament: Tournament) => tournament.matchdays
      .filter(({ phaseName }) => phaseName?.startsWith("Liguilla de Ascenso · Semifinal"))
      .flatMap(({ fixtures }) => fixtures);
    const definition = pending.matchdays.find(day => day.phaseName === "Definición del título")!.fixtures[0];
    const withResult = (tournament: Tournament) => ({
      ...tournament,
      matchdays: updateFixture(tournament.matchdays, "official-2026-63282", { homeGoals: 2, awayGoals: 3 }),
    });
    // Old data: team-02 recorded as the decider winner, against the published Liguilla.
    const contradicted = advanceChileanAscensoPlayoff({
      ...withResult(pending),
      matchdays: updateFixture(withResult(pending).matchdays, definition.id, {
        homeGoals: 0, awayGoals: 0, penalties: { homeGoals: 4, awayGoals: 5 },
      }),
    });
    expect(semifinals(contradicted)).toEqual(semifinals(withResult(pending)));
    expect(semifinals(contradicted)[0]).toMatchObject({
      id: "official-2026-63282", homeTeamId: "team-08", awayTeamId: "team-02",
      result: { homeGoals: 2, awayGoals: 3 },
    });
    expect(getChileanAscensoTitleWinner(contradicted)).toBe("team-01");
  });

  it("keeps imported Liguilla fixtures whatever tie the bracket computes", () => {
    const pending = advanceChileanAscensoPlayoff(importedWithPublishedSemifinals());
    const official = pending.matchdays.flatMap(({ fixtures }) => fixtures)
      .filter(({ calendarProvenance }) => calendarProvenance === "official-import");
    const again = advanceChileanAscensoPlayoff(pending);
    for (const fixture of official) {
      const kept = again.matchdays.flatMap(({ fixtures }) => fixtures).find(({ id }) => id === fixture.id);
      expect(kept).toMatchObject({ homeTeamId: fixture.homeTeamId, awayTeamId: fixture.awayTeamId });
    }
  });

  it("waits for the full league and builds the documented seven-team bracket", () => {
    const complete = createFinishedAscenso();
    const pending = {
      ...complete,
      matchdays: updateFixture(
        complete.matchdays,
        complete.matchdays[0].fixtures[0].id,
        undefined,
      ),
    };
    expect(advanceChileanAscensoPlayoff(pending)).toBe(pending);

    const advanced = advanceChileanAscensoPlayoff(complete);
    const stages = advanced.matchdays.filter(({ phaseName }) =>
      phaseName?.startsWith("Liguilla de Ascenso"),
    );
    expect(advanced.format).toBe("staged");
    expect(stages.map(({ phaseName, fixtures }) => [phaseName, fixtures.length])).toEqual([
      ["Liguilla de Ascenso · Cuartos de final · Ida", 3],
      ["Liguilla de Ascenso · Cuartos de final · Vuelta", 3],
      ["Liguilla de Ascenso · Semifinal · Ida", 0],
      ["Liguilla de Ascenso · Semifinal · Vuelta", 0],
      ["Liguilla de Ascenso · Final · Ida", 0],
      ["Liguilla de Ascenso · Final · Vuelta", 0],
    ]);
    expect(stages[0].fixtures.map(({ homeTeamId, awayTeamId }) =>
      [homeTeamId, awayTeamId],
    )).toEqual([
      ["team-08", "team-03"],
      ["team-07", "team-04"],
      ["team-06", "team-05"],
    ]);
    expect(stages[1].fixtures.every((fixture) =>
      fixture.knockoutResolution === "aggregate-then-penalties",
    )).toBe(true);
    expect(advanced.matchdays.filter(({ phaseName }) => phaseName === "Fase regular"))
      .toHaveLength(30);
  });

  it("preserves ANFP's published Liguilla and excludes it from the regular standings", () => {
    const base = createFinishedAscenso();
    const official: Tournament = {
      ...base,
      knockoutStages: [{ name: "Liguilla Ascenso", legs: 2, advanceWinners: false }],
      matchdays: [
        ...base.matchdays,
        {
          number: 1,
          leg: 1,
          phaseName: "Liguilla de Ascenso · Cuartos de final · Ida",
          fixtures: [{ id: "official-2026-63078", homeTeamId: "team-08", awayTeamId: "team-03" }],
        },
        {
          number: 1,
          leg: 2,
          phaseName: "Liguilla de Ascenso · Cuartos de final · Vuelta",
          fixtures: [{ id: "official-2026-63083", homeTeamId: "team-03", awayTeamId: "team-08" }],
        },
      ],
    };

    expect(chileanAscensoRegularMatchdays(official)).toHaveLength(30);
    const advanced = advanceChileanAscensoPlayoff(official);
    expect(advanced).not.toBe(official);
    expect(advanced.matchdays.flatMap(({ fixtures }) => fixtures).map(({ id }) => id))
      .toContain("official-2026-63078");
  });

  it("does not complete the league from a preserved postponed score", () => {
    const complete = createFinishedAscenso();
    const fixtureId = complete.matchdays[0].fixtures[0].id;
    const postponed: Tournament = {
      ...complete,
      matchdays: complete.matchdays.map((matchday, matchdayIndex) =>
        matchdayIndex !== 0 ? matchday : {
          ...matchday,
          fixtures: matchday.fixtures.map((fixture, fixtureIndex) => fixtureIndex !== 0
            ? fixture
            : {
              ...fixture,
              operationalState: { status: "postponed", updatedAt: "2026-06-01T00:00:00.000Z" },
            }),
        }),
    };

    expect(postponed.matchdays[0].fixtures[0].id).toBe(fixtureId);
    expect(advanceChileanAscensoPlayoff(postponed)).toBe(postponed);
  });

  it("advances on aggregate and penalties, clearing only results invalidated by a changed winner", () => {
    let tournament = advanceChileanAscensoPlayoff(createFinishedAscenso());
    tournament = advanceChileanAscensoPlayoff({
      ...tournament,
      matchdays: setStageResults(tournament.matchdays, "Cuartos de final"),
    });
    expect(tournament.matchdays.find(({ phaseName }) =>
      phaseName === "Liguilla de Ascenso · Semifinal · Ida",
    )?.fixtures).toHaveLength(2);

    tournament = advanceChileanAscensoPlayoff({
      ...tournament,
      matchdays: setStageResults(tournament.matchdays, "Semifinal"),
    });
    expect(tournament.matchdays.find(({ phaseName }) =>
      phaseName === "Liguilla de Ascenso · Final · Ida",
    )?.fixtures).toHaveLength(1);
    expect(tournament.matchdays.find(({ phaseName }) =>
      phaseName === "Liguilla de Ascenso · Final · Vuelta",
    )?.fixtures[0].knockoutResolution).toBe("aggregate-then-extra-time-then-penalties");

    const changedReturn = tournament.matchdays
      .find(({ phaseName }) => phaseName === "Liguilla de Ascenso · Cuartos de final · Vuelta")
      ?.fixtures.find(({ id }) => id.endsWith("-1-vuelta"));
    if (!changedReturn?.result) throw new Error("Falta el resultado de la llave.");
    tournament = advanceChileanAscensoPlayoff({
      ...tournament,
      matchdays: updateFixture(tournament.matchdays, changedReturn.id, {
        ...changedReturn.result,
        penalties: { homeGoals: 3, awayGoals: 4 },
      }),
    });

    const semifinalLegs = tournament.matchdays.filter(({ phaseName }) =>
      phaseName === "Liguilla de Ascenso · Semifinal · Ida"
      || phaseName === "Liguilla de Ascenso · Semifinal · Vuelta",
    );
    expect(semifinalLegs[0].fixtures[0].awayTeamId).toBe("team-02");
    expect(semifinalLegs[0].fixtures[0].result).toBeUndefined();
    expect(semifinalLegs[1].fixtures[0].result).toBeUndefined();
    expect(semifinalLegs[0].fixtures[1].result).toBeUndefined();
    expect(tournament.matchdays.find(({ phaseName }) =>
      phaseName === "Liguilla de Ascenso · Final · Ida",
    )?.fixtures).toHaveLength(0);
    expect(tournament.matchdays.find(({ phaseName }) =>
      phaseName === "Liguilla de Ascenso · Cuartos de final · Ida",
    )?.fixtures[1].result).toMatchObject({ homeGoals: 1, awayGoals: 0 });
  });

  it("does not use a suspended preserved return-leg score to advance a winner", () => {
    const seeded = advanceChileanAscensoPlayoff(createFinishedAscenso());
    const withResults = advanceChileanAscensoPlayoff({
      ...seeded,
      matchdays: setStageResults(seeded.matchdays, "Cuartos de final"),
    });
    const suspended = {
      ...withResults,
      matchdays: withResults.matchdays.map((matchday) =>
        matchday.phaseName?.includes("Cuartos de final")
        && matchday.phaseName.includes("Vuelta")
          ? {
          ...matchday,
          fixtures: matchday.fixtures.map((fixture, index) => index !== 0
            ? fixture
            : {
              ...fixture,
              operationalState: { status: "suspended" as const, updatedAt: "2026-06-01T00:00:00.000Z" },
            }),
          }
          : matchday),
    };
    const suspendedReturn = suspended.matchdays.flatMap(({ fixtures }) => fixtures)
      .find(({ id }) => id.endsWith("-Cuartos de final-1-vuelta"));
    expect(suspendedReturn?.operationalState?.status).toBe("suspended");
    const preservedResult = suspendedReturn?.result;

    const advanced = advanceChileanAscensoPlayoff(suspended);
    const semifinalFixtures = advanced.matchdays
      .filter(({ phaseName }) => phaseName?.includes("Semifinal"))
      .flatMap(({ fixtures }) => fixtures);
    expect(semifinalFixtures).toHaveLength(0);
    expect(advanced.matchdays.flatMap(({ fixtures }) => fixtures)
      .find(({ id }) => id.endsWith("-Cuartos de final-1-vuelta"))?.result)
      .toEqual(preservedResult);
  });
});
