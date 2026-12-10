import { describe, expect, it } from "vitest";
import type { Tournament } from "../entities/tournament";
import { applyCompetitionRulesConfiguration, getCompetitionRulesConfiguration } from "./competition-rules";
import { SERIE_A_RULES_URL } from "./second-division-rules";
import { UEFA_CHAMPIONS_ART_18_URL } from "./uefa-champions-rules";

describe("getCompetitionRulesConfiguration", () => {
  it("keeps Argentina's cup-dependent qualification places provisional and explicitly unresolved", () => {
    const rules = getCompetitionRulesConfiguration("arg-liga-profesional-2026");
    expect(rules).toMatchObject({
      season: 2026,
      verification: { standings: "verified", placements: "provisional" },
      conditionalPlacements: [{
        status: "pending",
        description: expect.stringContaining("Copa Argentina"),
      }],
    });
  });

  it("does not claim that the 2025 Ascenso playoff format is verified for 2026", () => {
    const rules = getCompetitionRulesConfiguration("anfp-liga-de-ascenso-2026");
    expect(rules?.verification).toEqual({
      standings: "pending",
      placements: "provisional",
    });
    expect(rules?.placementsNote).toContain("no verificada para 2026");
  });

  it("leaves ANFA playoff positions pending verification", () => {
    for (const id of ["anfa-tercera-a-2026", "anfa-tercera-b-norte-2026", "anfa-tercera-b-sur-2026"]) {
      expect(getCompetitionRulesConfiguration(id)?.verification).toEqual({
        standings: "pending",
        placements: "pending",
      });
    }
  });

  it("keeps competition rules season-specific and does not invent historical presets", () => {
    expect(getCompetitionRulesConfiguration("anfp-liga-de-ascenso-2025")).toBeUndefined();
    expect(getCompetitionRulesConfiguration("afa-copa-argentina-2024")?.season).toBe(2024);
  });

  it("configures the official tie-break order only for Copa de la Liga 2026", () => {
    expect(getCompetitionRulesConfiguration("anfp-copa-de-la-liga-2026")).toMatchObject({
      season: 2026,
      verification: { standings: "verified" },
      tieBreakers: [
        "goalDifference", "wins", "goalsFor", "awayGoals", "redCards", "yellowCards", "competitionNumber",
      ],
    });
    expect(getCompetitionRulesConfiguration("anfp-copa-de-la-liga-2025")).toBeUndefined();
  });

  it("configures the UEFA Champions League 2026/27 league phase with Art. 18.01 criteria 1 to 9, verified and sourced", () => {
    const rules = getCompetitionRulesConfiguration("uefa-champions-league-2026-27");
    expect(rules).toMatchObject({
      season: 2026,
      points: { win: 3, draw: 1, loss: 0 },
      verification: { standings: "verified", placements: "provisional" },
      tieBreakers: [
        "goalDifference", "goalsFor", "awayGoals", "wins", "awayWins",
        "opponentsPoints", "opponentsGoalDifference", "opponentsGoalsFor", "disciplinaryPoints",
      ],
    });
    expect(rules?.sourceUrls).toContain(UEFA_CHAMPIONS_ART_18_URL);
    expect(rules?.standingsNote).toMatch(/coeficiente de club/);
    expect(getCompetitionRulesConfiguration("uefa-champions-league-2025-26")).toBeUndefined();
  });

  it("verifies the Série A 2026 slots and relegation (REC arts. 6.º, 7.º and 8.º) and keeps cup shifts conditional", () => {
    const rules = getCompetitionRulesConfiguration("brasileirao-serie-a-2026");
    expect(rules?.verification.placements).toBe("verified");
    expect(rules?.sourceUrls).toEqual([SERIE_A_RULES_URL]);
    expect(rules?.placementsNote).toMatch(/art\. 6\.º a–e.*art\. 7\.º.*art\. 8\.º/);
    expect(rules?.placementsNote).toContain("Provisional: el REC no precisa");
    expect(rules?.conditionalPlacements?.[0].status).toBe("pending");
    expect(rules?.conditionalPlacements?.[0].description).toContain("campeón de copa");
  });

  it("a stored copy of the previous Série A 2026 preset takes the verified one; an edited copy is kept", () => {
    const current = getCompetitionRulesConfiguration("brasileirao-serie-a-2026")!;
    const stored = { ...current, verification: { ...current.verification, placements: "provisional" as const },
      placementsNote: "20 clubes, 38 fechas (arts. 3 y 14). Los 4 últimos descienden a la Série B 2027 (art. 8). Los cupos internacionales (arts. 6 y 7) pueden correrse por campeones de copa; esos corrimientos no se calculan aquí." };
    const base = { id: "brasileirao-serie-a-2026", name: "Série A", season: 2026, teams: [], matchdays: [], legs: 2,
      tieBreakers: [], createdAt: "2026-01-01T00:00:00Z" } satisfies Tournament;
    expect(applyCompetitionRulesConfiguration({ ...base, competitionRules: stored }).competitionRules)
      .toMatchObject({ verification: { placements: "verified" }, placementsNote: current.placementsNote });
    const edited = { ...stored, placementsNote: "Nota propia." };
    expect(applyCompetitionRulesConfiguration({ ...base, competitionRules: edited }).competitionRules).toEqual(edited);
  });
});
