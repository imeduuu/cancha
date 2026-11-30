import { validateTournamentIntegrity } from "@cancha/core/domain/services/tournament-integrity";
import { validateTournamentMatchRegulations } from "@cancha/core/domain/services/match-regulations";
import { validateTournamentPlayerData } from "@cancha/core/domain/services/player-roster";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import { toolNames } from "../copy";

export function TournamentDataDiagnostics({ tournament }: { tournament: Tournament }) {
  const issues = [
    ...validateTournamentIntegrity(tournament),
    validateTournamentPlayerData(tournament),
    validateTournamentMatchRegulations(tournament),
  ].filter((issue): issue is string => issue !== undefined);

  return (
    <section className="preview-panel tournament-data-diagnostics" aria-label={toolNames.diagnostics}>
      <h2>Revisar datos del torneo</h2>
      <p>Esta revisión no cambia el torneo.</p>
      {issues.length === 0 ? (
        <p role="status">No se encontraron problemas en los datos revisados.</p>
      ) : (
        <>
          <p role="alert">Se encontraron {issues.length} problemas que conviene revisar.</p>
          <ul>{issues.map((issue, index) => <li key={`${index}:${issue}`}>{issue}</li>)}</ul>
        </>
      )}
    </section>
  );
}
