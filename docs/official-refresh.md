# Actualizar con resultados oficiales

Un torneo importado guarda lo que publicaba la fuente el día de la importación. **Herramientas → Actualizar con resultados oficiales** vuelve a consultar esa fuente, muestra qué cambió y sólo escribe cuando la persona lo confirma.

## Qué reutiliza y qué agrega

La actualización **no tiene una lógica de importación propia**. Construye el torneo con la misma función que la importación «Actualizar y conservar marcadores» (`buildOfficialSeasonImport` en `packages/core/src/application/use-cases/import-official-tournament.ts`), así que se comporta igual que esa importación:

- aplica las correcciones documentadas verificadas (`applySourceCorrections`) y los complementos con `sourceSupplement`;
- conserva alineaciones, goleadores, eventos, planteles, reglas y resoluciones oficiales;
- toma el horario que publica la fuente;
- mantiene las fases de ascenso generadas en el dispositivo hasta que la fuente publica las suyas, y comprueba que cada partido publicado de playoffs quede donde el reglamento lo ubica;
- rechaza todo si la fuente omitió o cambió un partido con datos locales.

Lo que agrega:

1. **Vista previa sin escritura** (`previewOfficialRefresh`): partidos nuevos, resultados oficiales nuevos, reprogramaciones (fecha, hora o estadio, y postergaciones, suspensiones o cancelaciones), partidos sin datos locales que la fuente ya no publica y resultados locales que se conservan porque el partido aún no se juega. Para no escribir nada, la construcción corre sobre una vista de sólo lectura del repositorio.
2. **Conflictos visibles.** En la importación, un resultado guardado distinto del oficial se conservaba sin aviso. Ahora se muestra con su origen, que sale del historial de actividad: «simulado aquí», «editado aquí» o «de una importación anterior» (una corrección de la fuente). Al aplicar (`applyOfficialRefresh`), los conflictos se conservan salvo que la persona elija «Reemplazar por los oficiales» en el diálogo de confirmación. Si los reemplaza, el partido toma el resultado y el estado oficiales y pierde sus goleadores y eventos locales, que ya no cuadrarían; el diálogo dice en cuántos partidos pasa eso.
3. **Acceso desde el torneo.** `officialRefreshTarget` (`application/services/official-refresh-target.ts`) identifica la liga y la zona de la fuente: primero por `competitionId` y `sourceUrl` (que guardan los torneos importados), luego por la URL y `zoneName` (Segunda comparte URL entre zonas) y sólo al final por el id. Además exige `calendarProvenance: "official-import"` y que el id sea `<competición>-<temporada>`: las copias, los torneos creados a mano y las temporadas planificadas en el dispositivo no se actualizan. La tabla de competiciones debe seguir a los adaptadores de `apps/web/src/infrastructure/external-services`.

## Reglas desactualizadas

Un torneo guardado antes de una ficha nueva conserva sus reglas viejas (por ejemplo, una Série A 2026 sin los desempates del REC, o con las zonas 5.º–6.º / 7.º–12.º). La actualización **no las cambia sola**: la construcción en modo «conservar» recibe `rules: "keep"` y deja intactos desempates, puntos, configuración, zonas y nota.

- **Detección** (`describeRulesDrift`, `application/services/official-rules-drift.ts`): la vista previa arma también el torneo con `rules: "refresh"` (las reglas que daría una importación nueva: la ficha de `competition-rules.ts` y las zonas que publica la fuente; lo documentado fuera de la ficha se conserva) y compara. `OfficialRefreshPreview.rulesUpdate` lista qué cambia (`tie-breakers`, `points`, `zones`, `verification`, `notes`) con el antes y el después. Sin ficha de desempates, los desempates guardados no se tocan.
- **Impacto** (`rulesUpdateImpact`): con las reglas nuevas y los mismos resultados, dice si la tabla cambia (orden o zona de alguna posición) y qué piezas quedarán por revisar, con el mismo seguimiento que ya existe: el cierre confirmado (`evaluateSeasonClosure`, su huella incluye el torneo), las ediciones continentales (`continentalPlanState`) y las copas nacionales (`nationalCupReviewState`) preparadas desde él y, sólo si la tabla cambia, las temporadas con `seasonPreparation` que lo tienen como origen.
- **En la web**: la sección «Reglas desactualizadas» del panel. Si sólo cambian las reglas, la acción primaria es «Actualizar reglas»; si además hay cambios de partidos, la casilla «Actualizar también las reglas a la ficha vigente» (marcada). Antes de escribir, un `ConfirmationDialog` muestra los cambios y nombra las piezas («El cierre confirmado deberá revisarse de nuevo; la Copa Libertadores 2027 quedará marcada como desactualizada»). Textos en `officialRefreshCopy.rules` de `copy.ts`.
- **Escritura**: `applyOfficialRefresh(..., { updateRules: true })` guarda en la misma escritura y el mismo evento `tournament-imported` (`mode: "official-refresh"`), con `after.rulesUpdated` (cambios, antes/después, `standingsChange` y `dependents`). Ninguna otra pieza se reescribe: el cierre y las ediciones quedan desactualizados por su huella; la temporada siguiente, por el historial (`seasonPreparationRulesReviews`), que muestra un aviso en «Calendario y reglamento» y «Dependencia desactualizada» en la planificación.

## Casos que no se pueden conservar

Si la fuente publica rondas que sólo encajan con la tabla oficial (por ejemplo, los playoffs de la Série B tras una fase regular en la que hay un resultado propio distinto), conservar ese resultado haría imposible ubicar los partidos publicados. La vista previa lo detecta (`conflictsMustBeReplaced`, con el motivo en «Más información») y el diálogo sólo ofrece reemplazar o cancelar.

## Garantías

- **Nada se escribe si falla la fuente.** La lectura ocurre en el navegador, antes y fuera de cualquier escritura; un error (red, formato o validación) se muestra en la vista previa con «No se cambió nada».
- **La revisión caduca.** La vista previa guarda una huella del torneo (`tournamentFingerprint`). Si el torneo cambió antes de aplicar (otra pestaña, otro dispositivo o una edición), no se aplica y se pide volver a consultar.
- **Una sola escritura.** `applyOfficialRefresh` guarda con `saveWithActivity` y la acción existente `tournament-imported`, con `after.mode: "official-refresh"`, los conteos y los ids de los conflictos reemplazados y conservados. No hay acción ni campo nuevo en el respaldo v7.
- **Con y sin cuenta.** La escritura pasa por la coordinación de la biblioteca (`runWrite` → `coordinate`): `localStorage` con Web Locks sin sesión, y `commitLibraryChanges` con la versión de la biblioteca con sesión. La API no cambió.

## Verificación

- `packages/core/src/application/use-cases/refresh-official-tournament.test.ts`: identificación de la fuente (incluidas copias y torneos creados a mano), vista previa sin escritura, origen de los conflictos, conservar o reemplazar, revisión caducada, lecturas de otra temporada y reglas desactualizadas (detectar, actualizar sólo reglas, rechazarlas).
- `packages/core/src/application/services/official-rules-drift.test.ts`: diferencias y piezas por revisar (cierre confirmado, Libertadores 2027 preparada y temporada siguiente).
- `apps/web/src/presentation/components/official-refresh-panel-rules.test.tsx`: sección, casilla y diálogo con nombres.
- `apps/web/src/integration/use-cases/refresh-official-tournament.test.ts`: dos lecturas de ESPN Série B (la real del 5 de diciembre y una anterior derivada, ver `apps/web/src/test-utils/fixtures/live/README.md`) con el adaptador real y `localStorage`.
- `apps/web/src/presentation/components/official-refresh-panel.test.tsx` y `presentation/app-official-refresh.test.tsx`: panel, diálogo y recorridos con y sin sesión.
- e2e «actualizar con resultados oficiales…» en `apps/web/e2e/cancha.e2e.ts`: importa desde el asistente y actualiza.
