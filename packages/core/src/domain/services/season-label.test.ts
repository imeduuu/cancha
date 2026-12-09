import { describe, expect, it } from "vitest";
import { formatSeasonLabel, seasonEndYearIssue } from "./season-label";

describe("formatSeasonLabel", () => {
  it("muestra la temporada que cruza el año como «2026/27»", () => {
    expect(formatSeasonLabel({ season: 2026, seasonEndYear: 2027 })).toBe("2026/27");
    expect(formatSeasonLabel({ season: 2099, seasonEndYear: 2100 })).toBe("2099/00");
  });

  it("muestra la temporada de un solo año como «2026»", () => {
    expect(formatSeasonLabel({ season: 2026 })).toBe("2026");
  });

  it("usa «Sin año» u otro texto cuando el torneo no registra año", () => {
    expect(formatSeasonLabel({})).toBe("Sin año");
    expect(formatSeasonLabel({}, "sin temporada")).toBe("sin temporada");
  });
});

describe("seasonEndYearIssue", () => {
  it("acepta la ausencia del año de cierre y el año siguiente al de inicio", () => {
    expect(seasonEndYearIssue({ season: 2026 })).toBeUndefined();
    expect(seasonEndYearIssue({ season: 2026, seasonEndYear: 2027 })).toBeUndefined();
  });

  it.each([2026, 2028, 2027.5])("rechaza el año de cierre %s para la temporada 2026", (seasonEndYear) => {
    expect(seasonEndYearIssue({ season: 2026, seasonEndYear })).toMatch(/siguiente al de inicio/);
  });

  it("rechaza el año de cierre sin año de inicio", () => {
    expect(seasonEndYearIssue({ seasonEndYear: 2027 })).toMatch(/exige el año de inicio/);
  });
});
