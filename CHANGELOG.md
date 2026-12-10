# Changelog

## [Sin publicar]

### v1.3 (UEFA Champions League), tarea 1

- Las temporadas que cruzan el año (2026/27) guardan el año de cierre en `seasonEndYear`, opcional y siempre igual al año de inicio + 1. Es un campo opcional de v7: los respaldos anteriores se siguen abriendo igual y uno con un año de cierre incoherente se rechaza sin importación parcial.
- La interfaz muestra la temporada con una sola función de core (`formatSeasonLabel`): «2026/27» o «2026». Los textos de los torneos actuales no cambian.

### v1.3 (UEFA Champions League), tarea 2

- Las copas por etapas pueden declarar una fase liga (`leaguePhase`, campo opcional de v7): nombre de la fase, partidos por equipo, partidos de local y tramos de la tabla (en la Champions, 1.º a 8.º a octavos, 9.º a 24.º al play-off y del 25.º en adelante eliminados).
- La validación de integridad revisa su calendario: como máximo 8 partidos y 4 de local por equipo, sin cruces repetidos y, con la importación completa, exactamente 144 partidos con 36 equipos.
- Nueva proyección de core `leaguePhaseStandings`: la tabla de la fase liga con sólo sus fechas, el tramo de cada puesto y si todavía es provisional.

## [1.2.1] - 2026-12-08

Versión de corrección sobre la v1.2.0. Un empate sin resolver ya no bloquea todo el cierre, la Série A importada en una fase tiene tabla final, Argentina recibe sus cupos 2027 aunque falten los promedios, la clasificación internacional del cierre sigue las fichas de cupos 2027 y las reglas guardadas desactualizadas se ponen al día desde «Actualizar con resultados oficiales». El formato de los respaldos sigue siendo JSON v7: lo nuevo es la resolución documentada de los descensos de la Liga Profesional, un campo opcional, así que los respaldos y bibliotecas anteriores se abren sin migrar nada.

### Corregido: un empate sin resolver ya no bloquea todo el cierre

- Un empate que los criterios no separan (por ejemplo, por falta de tarjetas) bloquea sólo las decisiones cuyo límite cruza: título, cupos o descenso. Si no cruza ninguno, queda como orden provisional y el campeón, los descensos y la confirmación siguen disponibles. Caso real: Grêmio y Mirassol (15.º–16.º) en la Série A 2026.
- La Série A importada de ESPN (una sola fase de 38 fechas) se reconoce como liga a dos ruedas: tiene campeón, tabla final y descensos calculados.
- La ficha de la Série A 2026 queda verificada en cupos y descenso (REC arts. 6.º, 7.º y 8.º), con las plazas base del REC (1.º–4.º, 5.º, 6.º–11.º y 17.º–20.º). Las bibliotecas locales con la ficha anterior la actualizan al abrirse.
- Cupos 2027: una liga 2026 con la tabla final calculada y sin bloqueos deportivos, a la que sólo le falta acreditar el cierre (como la cobertura de ESPN), da cupos «Provisional» con el motivo en vez de «Por definir». Un bloqueo deportivo real los sigue dejando «Por definir». «Preparar siguiente edición» sigue exigiendo el cierre confirmado.
- El aviso «Orden provisional» dice cuántos partidos faltan; la lista (local–visita y fecha) queda en «Más información», sin identificadores técnicos.

### Corregido: la Libertadores 2027 ya no deja a Argentina entera «Por definir» sin promedios

- Sin los promedios 2024–2025, «Preparar Libertadores 2027» asigna igual Argentina 1 y 2 (campeones del Apertura y el Clausura) y 3 (Copa Argentina), como «Provisional» hasta conocer los descensos (art. 28.2.1). Argentina 4–6 y la Sudamericana quedan «Por definir» y dicen exactamente qué temporadas faltan.
- En «Cerrar temporada», la Liga Profesional ofrece «Descensos oficiales <año>»: se registran los dos descendidos con el documento de la AFA o la LPF (resolución documentada, campo opcional de v7). Con ese registro se reparten todos los cupos argentinos.
- Un empate sin resolver en una tabla de origen (Tabla General, Série A, Liga de Primera) deja «Por definir» sólo los cupos que puede cambiar, no todo el país.

### Corregido: la clasificación internacional usa las fichas de cupos 2027

- La clasificación internacional de «Cerrar temporada» (y de las decisiones deportivas, el archivo y la planificación) usa las fichas de cupos 2027: la Série A ya no muestra 5.º–6.º a la fase previa y 7.º–12.º a la Sudamericana, sino lo que dice el REC.
- Las franjas viejas guardadas en torneos de la biblioteca con sesión se actualizan desde «Actualizar con resultados oficiales» (ver más abajo, T66).

### Nuevo: actualizar reglas viejas desde «Actualizar con resultados oficiales» (T66)

- La vista previa compara las reglas guardadas con la ficha vigente: desempates, puntos, zonas de la tabla, verificación del reglamento y sus notas. Si difieren, muestra «Reglas desactualizadas» con el antes y el después y ofrece actualizarlas sin cambiar ningún resultado («Actualizar reglas», o la casilla «Actualizar también las reglas a la ficha vigente» si además hay cambios de partidos). Funciona con y sin sesión.
- El diálogo de confirmación nombra lo que deberá revisarse: el cierre confirmado, las ediciones continentales y copas nacionales preparadas desde ese torneo y, si la tabla cambia, los participantes de la temporada siguiente. Nada de eso se modifica: queda marcado como desactualizado (el cierre y las ediciones por su huella; la temporada siguiente por el historial, con un aviso en «Calendario y reglamento» y «Dependencia desactualizada» en la planificación).
- Un evento `tournament-imported` (`mode: "official-refresh"`) registra el cambio en `after.rulesUpdated`; no hay acción ni campo nuevo en el respaldo v7. Si no se aceptan, las reglas guardadas (incluidas las zonas) se conservan.

### Corregido: rutas

- `/torneos/` (con barra final) muestra la biblioteca como `/torneos`; la barra final se quita de cualquier ruta.
- Un enlace directo a un torneo lo abre desde el primer cuadro: ya no aparece un instante el encabezado del torneo activo.

### Para desarrolladores

- La prueba de la tanda de penales de `app-fixture-resolution.test.tsx` ya no falla de forma intermitente: vuelve a consultar la fila del partido en cada uso (la apertura del torneo puede montarla de nuevo) y repite cada valor hasta que queda en el campo.

## [1.2.0] - 2026-12-08

Versión deportiva y de operación. Llega la temporada siguiente para Argentina y Brasil, se reparten los cupos de Libertadores y Sudamericana 2027, los torneos importados se actualizan con los resultados oficiales y la web desplegada tolera mejor el servidor dormido y las fuentes lentas. El formato de los respaldos sigue siendo JSON v7: lo nuevo son campos opcionales (`Team.continentalSlot`, `sourceSupplement` del partido y un valor más de la resolución de la vuelta), así que los respaldos y bibliotecas anteriores se abren sin migrar nada.

La UEFA Champions League 2026/27 no forma parte de esta versión: su plan está en [docs/uefa-champions-league.md](docs/uefa-champions-league.md) y será la v1.3.

### Preparar la Sudamericana 2027

- «Cerrar temporada» ofrece también «Preparar Sudamericana 2027», con el mismo cálculo y la misma sección que la Libertadores: revisión sin escribir, creación de la edición, cupos «Por definir» asignables a mano y el perdedor del partido por Chile 4. El partido se registra desde cualquiera de las dos copas; si una edición se prepara después del partido, lleva su registro y una corrección actualiza ambas.

### Descargar la tabla como imagen

- En «Tabla», «Descargar imagen» guarda un PNG de la tabla elegida (zona, Apertura/Clausura, tabla anual o cada grupo continental) con posición, club, PJ, DIF, PTS, los colores de zona, el nombre del torneo y la fecha. Usa los colores del tema activo (claro u oscuro) y no agrega dependencias.

### Cupos 2027 de Libertadores y Sudamericana (núcleo)

- Nueva ficha de cupos 2027 con las reglas leídas en los reglamentos oficiales: bases ANFP 2026 (arts. 85–87), reglamento LPF 2026 (arts. 24, 27 y 28) y REC Série A 2026 (arts. 6.º y 7.º). Cada regla indica si está verificada, si es provisional (sólo prensa) o si queda por definir; la tabla está en `docs/continental-qualification.md`.
- El núcleo reparte los cupos de Chile, Argentina y Brasil a partir de las temporadas 2026 guardadas, con los corrimientos de cada reglamento (campeón que ya clasificó, mismo campeón de dos torneos, descendidos, campeones continentales). Los demás países y lo que los reglamentos no regulan quedan «Por definir».
- El núcleo prepara la edición desde el reparto: un participante por cupo, con los cupos sin club como «Por definir», sólo con ligas de cierre confirmado y aceptando cupos provisionales con advertencia. Los cupos «Por definir» se asignan a mano con nota y URL opcional, y el partido por Chile 4 se registra a mano (ganador a la Libertadores, perdedor a la Sudamericana). El cupo viaja en el respaldo v7 como campo opcional del equipo.
- En la web, «Cerrar temporada» ofrece «Preparar Libertadores 2027» al elegir una liga 2026 de origen: revisión con advertencias visibles, creación de la edición, asignación de cupos «Por definir» y registro del partido por Chile 4. Los cupos sin club se muestran con su etiqueta completa («Campeón de la Libertadores 2026 · Por definir») en la tabla, el sorteo y el detalle; el nombre interno del marcador es corto y nunca se corta con «…».

### Actualizar con resultados oficiales

- Un torneo importado (Primera, Série B, Copa Argentina…) ya no queda congelado al día de la importación: **Herramientas → Actualizar con resultados oficiales** vuelve a consultar su fuente y muestra, sin escribir nada, los partidos nuevos, los resultados oficiales nuevos, las reprogramaciones y los resultados simulados o editados que no coinciden con el oficial.
- Al aplicar, los resultados propios en conflicto se conservan salvo que se elija «Reemplazar por los oficiales»; el aviso indica en cuántos partidos se borran sus goleadores y eventos. Si la fuente publica rondas que sólo encajan con la tabla oficial (playoffs de la Série B), hay que reemplazarlos para aplicar.
- Funciona con y sin cuenta, y reutiliza la importación «Actualizar y conservar marcadores»: correcciones documentadas y partidos importados se tratan igual. Si la fuente falla o el torneo cambió desde la revisión, no se escribe nada.

### Liga Profesional 2027: 30 fechas sin zonas, clásicos y playoffs

- La Liga Profesional del año siguiente se crea con el formato aprobado por la LPF el 29-10-2026: 30 clubes sin zonas, Apertura y Clausura de 15 fechas, el clásico repetido con la localía invertida y playoffs de los 16 mejores de cada torneo (1.º–16.º, 2.º–15.º…). Como aún no hay reglamento 2027, la tabla y el cuadro muestran «Datos no oficiales» y usan el reglamento 2026 como base.
- Los clásicos se sugieren a partir de 2026 (cada ascendido toma el lugar del descendido) y se pueden editar en «Ascensos y descensos». Si falta uno o se repite un club, la app pide corregirlo.
- 2028 se planifica con sólo la Liga Profesional y los 2 ascendidos escritos; repite el fixture de 2027 con la localía invertida.
- El Reglamento LPF 2026 queda registrado como fuente, con los desempates de zona del art. 10. Los cuartos y semifinales de los playoffs 2026 siguen ahora el cuadro del reglamento (C1 = P1–P8… y semifinales C1–C4 y C2–C3), en cancha del mejor ubicado.
- Descensos, Campeón de Liga y tabla general reconocen la Liga Profesional por competición y fase, no por el año 2026.
- Série B 2026: revisado su art. 12; el enfrentamiento directo ya usa el resultado sumado de ida y vuelta, así que no cambia.

### Série A 2027 y ciclo de temporadas por país

- La Série A del año siguiente se crea con un calendario local de 38 fechas listo para simular, los desempates del reglamento 2026 y un formato marcado como provisional (20 clubes, 4 descensos) hasta que la CBF publique el de 2027.
- Si la Série B no está importada, se puede planificar sólo la Série A escribiendo los 4 clubes que ascienden, como con Segunda en Chile.
- El reglamento oficial de la Série A 2026 (CBF, 15-12-2025) queda registrado como fuente. Su desempate por enfrentamiento directo ahora compara primero los puntos de ida y vuelta y después la diferencia de goles, y no se usa cuando empatan más de dos clubes (art. 15).
- Chile, Argentina y Brasil comparten la misma creación de temporadas, con una ficha por país. Chile no cambia.

### Web en producción: archivos públicos, página no encontrada, cabeceras y fuentes

- `/robots.txt`, `/sitemap.xml` y `/favicon.ico` son archivos reales (antes devolvían la página de la aplicación). Nuevo ícono de la web.
- Una dirección que no existe muestra «Página no encontrada» con un enlace al inicio, y Vercel responde 404 en vez de 200.
- Cabeceras de seguridad en Vercel: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` y una política de contenido que sólo admite el mismo origen y la API de ESPN.
- Las fuentes Inter y Barlow Condensed se sirven desde la propia web, precargadas y con `font-display: swap`: la página ya no espera a Google Fonts para mostrarse.

### Revisión de producción del 4 de diciembre: playoffs de ascenso de Primera Nacional y Série B

- La Série B y la Primera Nacional vuelven a importarse con sus fases de ascenso publicadas por ESPN: playoffs de la Série B, final por el primer ascenso y Reducido (primera fase, cuartos, semifinales y, cuando se publique, la final). Cada partido publicado se comprueba contra los cruces que fija el reglamento 2026 a partir de la tabla; si no coincide, no se importa nada y el mensaje explica qué falta.
- Dos partidos que ESPN muestra sin terminar se completan con las resoluciones del Tribunal de Disciplina de la AFA (boletines 6930 y 6977), como correcciones documentadas de la fuente: Güemes 1–3 Tristán Suárez y Deportivo Madryn 3–1 Deportivo Maipú.
- Los errores de importación ya no muestran identificadores técnicos en inglés: el mensaje es legible y el detalle queda en «Más información».

### Revisión de producción del 3 de diciembre

- Primera B 2026: los partidos y resultados importados ya no se reescriben. Antes, simular la definición del título con victoria de San Luis reemplazaba la semifinal oficial «Recoleta 2–3 San Luis» por un partido inventado. Ahora la semifinal publicada indica quién ganó la definición (Cobreloa), la simulación respeta ese resultado y lo avisa, y un resultado manual que la contradiga se rechaza.
- La definición real (Cobreloa 0–0 San Luis, 5–4 en penales, 21-11-2026) se agrega al importar como corrección documentada de la fuente, con enlace a la nota oficial. Nuevo campo opcional `sourceSupplement` del partido en el respaldo JSON v7.
- «Resumen» muestra la tabla de la fase regular durante la definición del título y la Liguilla (también en la Série B). La Primera Nacional, con dos zonas, sigue usando su propio panel.
- La biblioteca ya no marca como «Indeterminado» una temporada terminada con campeón: el estado sale del resultado deportivo, y la verificación de las reglas se indica junto al campeón. En la Liga de Ascenso, un desempate de descenso pendiente ya no oculta al campeón.
- Planificación de temporadas: sin identificadores internos a la vista, estados traducidos y la división de ascenso chilena llamada «Primera B».
- En la fila del partido, si el empate exige prórroga o penales, sus campos aparecen junto a «Guardar» con un aviso.

### Primera B 2026: Liguilla completa hasta el ascenso

- La final de la Liguilla de Ascenso se decide como dicen las bases de Primera B 2026 (art. 85 e): global, prórroga y, si persiste el empate, penales. Antes, «simular todo» podía terminar sin club ascendido o con penales que no correspondían. Nueva resolución de vuelta `aggregate-then-extra-time-then-penalties`: es un valor más de un campo opcional que ya existía en el respaldo JSON v7.
- Una final guardada con la regla anterior se sigue abriendo en el navegador, en la cuenta y desde un respaldo: conserva su marcador, queda sin ganador y se puede volver a simular.
- La importación de Primera B volvió a funcionar con las semifinales publicadas por Campeonato Chileno, y conserva sus partidos oficiales mientras falta registrar la definición del título, que la fuente no publica.
- La definición del título publicada se reconoce sin importar qué club figure como local.

### Partidos en el celular

- A 375 × 812 el primer partido de «Partidos» se ve sin desplazarse: en pantallas de hasta 560 px las herramientas de la vista se agrupan en el desplegable «Herramientas», la descripción del formato pasa a «Más información» y el aviso de guardado se muestra como aviso breve.
- La cabecera ya no se desborda a 360 px cuando el sistema usa fuentes más anchas.

### Servidor dormido y fuentes oficiales más tolerantes

- La API gratuita de Render se duerme tras un rato sin uso y tarda cerca de un minuto en despertar. La web ahora espera y reintenta (hasta 90 s) en vez de fallar al primer intento, y muestra «Despertando el servidor, puede tardar hasta un minuto…». Los cambios que todavía no llegaron al servidor se reintentan sin riesgo de duplicarse.
- El proxy de fuentes oficiales reintenta con espera creciente ante bloqueos temporales (403, 429), errores 5xx y caídas de red, y si la fuente sigue sin responder entrega la última copia válida de hasta un día antes (`OFFICIAL_SOURCE_RETRY_DELAYS_MS` y `OFFICIAL_SOURCE_STALE_IF_ERROR_SECONDS`, documentadas en `docs/official-source-proxy.md`).

### Auditoría de calidad y CI

- Pruebas inestables corregidas: varios recorridos de la web esperaban paneles diferidos o avisos sin `findBy*`, y la prueba GraphQL de «simular campeonato» usaba azar real y a veces terminaba con el primer puesto empatado («Indeterminado»); ahora usa una semilla fija. Detalle en `docs/vitest-stability-audit.md`.
- El CI agrega el e2e con sesión (web y API reales sobre MongoDB en memoria) en los PR a `main` y en `production`, reintenta las dependencias del sistema de Chromium cuando fallan los espejos de Ubuntu, limita el JS inicial de la web (`npm run check:bundle`, línea base + 10 %) y mide la cobertura de core con umbrales por carpeta (`npm run test:coverage -w @cancha/core`).
- Dependabot abre actualizaciones semanales de npm y GitHub Actions, con las dependencias que deben moverse juntas en grupos propios; cómo revisarlas en `docs/dependency-updates.md`.

### Para desarrolladores

- Todos los paquetes del monorepo pasan a la versión 1.2.0; `GET /health` la informa en `app.version`.
- Capturas del README regeneradas con `npm run screenshots`.

## [1.1.0] - 2026-11-30

Versión de experiencia de usuario. Las reglas deportivas, el formato de los respaldos (JSON v7), los datos guardados en el navegador y la cuenta no cambian: se puede actualizar sin migrar nada.

Esta versión se ordenó según lo que probablemente diría alguien al usar Cancha por primera vez o desde el teléfono.

### «Entré y no sabía por dónde empezar»

- **Nuevo inicio** con bienvenida y tres caminos claros: importar un torneo oficial, crear uno desde cero o «Probar con un ejemplo» (una liga ficticia de 8 equipos con 4 fechas ya jugadas).
- Si ya tienes torneos, el inicio muestra «Continuar con…» el último que usaste y tu biblioteca. Recargar la página ya no abre un torneo por sorpresa.

### «Crear un torneo tenía demasiadas opciones juntas»

- **Asistente de 4 pasos** con indicador de progreso: cómo empezar (por país o desde cero), equipos, formato y desempates, y revisar antes de crear.
- Se puede pegar una lista de equipos de una vez.
- Los valores por defecto se explican y se pueden restaurar con «Volver a los valores por defecto». Lo escrito se conserva al volver atrás o salir del asistente.

### «Abro un torneo y veo demasiada información»

- **«Resumen»** es la nueva vista inicial de cada torneo: datos básicos, próximo paso, avance, tabla compacta, últimos resultados y próximos partidos.
- La navegación del torneo se reorganizó en secciones (Resumen, Partidos, Tabla, Estadísticas, Herramientas…) con su propia dirección, así que se puede volver atrás con el navegador o guardar un enlace.
- Las herramientas avanzadas se agrupan en «Herramientas»; los indicadores técnicos y las incidencias de fuentes externas pasaron a «Diagnóstico de datos».
- Desde el cierre de temporada y el archivo histórico, «Volver» lleva a donde estabas.

### «No entiendo algunas palabras»

- Textos en español simple, sin jerga interna. Los detalles técnicos quedan dentro de desplegables «Más información».
- Los nombres de herramientas y del origen de los datos son los mismos en todas las pantallas.

### «¿Se guardó? ¿Pasó algo?»

- Avisos breves al simular, guardar, importar, restaurar y eliminar; los de éxito se cierran solos y los de error quedan visibles hasta que los cierres.
- Esqueletos de carga en tablas y listas, y estados vacíos que sugieren la siguiente acción.
- Se pide confirmación sólo para lo que no se puede deshacer: eliminar un torneo o reemplazar resultados ya cargados.
- Un único diálogo para simular partidos, fechas o la temporada.

### «En el celular no se lee bien»

- Pantallas revisadas a 360 px de ancho: filas de partidos legibles, pestañas del torneo en una grilla de 3 × 2 sin desplazamiento horizontal y hoja de detalle del partido a pantalla completa.
- En la tabla móvil, el equipo y los puntos quedan fijos al desplazarse; la leyenda de zonas y los avisos de desempate se pueden plegar.
- Estadísticas más simples, con lo importante primero.

### «Prefiero el modo claro» y accesibilidad

- Selector de **Tema** (Sistema, Claro u Oscuro) en la cabecera; la elección se recuerda en el navegador y no viaja en los respaldos.
- Un título principal por pantalla, una sola acción principal, tres niveles de botón y foco visible también sobre fondos verdes.
- Auditoría automática con axe (WCAG 2.1 A y AA) en escritorio y 360 px, en tema claro y oscuro, como parte de las pruebas E2E.

### Para desarrolladores

- Nueva función de core `createSampleTournament` (liga de ejemplo); sin cambios en reglas deportivas.
- Textos compartidos en `apps/web/src/presentation/copy.ts` y guía visual en `docs/design-system.md`.
- `npm run screenshots` regenera las capturas del README (`docs/screenshots/`).
- Todos los paquetes del monorepo pasan a la versión 1.1.0.

## [1.0.0] - 2026-11-25

Primera versión estable de Cancha. El producto pasó de crear ligas locales a cubrir la preparación, simulación, archivo y conservación de temporadas de fútbol, con reglas transparentes y persistencia opcional en cuenta.

### Fases 1–10

1. **Campeonatos configurables:** crear ligas con participantes, ruedas, calendario y criterios de desempate.
2. **Simulación y progresión deportiva:** registrar resultados, simular partidos, fechas y temporadas, consultar tablas y estadísticas, y avanzar copas y divisiones.
3. **Núcleo y API:** separar las reglas deportivas en `@cancha/core`; exponer operaciones por GraphQL y persistir cambios del servidor con MongoDB y control de concurrencia.
4. **Cuentas y aislamiento:** añadir registro e inicio de sesión, sesiones seguras, bibliotecas por usuario, respaldos y controles de versión en el servidor.
5. **Biblioteca con sesión y universos:** sincronizar la biblioteca de la cuenta con el cliente y organizar temporadas independientes en universos deportivos.
6. **Fuentes oficiales:** unificar las consultas sin CORS mediante un proxy cerrado reutilizado en producción y desarrollo.
7. **Centros deportivos:** incorporar importación y planificación de temporadas, sorteos y cruces, decisiones, cierres, archivo histórico, historial, palmarés y análisis de clubes.
8. **Entrega y operación:** añadir CI, compilación de la API, despliegue documentado y controles de configuración para Vercel, Render y MongoDB Atlas.
9. **Diseño visual:** establecer «Estadio nocturno», temas claro y oscuro, tokens compartidos y ajustes de accesibilidad y pantallas pequeñas.
10. **Revisión de producto:** corregir recorridos de producción, reforzar integridad, trazabilidad y avisos cuando los datos o reglas no permiten afirmar una clasificación oficial.

### Esta hoja: puntos de guardado y escrituras entre pestañas

- Guardar y administrar puntos manuales con una copia completa de la biblioteca en IndexedDB; revisar el alcance antes de confirmar y verificar SHA-256, formato, cantidades y diferencias.
- Descargar, comparar, renombrar, eliminar y restaurar puntos. La restauración vuelve a validar la biblioteca y descarta borradores de edición que ya no correspondan.
- Coordinar escrituras deportivas entre pestañas con Web Locks, conservar borradores locales y avisar de cambios externos. Las confirmaciones obsoletas se invalidan para evitar sobrescribir una edición más reciente.
- Mantener separados los puntos locales, el respaldo JSON v7, la recuperación automática existente y los universos deportivos.

Más detalle: [puntos de guardado](docs/save-checkpoints.md), [coordinación entre pestañas](docs/cross-tab-write-coordination.md) y [README](README.md).
