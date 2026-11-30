import { validateTournamentIntegrity } from "@cancha/core/domain/services/tournament-integrity";
import { validateTournamentMatchRegulations } from "@cancha/core/domain/services/match-regulations";
import { validateTournamentPlayerData } from "@cancha/core/domain/services/player-roster";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import { listSourceIncidents } from "@cancha/core/application/services/source-incidents";
import { toolNames } from "../copy";
import { lazy } from "react";
import { DeferredPanel } from "./deferred-panel";

const SourceIncidentsPanel = lazy(() => import("./source-incidents-panel").then(module => ({ default: module.SourceIncidentsPanel })));

function countIncidents(repository: TournamentRepository): number {
  try { return listSourceIncidents(repository).length; } catch { return 0; }
}

export function TournamentDataDiagnostics({ tournament, repository, onActivityChanged }: {
  tournament: Tournament;
  repository: TournamentRepository;
  onActivityChanged?: () => void;
}) {
  const issues = [
    ...validateTournamentIntegrity(tournament),
    validateTournamentPlayerData(tournament),
    validateTournamentMatchRegulations(tournament),
  ].filter((issue): issue is string => issue !== undefined);
  const incidentCount = countIncidents(repository);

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
      <h3 id="imported-data-problems">Ligas importadas con datos dudosos</h3>
      <p>
        {incidentCount === 0
          ? "No hay avisos de ligas importadas."
          : `Hay ${incidentCount} ${incidentCount === 1 ? "aviso" : "avisos"} de ligas importadas. Puedes revisarlos y anotar una corrección con su respaldo.`}
      </p>
      <details className="tournament-data-incidents" open={incidentCount > 0}>
        <summary>Más información</summary>
        <DeferredPanel fallback={<p className="muted">Cargando incidencias…</p>}>
          <SourceIncidentsPanel repository={repository} onActivityChanged={onActivityChanged} />
        </DeferredPanel>
      </details>
    </section>
  );
}
