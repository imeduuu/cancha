import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { simulateTournamentMatchday } from "@cancha/core/application/use-cases/simulate-tournament-selection";
import { getChileanAscensoPlayoffWinner } from "@cancha/core/domain/services/chilean-ascenso-playoff-progression";
import { createLegacyAscensoFinalTournament } from "@cancha/core/test-utils/chilean-ascenso-fixtures";
import type { Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoTournamentRepository } from "../infrastructure/persistence/mongo-tournament-repository.js";
import { replicaSetStartupTimeoutMs, startTestReplicaSet, type TestReplicaSet } from "../test-utils/mongo-replica-set.js";
import { LibraryUnitOfWork } from "./library-unit-of-work.js";

let replicaSet: TestReplicaSet;
let database: Db;

beforeAll(async () => { replicaSet = await startTestReplicaSet(); }, replicaSetStartupTimeoutMs);
afterAll(async () => { await replicaSet?.stop(); });
beforeEach(async () => {
  database = replicaSet.freshDatabase();
  await MongoTournamentRepository.ensureIndexes(database);
});

const user = "user-a";
const open = (userId = user) => new MongoTournamentRepository(replicaSet.client, database, userId);
const finalReturnLeg = (tournament: Tournament) => tournament.matchdays
  .find(({ phaseName }) => phaseName === "Liguilla de Ascenso · Final · Vuelta")!;

describe("Liguilla de Ascenso · final guardada con la regla anterior (cuenta, MongoDB)", () => {
  it("se guarda y se vuelve a cargar sin errores, con la final pendiente de ganador", async () => {
    const legacy = createLegacyAscensoFinalTournament();
    await open().save(legacy);

    const [loaded] = await open().findAll();
    expect(loaded).toEqual(legacy);
    expect(getChileanAscensoPlayoffWinner(loaded)).toBeUndefined();
  });

  it("permite volver a simular la final en la unidad de trabajo y entonces asciende un club", async () => {
    const legacy = createLegacyAscensoFinalTournament();
    await open().save(legacy);
    let state = 3;
    const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };

    const { committed } = await new LibraryUnitOfWork(open).run(user, (repository) => {
      const [tournament] = repository.findAll();
      const index = tournament.matchdays.indexOf(finalReturnLeg(tournament));
      return simulateTournamentMatchday(tournament, index, "overwrite", repository, random);
    });
    expect(committed).toBe(true);

    const [reloaded] = await open().findAll();
    expect(finalReturnLeg(reloaded).fixtures[0].knockoutResolution).toBe("aggregate-then-extra-time-then-penalties");
    expect(getChileanAscensoPlayoffWinner(reloaded)).toBeDefined();
  });
});
