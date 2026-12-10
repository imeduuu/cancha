# UEFA Champions League 2026/27 (plan)

Plan aprobado el 4 de diciembre de 2026 para agregar la Champions League 2026/27 a Cancha. Este documento guarda el plan y lo que se verificó, para retomarlo tarea por tarea. Al terminar cada tarea, marca su estado en la tabla de la sección 7 y corrige lo que cambie.

Estado: tareas 0 a 3 hechas (cuadro del Anexo B y tarjetas en ESPN verificados; `seasonEndYear` y `formatSeasonLabel`; `leaguePhase`, `validateLeaguePhaseSchedule` y `leaguePhaseStandings`; desempates del Art. 18 y `MatchEvent.redCardReason`). Siguiente: tarea 4.

## Datos verificados

### ESPN (`uefa.champions`), consultado el 4-12-2026

- **CORS**: `https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard` y `/summary?event=<id>` responden `Access-Control-Allow-Origin: *`, igual que `conmebol.libertadores`. **No pasa por el proxy de fuentes oficiales**: no se tocan `@cancha/official-source-proxy`, `apps/web/vercel.json` ni `vercel-config.test.mjs`.
- **La temporada cruza dos años de ESPN.** `scoreboard?dates=2026&limit=1000` devuelve 189 partidos: la segunda mitad de 2025/26 (`season.year = 2025`) y 108 de la fase liga 2026/27 (`season.year = 2026`; 90 jugados y 18 programados para el 8 y 9 de diciembre). `dates=2027` devuelve los 36 restantes (fechas 7 y 8: 19, 20 y 27 de enero de 2027). Total 144 = 36 × 8 / 2. Un rango (`dates=20260701-20270630`) responde **HTTP 400**: hacen falta dos pedidos y filtrar `season.year === 2026`.
- `leagues[0].season.displayName` = «2026-27 UEFA Champions League»; el calendario de fases va de julio de 2026 a junio de 2027.
- **Fases** (`season.slug`): `league-phase`, `knockout-round-playoffs`, `round-of-16`, `quarterfinals`, `semifinals`, `final`. Ida y vuelta en `competition.leg.value` (1/2, `displayValue` «1st Leg»/«2nd Leg»); la final no trae `leg`. ESPN no publica el número de fecha de la fase liga.
- **Prórroga y penales**: `STATUS_FINAL_AET` y `STATUS_FINAL_PEN`. Con prórroga, `competitors[].score` **incluye** los goles del alargue (p. ej. Juventus 3-2 Galatasaray AET, 2025/26): hay que separarlos con `details` (minuto > 90'), como ya hace `espn-south-american-league-source.ts`. Los penales vienen en `shootoutScore`.
- **Tarjetas**:
  - En `scoreboard`, `competitions[0].details` trae `Yellow Card` (`yellowCard: true`) y `Red Card` (`redCard: true`), **sin distinguir** la expulsión por doble amarilla de la roja directa (en 2025/26 + 2026/27: 599 amarillas y 34 rojas; ningún expulsado aparece con dos amarillas en el mismo partido).
  - En `summary?event=<id>` (≈ 40 KB comprimido, ≈ 460 KB sin comprimir), `keyEvents` sí lo distingue en el texto: «Second yellow card to Michael Olise (Bayern Munich).» frente a «Leny Yoro (Manchester United) is shown the red card.» (partidos 401915411, 401915308 y 401915412).
  - Con doble amarilla ESPN publica una amarilla y luego la roja «Second yellow…» (Cunha: amarilla 87', roja 90'+1'); en algún caso la amarilla aparece en el mismo minuto que la roja (Olise 73'/73'). Por eso la regla de conteo no puede depender de cuántas amarillas haya listadas (ver «Desempates»).
  - **Sin confirmar**: si ESPN publica tarjetas a miembros del cuerpo técnico, que el Art. 18 también cuenta.
  - **Sin confirmar**: el caso de Olise (amarilla y roja «Second yellow» en el mismo minuto, sin una amarilla anterior) puede ser una omisión de ESPN; no se supone nada.

### Reglamento UEFA Champions League 2026/27 (en vigor desde el 29-7-2026)

#### Art. 18.01, igualdad de puntos en la fase liga

Si dos o más equipos terminan la fase liga con los mismos puntos, se aplican estos criterios, en este orden:

1. Mejor diferencia de gol en la fase liga.
2. Más goles a favor en la fase liga.
3. Más goles de visita en la fase liga.
4. Más victorias en la fase liga.
5. Más victorias de visita en la fase liga.
6. Más puntos sumados en conjunto por los rivales de la fase liga.
7. Mejor diferencia de gol sumada por los rivales de la fase liga.
8. Más goles a favor sumados por los rivales de la fase liga.
9. Menos puntos disciplinarios, contando sólo tarjetas amarillas y rojas de jugadores y miembros del cuerpo técnico en todos los partidos de la fase liga: roja = 3, amarilla = 1, expulsión por dos amarillas en un partido = 3.
10. Mejor coeficiente de club (Anexo D).

- No hay enfrentamiento directo: es una sola lista que se recorre en orden.
- Criterios a mitad de la fase: **sin confirmar**. El artículo habla del final de la fase liga y no dice qué hacer mientras se juega. Una fuente secundaria (Wikipedia) dice que a mitad de la fase sólo se usan los criterios 1 a 5 y luego el orden alfabético; el reglamento no lo dice, así que no se aplicará: mientras se juega, la tabla se muestra como provisional.
- Después del criterio 10 el artículo no dice nada; no se inventa un sorteo.
- La expulsión por doble amarilla vale 3 **en total** («expulsion for two yellow cards in one match = 3 points»), no 3 más las amarillas. Amarilla seguida de roja directa en el mismo partido: **sin confirmar**, el artículo no lo dice.

#### Art. 19, sorteo de las eliminatorias

- 19.01: los 24 clubes entran en posiciones predeterminadas según la tabla de la fase liga (Anexo B).
- 19.02, play-off: cabezas de serie 9/10, 11/12, 13/14 y 15/16; sin cabeza de serie 17/18, 19/20, 21/22 y 23/24. Cruces: 9 o 10 contra 23 o 24; 11 o 12 contra 21 o 22; 13 o 14 contra 19 o 20; 15 o 16 contra 17 o 18. En principio, el cabeza de serie juega la vuelta de local.
- 19.03, octavos: los pares 1/2, 3/4, 5/6 y 7/8 se sortean en una de dos posiciones frente al ganador de play-off que corresponde, cuya posición sale del sorteo del play-off. El cabeza de serie juega la vuelta de local.
- 19.04: cuartos y semifinales según el Anexo B, sin otro sorteo. Los equipos 1.º a 4.º juegan de local la vuelta de cuartos, y 1.º y 2.º también la de semifinales. Quien elimina a un cabeza de serie ocupa su lugar en el cuadro; no se recalcula.
- 19.05: en la final, el equipo del lado plateado («silver») del cuadro es el local nominal.

#### Anexo B, cuadro de las eliminatorias (leído de la imagen del reglamento)

Cada par de posiciones (1/2, 9/10, 23/24…) tiene un miembro en el lado **plateado** y el otro en el **azul**; el sorteo decide cuál va a cada lado. El lado azul es el espejo del plateado.

| Lado | Cuarto | Octavo | Play-off que llega | Cabeza de serie de octavos |
| --- | --- | --- | --- | --- |
| Plateado | C1 | O1 | 21/22 contra 11/12 | 5/6 |
| Plateado | C1 | O2 | 19/20 contra 13/14 | 3/4 |
| Plateado | C2 | O3 | 23/24 contra 9/10 | 7/8 |
| Plateado | C2 | O4 | 17/18 contra 15/16 | 1/2 |
| Azul | C3 | O5 | el otro de 21/22 contra el otro de 11/12 | el otro de 5/6 |
| Azul | C3 | O6 | el otro de 19/20 contra el otro de 13/14 | el otro de 3/4 |
| Azul | C4 | O7 | el otro de 23/24 contra el otro de 9/10 | el otro de 7/8 |
| Azul | C4 | O8 | el otro de 17/18 contra el otro de 15/16 | el otro de 1/2 |

- Semifinal plateada: C1 contra C2. Semifinal azul: C3 contra C4. Final: ganador plateado (local nominal) contra ganador azul.
- Vuelta de local (línea continua del cuadro): en el play-off, el equipo 9.º–16.º; en octavos, el 1.º–8.º; en cuartos, quien viene del camino de 3/4 (C1) o de 1/2 (C2), y sus espejos; en semifinales, quien viene del camino de 1/2 y su espejo. Coincide con el texto del 19.04.
- Consecuencia: el sorteo completo son **12 decisiones de dos opciones**. Hay 4 bloques (1/2–15/16–17/18, 3/4–13/14–19/20, 5/6–11/12–21/22, 7/8–9/10–23/24) y en cada uno se elige qué miembro de cada uno de sus tres pares va al lado plateado. El plan aprobado decía «8 decisiones»: se corrige a 12.

#### Arts. 20 y 21, sistema de las eliminatorias

- Todas las llaves, salvo la final, son de ida y vuelta (UEFA puede decidir jugar una a partido único).
- Pasa quien hace más goles en el global; si hay empate, dos tiempos de prórroga de 15 minutos al final de la vuelta y, si persiste, penales. **No hay gol de visita** en las eliminatorias (sólo aparece como criterio 3 de la fase liga).
- La final es a partido único: prórroga y penales. Fecha y sede (5 de junio de 2027, Madrid): **sin confirmar** en el reglamento; sólo dato de prensa.

## 1) Fase liga en core

- Sigue siendo una copa por etapas (`format: "staged"`, `competitionType: "cup"`). Las fechas 1 a 8 llevan `phaseName` «Champions League · Fase liga».
- Campo opcional y de uso general `Tournament.leaguePhase` (v7, `schemaVersion: 1`): nombre de la fase, partidos por equipo (8), partidos de local (4) y tramos de la tabla (1–8 a octavos, 9–24 al play-off, 25 en adelante eliminados). No se toca `placementRules`.
- Validador `validateLeaguePhaseSchedule` en `tournament-integrity`: cada equipo ≤ 8 partidos y ≤ 4 de local, sin cruces repetidos y, con 36 equipos, exactamente 144 partidos cuando el calendario está completo. No se usa el generador de todos contra todos: el calendario es el del sorteo de UEFA y se importa.
- Proyección en core `leaguePhaseStandings(t)`: tabla sólo con las fechas de la fase liga. Hoy `app.tsx` recorta las fases a mano (`standingsTournament`, `continentalGroupStandings`); esa lógica no debe crecer en la interfaz.
- Hecho (tarea 2): entidad `domain/entities/league-phase.ts` (`LeaguePhase`: `schemaVersion: 1`, `phaseName`, `matchesPerTeam`, `homeMatchesPerTeam` y `bands` con `outcome` `next-round` / `playoff` / `eliminated`; el último tramo puede no tener `to`) y servicio `domain/services/league-phase.ts`:
  - `validateLeaguePhaseSchedule(t)` (lo llama `validateTournamentIntegrity`): forma de los datos, sólo en competiciones por etapas, tramos contiguos desde el 1 que cubren a todos los equipos, cada equipo con ≤ `matchesPerTeam` partidos, ≤ `homeMatchesPerTeam` de local y ≤ el resto de visita, y ningún cruce repetido en la fase (aunque cambie la localía). La exigencia de 144 partidos (en general, equipos × partidos / 2, con cada equipo completo) se aplica cuando el torneo tiene `importCoverage: "complete"`: un calendario publicado a medias sigue siendo válido. Sólo cuenta las fechas cuyo `phaseName` coincide con el de la fase liga.
  - `leaguePhaseStandings(t)`: todos los equipos, sólo con las fechas de la fase liga, con posición, tramo, empates sin resolver (`calculateStandingsWithResolution`), partidos jugados, programados y esperados, y `final` (calendario completo y jugado; si no, la tabla es provisional). Sin `leaguePhase`, `undefined`.
  - Respaldo v7: `tournament-archive.ts` exporta el campo; la validación de integridad rechaza uno inválido sin importación parcial.
  - Datos de prueba: `test-utils/uefa-league-phase-fixtures.ts` (`uefaLeaguePhaseTournament({ playedMatchdays, publishedMatchdays })`: 36 equipos ficticios, 8 fechas de 18 partidos, calendario circular, no el del sorteo real). Las pruebas están en `application/services/league-phase.test.ts`, porque las de `domain` no pueden importar `test-utils`.
- Desempates (Art. 18): criterios nuevos `awayWins`, `opponentsPoints`, `opponentsGoalDifference`, `opponentsGoalsFor` y `disciplinaryPoints`; `awayGoals` ya existe. La Champions entra en la lista de `getEffectiveTieBreakers` (hoy descarta `awayGoals` y las tarjetas salvo en Copa de la Liga y Brasil). Preset en `competition-rules` con fuente del Art. 18 y desempates verificados.
- `disciplinaryPoints` (criterio 9):
  - Necesita saber si una roja fue por doble amarilla: campo opcional `MatchEvent.redCardReason?: "second-yellow" | "direct"` (v7).
  - Conteo por jugador y partido: con una roja `second-yellow` valen 3 en total y no se suman sus amarillas de ese partido; roja directa sin amarillas = 3; amarillas sueltas = 1 cada una.
  - Amarilla + roja directa en el mismo partido: el Art. 18 no lo dice. Si ese caso afecta a un empate, el empate queda sin resolver.
  - Una roja sin `redCardReason`, partidos sin eventos completos (`eventsCoverage !== "complete"`) o tarjetas al cuerpo técnico no verificadas: el empate queda sin resolver (mismo patrón que las tarjetas de Copa de la Liga).
- Criterio 10 (coeficiente): fuera de alcance. Si un empate llega ahí, queda sin resolver y se cierra con una resolución oficial (`record-official-resolution`).
- Hecho (tarea 3):
  - `domain/services/uefa-champions-rules.ts`: `isUefaChampionsLeague(t)` (por `competitionId`, o el id sin el sufijo de temporada, igual a `uefa-champions-league`, desde la temporada 2026), `UEFA_CHAMPIONS_TIE_BREAKERS` (criterios 1 a 9 en orden) y `fixtureDisciplinaryPoints` (conteo por persona y partido, con `playerId` o el nombre).
  - `TieBreaker` suma `awayWins`, `opponentsPoints`, `opponentsGoalDifference`, `opponentsGoalsFor` y `disciplinaryPoints`. Son criterios «de reglamento» (`regulationOnlyTieBreakers`, junto con `awayGoals`, las tarjetas y la numeración): no aparecen entre los configurables del formulario y `getEffectiveTieBreakers` los omite salvo en Copa de la Liga 2026, Brasil y la Champions.
  - Criterios 6 a 8: suma de puntos, diferencia o goles a favor de los rivales enfrentados en partidos con resultado válido, según la tabla de esos mismos partidos (la de `leaguePhaseStandings` sólo mira la fase liga). Mientras se juega, cuentan los rivales ya enfrentados.
  - Criterio 9: sólo con `eventsCoverage: "complete"` en todos los partidos válidos de los empatados; si falta uno, el empate queda pendiente y dice cuántos partidos faltan (como en Copa de la Liga). Amarilla + roja directa a la misma persona vale 3 o 4, y una roja sin `redCardReason` a quien tiene amarilla también (3 si fue por doble amarilla); se calcula el mínimo y el máximo de cada equipo y el empate sólo se resuelve si ninguna pareja depende de esa duda. Una roja sin motivo y sin amarillas vale 3 de cualquier forma. «Eventos completos» incluye las tarjetas al cuerpo técnico, que se registran como eventos con el nombre de la persona.
  - Criterio 10: el empate queda como `configured-criteria`, con el aviso «El coeficiente de club (criterio 10) no se calcula: el orden queda pendiente de la decisión oficial.». Todavía no hay un alcance de `OfficialResolution` para cerrarlo; agregarlo es trabajo de una tarea posterior (junto con el cuadro, tarea 5 o 6).
  - Mientras se juega, la tabla usa los mismos nueve criterios (no se corta en el 5 ni se ordena alfabéticamente) y `leaguePhaseStandings` la marca como provisional (`final: false`). Un empate que sigue abierto se marca pendiente; sus filas se muestran por nombre sólo para presentarlas, como en el resto de la aplicación.
  - Preset `uefa-champions-league-2026-27` en `competition-rules`: desempates verificados (Art. 18) y tramos provisionales (el cuadro todavía no se calcula), con las URL del Art. 18 y del Anexo B.
  - `MatchEvent.redCardReason?: "second-yellow" | "direct"` (v7, opcional, sólo en `red-card`): lo validan `tournament-archive.ts`, `validateFixtureDetails` y el guardián de localStorage.
  - Pruebas: `domain/services/uefa-champions-tie-breakers.test.ts` (un caso por criterio, tarjetas incompletas, amarilla + roja directa, roja sin motivo, coeficiente, tabla provisional y otras competiciones), `competition-rules.test.ts`, `tournament-archive.test.ts` y `match-details.test.ts`.

## 2) Cuadro de eliminatorias

- La progresión arma el cuadro con la tabla final de la fase liga, el sorteo registrado y el Anexo B (tabla de arriba).
- El sorteo se guarda en un campo opcional `Tournament.knockoutDraw` (v7, `schemaVersion: 1`): las 12 decisiones (por bloque, qué miembro de cada par va al lado plateado) y su origen:
  1. `official-import`: deducido de los cruces que publica ESPN. Los partidos `official-import` nunca se reescriben; si contradicen el sorteo registrado, se muestra un aviso.
  2. `documented` (con URL https, como `StageDrawRecord`) o `manual`: lo ingresa el usuario; core valida que respete el Art. 19 y el Anexo B.
  3. `generated`: si no hay nada, un sorteo reproducible con semilla, marcado como no oficial (igual que Libertadores hoy).
- Va en el torneo y no sólo en el evento `stage-draw-confirmed` porque la progresión es una función pura del torneo y necesita las posiciones del cuadro, no sólo los pares. El cambio queda auditado con `saveWithActivity`.
- Resoluciones: vueltas con `aggregate-then-extra-time-then-penalties` y final con `extra-time-then-penalties` (ambas existen). `isStageDrawRecord` no acepta la primera: ampliarlo si se reutiliza ese registro.
- Localía: la que indica el Anexo B (ver arriba); el ganador hereda la posición del eliminado (19.04).

## 3) Temporada 2026/27

- Se mantiene `season: 2026` (año de inicio, igual que el `season.year` de ESPN) y se agrega `seasonEndYear?: 2027` (v7, opcional; debe ser `season + 1`). Hay que sumarlo a la exportación y a la validación de `tournament-archive.ts` (líneas ~339 y ~469). Sin el campo, el respaldo sigue siendo válido: v7 no sube.
- `formatSeasonLabel(t)` en core devuelve «2026/27» o «2026». Reemplaza los `tournament.season ?? "Sin año"` de la interfaz (`champion-card`, `club-affiliation-summary`, `club-associations-manager`, `club-history-panel`, `calendar-programming-center`, `activity-history`…).
- Hecho (tarea 1): `domain/services/season-label.ts` con `formatSeasonLabel(t, missing = "Sin año")` y `seasonEndYearIssue`, que usa `validateTournamentIntegrity` («el año de cierre debe ser el siguiente al de inicio» / «exige el año de inicio»). `tournament-archive.ts` exporta el campo y rechaza un `seasonEndYear` distinto de `season + 1`; el guardián de localStorage aplica la misma regla. En la web, todos los `<torneo>.season ?? "<texto>"` que se muestran usan `formatSeasonLabel`, con el mismo texto de reserva de cada pantalla (no cambia ningún texto visible de los torneos actuales). Quedan sin tocar los valores que no son etiquetas (filtros de H2H y del historial, `continental-qualification-panel`) y los `{t.season}` sin reserva: se revisan en la tarea 10. El GraphQL no cambia: el documento completo viaja en `Tournament.document`.
- Id del torneo: `uefa-champions-league-2026-27`.
- Revisar: `app.tsx:2032` muestra la preparación de temporada con `season > 2026` (no salta con 2026/27, sí con 2027/28); en `draw-and-bracket.ts`, la regla `competitionIdentity(t).startsWith("conmebol-")` debe incluir también la Champions.

## 4) Importador ESPN

Se reutiliza de `espn-continental-cup-source.ts`: `espn-match-schedule`, `espn-match-status`, la lectura de cada partido (`parseEvent`: equipos, localía, marcadores, descarte de «TBD», `leg`) y la agrupación en fechas (`groupStageMatches`), validando además que salgan exactamente 8 fechas de 18 partidos.

Es nuevo:

- `OfficialLeagueId` `"uefa-champions-league"`; `seasonEndYear` y `leaguePhase` opcionales en `OfficialLeagueSeason`.
- Dos pedidos (`dates=2026` y `dates=2027`) filtrados por `season.year === 2026`; si falla uno, error (nunca una importación parcial).
- Separar la prórroga con `details`: extraer a `espn-extra-time.ts` y compartirlo con el importador sudamericano.
- Penales en la final, fases y resoluciones de UEFA, `team.id` de ESPN como id externo.
- Tarjetas: el scoreboard no distingue la doble amarilla. Por defecto el importador no pide los 144 `summary` y los partidos quedan sin eventos completos (el criterio 9 queda sin resolver). Pedir los `summary` (para `redCardReason`) es una decisión de la tarea 8: 144 pedidos de ≈ 40 KB.
- Muestras recortadas en `apps/web/src/test-utils/fixtures/live/` (la respuesta de 2026 pesa 2,1 MB), entrada en `verify:live` y en `load-official-league-source.ts`.

## 5) Interfaz

- Paso 1 del asistente: tarjeta «Europa» (mejor que «UEFA», que es una sigla). `homeImportOptions` en `copy.ts`, `CountryId: "europa"` en `import-official-tournament.tsx` y la competencia «Champions League 2026/27» («Fase liga de 36 equipos y eliminatorias»).
- Todos los textos nuevos en `copy.ts`: tarjeta, descripción, zonas de la tabla («Octavos», «Play-off», «Eliminado»), nombres de fases y el panel del sorteo.
- `createWizardCopy.importText` dice «de la temporada 2026»: cambiarlo y actualizar las pruebas que lo usan (avisar, regla 6).
- Tabla: una sola tabla de 36 equipos con sus tres zonas y la marca de provisional.
- Partidos: panel «Cuadro de eliminatorias» para registrar o revisar el sorteo, con una sola acción primaria, teclado y 360 px. El detalle del Art. 19 va en «Más información». Sin logos ni imagen de marca.

## 6) Fuera de alcance

Europa League, Conference League, rondas previas y coeficientes (incluido el criterio 10); crear una Champions desde cero con un sorteo propio de la fase liga; operaciones GraphQL nuevas (la web con sesión envía los cambios con `commitLibraryChanges`); logos o imagen de marca.

## 7) Tareas

Cada tarea cierra con `npm run lint` y las pruebas indicadas («Pruebas por alcance» de `CLAUDE.md`). Las que tocan entidades, tablas o desempates corren la suite completa; las de interfaz, `npm test -w @cancha/web` completo y e2e en `chromium-desktop` y `chromium-mobile`.

| # | Tarea | Pruebas | Estado |
| --- | --- | --- | --- |
| 0 | Leer el Anexo B y comprobar cómo publica ESPN la doble amarilla; dejarlo aquí | — | Hecha (4-12-2026) |
| 1 | Core: `seasonEndYear`, `formatSeasonLabel`, ida y vuelta en el respaldo v7 | `tournament-archive`, `tournament-integrity`, `season-label`; suite completa | Hecha (9-12-2026) |
| 2 | Core: `leaguePhase`, `validateLeaguePhaseSchedule`, `leaguePhaseStandings`; fixtures en `test-utils/uefa-league-phase-fixtures.ts` (36 equipos, 144 partidos) | `league-phase*`, `tournament-integrity`; suite completa | Hecha (9-12-2026) |
| 3 | Core: los cinco desempates nuevos, `MatchEvent.redCardReason`, preset en `competition-rules`, lista de `getEffectiveTieBreakers`. Un caso por criterio, tarjetas incompletas y amarilla + roja directa | `standings`, `competition-rules`, `tournament-archive`; suite completa | Hecha (9-12-2026) |
| 4 | Core: entidad `knockoutDraw` (12 decisiones), validación con el Art. 19 y el Anexo B, respaldo v7 | `knockout-draw`, `tournament-archive` | Pendiente |
| 5 | Core: progresión play-off → octavos → cuartos → semifinales → final con el Anexo B, localía, prórroga, sin reescribir partidos importados; simulación de la temporada completa | `uefa-champions-progression`, `simulate-championship`, `match-simulator` | Pendiente |
| 6 | Caso de uso `record-knockout-draw` con `saveWithActivity` y la acción nueva en `isActivityEvent` | `record-knockout-draw`, `activity-event`, `library-changes` | Pendiente |
| 7 | Web: extraer las funciones comunes de ESPN (incluida la prórroga) sin cambiar el comportamiento | `espn-continental-cup-source`, `espn-south-american-league-source`, `live-provider-samples` | Pendiente |
| 8 | Web: `EspnUefaChampionsSource`, muestras, `verify:live`; decidir si se piden los `summary` para las tarjetas | `espn-uefa-champions-source`, `load-official-league-source`, `live-provider-samples` | Pendiente |
| 9 | Interfaz: tarjeta «Europa», textos en `copy.ts` y flujo de importación | `npm test -w @cancha/web` + e2e | Pendiente |
| 10 | Interfaz: tabla con zonas y etiqueta de temporada | ídem + `accessibility.e2e` | Pendiente |
| 11 | Interfaz: panel «Cuadro de eliminatorias» | ídem | Pendiente |
| 12 | Documentación: README, este documento, `CLAUDE.md`, `CHANGELOG.md`, `docs/live-importers-verification.md` | lint | Pendiente |

## Fuentes

- [Art. 18, igualdad de puntos en la fase liga](https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-18-Equality-of-points-league-phase-Online)
- [Art. 19, sorteo de las eliminatorias](https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-19-Draw-system-knockout-phase-Online)
- [Art. 20, sistema de partidos de las eliminatorias](https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-20-Match-system-knockout-phase-Online)
- [Art. 21, prórroga y penales](https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-21-Knockout-system-extra-time-and-penalty-shoot-outs-Online)
- [Anexo B, sistema de competición](https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Annex-B-UEFA-Champions-League-Competition-System-Online) (el cuadro es una imagen)
- [Wikipedia, fase liga 2026–27](https://en.wikipedia.org/wiki/2026%E2%80%9327_UEFA_Champions_League_league_phase) (secundaria; sólo para el matiz de los desempates a mitad de la fase)
- ESPN: `https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard?dates=2026&limit=1000`, `…?dates=2027&limit=1000` y `…/summary?event=401915411`
