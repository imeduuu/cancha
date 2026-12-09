import { describe, expect, it } from "vitest";
import type { Tournament } from "../../domain/entities/tournament";
import { InMemoryTournamentRepository } from "../services/in-memory-library";
import { recordLpfRelegations } from "./record-lpf-relegations";
import { revokeOfficialResolution } from "./record-official-resolution";
import { getArgentinaRelegations } from "../../domain/services/argentina-division-transition";
import { advanceSecondDivision } from "../../domain/services/second-division-progression";
import { evaluateSeasonClosure } from "../services/season-closure";
import { createTournamentArchive, parseTournamentArchive } from "../services/tournament-archive";
import { annualLpf, clubId, clubNames } from "../../test-utils/continental-slot-fixtures";

const lpf = () => annualLpf(clubNames("Arg", 30), "Arg 1", "Arg 2");
const source = { url: "https://www.ligaprofesional.ar/notas/descensos-2026", reference: "Comunicado LPF: descensos 2026" };
const input = { byAverage: clubId("Arg 27"), byAnnualTable: clubId("Arg 30"), source, verifiedByUser: true };
const now = () => new Date("2026-12-08T12:00:00.000Z");
const repo = (t: Tournament = lpf()) => new InMemoryTournamentRepository({ tournaments: [t], activity: [], activeTournamentId: null });

describe("descensos oficiales de la Liga Profesional como resolución documentada", () => {
  it("sin promedios, los descensos dicen exactamente qué temporadas faltan", () => {
    const pending = getArgentinaRelegations(lpf(), [lpf()]).pending;
    expect(pending).toEqual([
      "Falta la temporada 2024 de la Liga Profesional para los promedios: no está en la biblioteca.",
      "Falta la temporada 2025 de la Liga Profesional para los promedios: no está en la biblioteca.",
      "Para calcular los promedios faltan las temporadas 2024 y 2025 de la Liga Profesional. También puedes registrar los descensos oficiales como resolución documentada.",
    ]);
    const unverified = { ...lpf(), id: "lpf-2025", season: 2025, importCoverage: "unknown" as const };
    expect(getArgentinaRelegations(lpf(), [unverified]).pending[1])
      .toBe("La temporada 2025 de la Liga Profesional no sirve para los promedios: su cobertura no está verificada como completa.");
  });

  it("registra los dos descensos con su documento y el cierre los usa", () => {
    const repository = repo();
    const next = recordLpfRelegations("arg-liga-profesional-2026", input, repository, now, () => "res-1");
    expect(getArgentinaRelegations(next, [next])).toEqual({ relegated: [clubId("Arg 27"), clubId("Arg 30")], pending: [], documented: source });
    const closure = evaluateSeasonClosure(next, [next], repository.findActivity(), null);
    expect(closure.relegated.map(row => row.teamId)).toEqual([clubId("Arg 27"), clubId("Arg 30")]);
    expect(repository.findActivity().at(-1)).toMatchObject({ action: "official-resolution-recorded",
      summary: "Se registraron los descensos oficiales 2026: Arg 27 (promedios) y Arg 30 (tabla anual)." });
  });

  it("viaja en el respaldo JSON v7", () => {
    const next = recordLpfRelegations("arg-liga-profesional-2026", input, repo(), now, () => "res-1");
    const back = parseTournamentArchive(JSON.stringify(createTournamentArchive(next)));
    expect(back.officialResolutions).toEqual(next.officialResolutions);
  });

  it("un nuevo registro sustituye al anterior y revocarlo vuelve a dejar los descensos pendientes", () => {
    const repository = repo();
    recordLpfRelegations("arg-liga-profesional-2026", input, repository, now, () => "res-1");
    const second = recordLpfRelegations("arg-liga-profesional-2026", { ...input, byAverage: clubId("Arg 28") }, repository, now, () => "res-2");
    expect(second.officialResolutions?.find(r => r.id === "res-1")?.supersededBy).toBe("res-2");
    expect(getArgentinaRelegations(second, [second]).relegated[0]).toBe(clubId("Arg 28"));
    const revoked = revokeOfficialResolution(second, "res-2", "Documento equivocado", repository, now);
    expect(getArgentinaRelegations(revoked, [revoked]).relegated).toEqual([]);
  });

  it("cambiar un resultado de la fase regular invalida el registro", () => {
    const next = recordLpfRelegations("arg-liga-profesional-2026", input, repo(), now, () => "res-1");
    expect(advanceSecondDivision(next).officialResolutions?.[0].invalidation).toBeUndefined();
    const changed: Tournament = { ...next, matchdays: next.matchdays.map((day, i) => i ? day : { ...day,
      fixtures: day.fixtures.map((f, j) => j ? f : { ...f, result: { homeGoals: 3, awayGoals: 3 } }) }) };
    const advanced = advanceSecondDivision(changed);
    expect(advanced.officialResolutions?.[0].invalidation?.reason).toContain("Cambiaron");
    expect(getArgentinaRelegations(advanced, [advanced]).relegated).toEqual([]);
  });

  it("rechaza registros sin confirmación, con clubes repetidos o ajenos y con documentos fuera de la AFA o la LPF", () => {
    const repository = repo();
    const record = (changes: Partial<typeof input>) => () => recordLpfRelegations("arg-liga-profesional-2026", { ...input, ...changes }, repository, now, () => "x");
    expect(record({ verifiedByUser: false })).toThrow("Confirma");
    expect(record({ byAnnualTable: clubId("Arg 27") })).toThrow("dos clubes distintos");
    expect(record({ byAverage: "otro" })).toThrow("dos clubes de esta temporada");
    expect(record({ source: { url: "https://example.com/descensos", reference: "Nota" } })).toThrow("afa.com.ar o ligaprofesional.ar");
    expect(record({ source: { url: "http://www.afa.com.ar/descensos", reference: "Nota" } })).toThrow("HTTPS");
    const unfinished: Tournament = { ...lpf(), matchdays: lpf().matchdays.map((day, i) => i ? day : { ...day,
      fixtures: day.fixtures.map(f => ({ ...f, result: undefined })) }) };
    expect(() => recordLpfRelegations("arg-liga-profesional-2026", input, repo(unfinished), now, () => "x")).toThrow("fase regular jugada");
  });

  it("si los promedios se pueden calcular y no coinciden con el registro, lo dice", () => {
    const next = recordLpfRelegations("arg-liga-profesional-2026", input, repo(), now, () => "res-1");
    const previous = [2024, 2025].map(season => ({ ...lpf(), id: `arg-liga-profesional-${season}`, season }));
    const result = getArgentinaRelegations(next, [next, ...previous]);
    expect(result.relegated).toEqual([]);
    expect(result.pending[0]).toContain("no coinciden con la resolución registrada (Arg 27 y Arg 30)");
  });
});
