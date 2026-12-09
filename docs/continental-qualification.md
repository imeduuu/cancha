# Clasificación internacional entre temporadas

## Auditoría de la implementación

La aplicación ya calcula cupos con `calculateInternationalQualifications`, utilizado por la tabla de posiciones. El servicio consume reglas explícitas de `competitionRules.internationalQualification`: posiciones, campeones de copas referidos por ID y corrimiento `next-eligible-position` únicamente cuando está configurado. Comprueba temporada de liga y copa, resultados, cobertura, verificación y empates irresueltos. No equipara clubes de competiciones diferentes por parecido de sus nombres.

Las franjas de `placementRules` son otra cosa: representan posiciones base con `classifyPosition`. Ahora se convierten en entradas posicionales provisionales para el mismo servicio internacional, que también conserva sus bloqueos por empate. No se inventan corrimientos ni derechos para el campeón de una franja.

Estado encontrado en los presets del código, sin convertirlo en una nueva verificación reglamentaria:

| Competición | Situación de los cupos |
| --- | --- |
| Primera argentina 2026 | Posiciones base y condiciones pendientes por campeones de Apertura, Clausura y Copa Argentina. Se consulta la tabla anual de fases regulares, sin sumar playoffs. |
| Série A 2026 | Ficha verificada (REC arts. 6.º, 7.º y 8.º): plazas base 1.º–4.º Libertadores, 5.º fase previa, 6.º–11.º Sudamericana y 17.º–20.º descenso. Los corrimientos por copa se calculan al preparar la edición; lo que el REC no precisa sigue provisional. |
| Primera chilena 2026 | Tabla pendiente y posiciones provisionales con condiciones de copa/Chile 4. |
| Copas nacionales y Copa de la Liga chilena | Un campeonato no otorga automáticamente un cupo: necesita referencia explícita en una regla de clasificación. |
| Segundas divisiones | No se agregan derechos internacionales que su configuración no contenga. |
| Libertadores y Sudamericana | Son destinos; no se usan como fuentes nacionales ni se heredan sus reglas a futuras ediciones. |

No había metadatos que asociaran automáticamente cada temporada nacional a una edición continental ni un registro persistente de procedencia de participantes. Se agregó esa relación documental sin modificar los presets deportivos.

## Fichas de cupos 2027 y reparto por país

`calculateInternationalQualifications` sigue sirviendo a la tabla de cada liga. Para una edición completa hay además una **ficha de cupos** por edición y un reparto por reglamento nacional:

- `domain/entities/continental-slot-regulation.ts`: tipo de la ficha. Cada cupo tiene vía, fase de entrada y evidencia (`verified` con el documento oficial y sus artículos, `provisional` con la nota de prensa o fuente secundaria). Lo que no tiene evidencia queda «Por definir».
- `domain/services/continental-slot-regulations.ts`: la ficha 2027 (temporada de clasificación 2026). Es la única registrada: no hay ficha 2028.
- `domain/services/continental-slot-allocation.ts`: el reparto puro, con un algoritmo por reglamento (`allocateChile`, `allocateArgentina`, `allocateBrasil`) y `allocateContinentalSlots` para la edición completa. Trabaja con claves de club opacas; los países sin reglamento registrado, los campeones vigentes desconocidos y lo que el reglamento no regula quedan «Por definir» (`pending`) con su motivo.
- `domain/services/knockout-rounds.ts`: campeón, subcampeón y ronda alcanzada por cada club de una copa eliminatoria (Copa Argentina, art. 27.8).
- `application/services/continental-slot-inputs.ts` (`projectContinentalSlots(edición, torneos)`): ubica en la biblioteca la temporada 2026 de cada competición por su identidad (`anfp-liga-primera`, `anfp-copa-de-la-liga`, `anfp-copa-chile`, `arg-liga-profesional`, `afa-copa-argentina`, `brasileirao-serie-a`, `cbf-copa-do-brasil`, `conmebol-libertadores`, `conmebol-sudamericana`) y arma las entradas. Sólo usa tablas completas y finales resueltas. Un empate sin resolver bloquea sólo los cupos que cambia: `scopeTies` vuelve a repartir con cada orden posible de los clubes empatados (todas las permutaciones hasta cinco clubes; con más, rotaciones y su inverso) y deja «Por definir» únicamente los cupos cuyo club difiere, con el empate como motivo («Série A 2026: empate sin resolver entre …, que define este cupo»). Un empate que no cambia ningún cupo queda como «orden provisional» en los motivos del país. El evaluador del cierre se inyecta (`requireClosure.evaluate`): este módulo no importa `season-closure`, que a su vez lee las fichas. Con `requireClosure`, una liga cuyo cierre no está confirmado pero sólo le falta la acreditación (nivel «calculado», sin bloqueos deportivos: p. ej. la cobertura `unknown` de ESPN) alimenta el reparto y sus cupos salen «Provisional» con el motivo («Série A 2026: cierre no acreditado (cobertura de ESPN sin verificar); sus cupos son provisionales.»). Con un bloqueo deportivo real, o con un escenario local que todavía puede confirmarse, quedan «Por definir». Vale igual para Chile, Argentina y Brasil. La identidad de un club entre torneos sale de `buildClubProfiles` (ids estables y `averageIdentity`): dos clubes con el mismo nombre y sin identidad compartida quedan pendientes, nunca se fusionan por nombre. Dos temporadas guardadas de la misma competición y año no se eligen solas.

La Libertadores 2027 sale de la temporada **2026**. El «Campeón de Liga» de la LPF 2027 (primero de la tabla de 30) cuenta para la edición 2028, que no tiene ficha: queda por definir.

### Reglas, estado y fuente

Consultado el 7 de diciembre de 2026. «Verificada»: leída en el documento oficial. «Provisional»: sólo en prensa o fuente secundaria. «Por definir»: no encontrada; no se supone.

| Regla | Estado | Fuente |
| --- | --- | --- |
| Libertadores 2027: 47 equipos; Brasil 7, Argentina 6, Bolivia, Chile, Colombia, Ecuador, Paraguay, Perú, Uruguay y Venezuela 4 cada uno; 2 cupos para los campeones de Libertadores y Sudamericana 2026 | Provisional | [Wikipedia, «Equipos participantes en la Copa Libertadores 2027»](https://es.wikipedia.org/wiki/Anexo:Equipos_participantes_en_la_Copa_Libertadores_2027) (con notas de prensa). El sitio de la CONMEBOL rechazó la consulta (403). |
| Fase de entrada de cada cupo (salvo Brasil) y de los campeones vigentes | Por definir | No encontrada en una fuente oficial. La prensa no coincide (una tabla de Bolavip, 3-12-2026, no se pudo leer por columnas). |
| Sudamericana 2027: cupos de Bolivia, Colombia, Ecuador, Paraguay, Perú, Uruguay y Venezuela | Por definir | No registrados. |
| Chile 1 y Chile 2 (Libertadores): 1.º y 2.º de la tabla de la Liga de Primera 2026 | Verificada | [Bases Primera División 2026 (ANFP)](https://www.anfp.cl/?jet_download=52fbfdcaf815f14368bd4dd66b095f04f533b6cc), art. 85.1–85.2 |
| Chile 3: campeón de la Copa de la Liga 2026; si ya es Chile 1 o 2, el otro finalista; si los dos lo son, el 3.º de la tabla y el 4.º juega por Chile 4 | Verificada | ANFP, arts. 85.3, 87.1 y 87.2 |
| Chile 4: partido único entre el 3.º de la tabla y el campeón de la Copa Chile 2026; el ganador va a la Libertadores y el perdedor es Chile 4 de la Sudamericana | Verificada | ANFP, arts. 85.4 y 86.4 |
| Campeón de la Copa Chile ya clasificado a la Libertadores: juega el otro finalista; si también lo está, el 4.º (o el 5.º) de la tabla | Verificada | ANFP, arts. 87.3 y 87.4 |
| Sudamericana Chile 1–3: 4.º, 5.º y 6.º de la tabla, sin contar a los ya clasificados ni a los del partido por Chile 4; ningún club juega las dos copas | Verificada | ANFP, arts. 86 y 87 |
| Chile: campeón de la Copa de la Liga que es el 3.º de la tabla (quién juega por Chile 4) | Provisional (interpretación) | ANFP art. 87 no lo regula; se aplica su criterio de no contar al club ya clasificado y juega el siguiente de la tabla. |
| Chile: el club del partido por la tabla es también campeón o finalista de la Copa Chile; club chileno campeón continental 2026 | Por definir | ANFP no lo regula. |
| Chile: sede, prórroga y penales del partido por Chile 4 | Por definir | No están en los artículos de clasificación. La biblioteca no registra ese partido: el resultado se asignará a mano en la edición. |
| Argentina 1 y 2: campeones del Apertura y el Clausura 2026; el mismo campeón de ambos libera Argentina 2 para la Tabla General con reordenamiento | Verificada | [Reglamento Torneos Primera División 2026 (LPF)](https://www.ligaprofesional.ar/wp-content/uploads/2026/01/Reglamento-Torneos-LPF-Primera-2026-1.pdf), arts. 27.1, 27.2 y 27.7 |
| Argentina 3: campeón de la Copa Argentina 2026, siempre de la copa: si ya es Argentina 1 o 2, si es del ascenso o si descendió, el club de Primera mejor ubicado en la copa (empates de ronda por Tabla General) | Verificada | LPF, arts. 27.3, 27.8, 27.8.1 y 28.2.2 |
| Argentina 4–6: siguientes de la Tabla General 2026 (art. 24: fases de zonas del Apertura y el Clausura) sin los anteriores | Verificada | LPF, arts. 24.1 y 27.4–27.6 |
| «Campeón de Liga 2026» (1.º de la Tabla General): título nacional sin cupo propio; entra como Argentina 4 si no clasificó antes | Verificada | LPF, arts. 24.2 y 27.4 |
| Campeón argentino de la Libertadores o la Sudamericana 2026: plaza adicional; su plaza nacional pasa a la Tabla General (o a la Copa Argentina si era Argentina 3) | Verificada | LPF, arts. 27.9 y 27.10 |
| Sudamericana Argentina 1–6: seis mejores de la Tabla General sin los clasificados a la Libertadores; los descendidos no juegan copas | Verificada | LPF, arts. 28.1, 28.2, 28.2.1 y 28.2.2 |
| Sin los descensos 2026: Argentina 1–3 se asignan igual, como «Provisional» (un campeón descendido perdería la plaza); Argentina 4–6 y la Sudamericana quedan «Por definir» con el motivo exacto (qué temporadas faltan para los promedios) | Verificada | LPF, art. 28.2.1; Estatuto AFA, art. 93 |
| Descensos 2026 documentados: si faltan los promedios, el usuario registra los dos descendidos (promedios y tabla anual) con el documento de la AFA o la LPF | Según el documento registrado | Resolución `lpf-relegations` (ver abajo) |
| Argentina 6 juega la Fase 2 | Por definir | Sólo prensa ([ESPN, 5-3-2026](https://espndeportes.espn.com/futbol/copa-libertadores/nota/_/id/16391213/afa-cambia-el-sistema-de-clasificacion-a-las-copas-conmebol-para-2027)), que además dice que el cambio se aplicaría a la edición 2028. El reglamento 2026 no fija fases. |
| Brasil 1–4 (fase de grupos) y Brasil 5 (fase preliminar): 1.º a 5.º de la Série A 2026 | Verificada | [REC Série A 2026 (CBF)](https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_SA_rie_A_2026_v15_12_2025_final_02692c1077.pdf), art. 6.º a–e |
| Brasil 6 (grupos) y Brasil 7 (preliminar): campeón y subcampeón de la Copa do Brasil 2026 | Verificada | CBF, art. 6.º § 1.º |
| Brasil: campeón continental 2026 ocupa la plaza de la CONMEBOL y su vaga nacional se repasa; Série A + copa: la vaga más beneficiosa; vagas idénticas: la de la Série A; campeón de la copa clasificado por otra vía: su vaga directa va al subcampeón y la preliminar vuelve a la Série A | Verificada | CBF, art. 6.º §§ 2.º–5.º |
| Sudamericana Brasil 1–6: seis mejores de la Série A sin los clasificados a la Libertadores | Verificada | CBF, art. 7.º |
| Brasil: fase de una vaga repasada a un club peor ubicado (se conserva la de la vaga) y «Fase Preliminar» sin precisar Fase 1, 2 o 3 | Provisional / Por definir | El REC no lo precisa. |
| Brasil: campeón y subcampeón de la Copa do Brasil ya en la fase de grupos | Provisional | El REC no lo regula; la vaga directa vuelve a la Série A. |

La ficha 2028 (temporada 2027) no está registrada: no hay reglamento LPF 2027, REC 2027 ni bases ANFP 2027.

### Edición preparada desde la ficha (núcleo)

`application/use-cases/prepare-continental-slots.ts`, en dos pasos como el resto de las ediciones continentales:

- `reviewContinentalSlotEdition({ cup, edition, universeId }, repo)` reparte los cupos con `projectContinentalSlots` y **usa las ligas 2026 con el cierre confirmado** en el universo (`requireClosure`), más las importadas a las que sólo les falta acreditar el cierre, cuyos cupos quedan provisionales; las demás dejan sus cupos «Por definir» con el motivo. Devuelve una fila por cupo, los conteos (verificados, provisionales, por definir) y las advertencias visibles: los cupos provisionales se aceptan, pero se avisan. Sin ningún club asignado, o si la edición ya existe, rechaza.
- `confirmContinentalSlotEdition(review, repo, true)` vuelve a revisar (una revisión obsoleta se rechaza) y crea la edición con **un participante por cupo** (47 en la Libertadores 2027). Cada equipo lleva `continentalSlot` (campo opcional de v7 en `Team`): cupo, etiqueta, país, fase si se conoce, estado y procedencia (`origin`: torneo y equipo de origen). Los cupos sin club son marcadores «Por definir · <cupo>» con la etiqueta corta de la ficha cuando la completa no cabe en 40 caracteres (`shortLabel`: «Por definir · Campeón CL 2026»); nunca se cortan con «…», y una prueba exige que todo cupo de las fichas quepa. La interfaz no muestra ese nombre: muestra la etiqueta completa del cupo (`participantDisplayName`, «Campeón de la Libertadores 2026 · Por definir»). También guarda el plan continental (entradas, dependencias y motivos pendientes) y el evento `season-created`.
- `assignContinentalSlot` asigna a mano un cupo «Por definir» (o corrige uno ya asignado a mano) con una nota obligatoria y una referencia HTTPS opcional; queda provisional y se registra como `roster-updated`. Los cupos que salen del reglamento no se cambian a mano: se corrige la temporada de origen.
- **Partido por Chile 4** (art. 85.4): no está en la biblioteca. `chile4MatchContenders` dice quiénes lo juegan y `recordChile4Match` registra el ganador con nota y URL opcional: el ganador ocupa Chile 4 de la Libertadores y el perdedor Chile 4 de la Sudamericana, en todas las ediciones de ese año ya preparadas (un solo evento). El resultado queda en `continentalSlot.match` y alimenta los repartos siguientes (por ejemplo, la Sudamericana preparada después). Una edición preparada después del partido copia su registro (`manual` y `match`) en su Chile 4, que queda provisional como en la edición donde se registró: así una corrección posterior del partido actualiza las dos ediciones.
- Mientras haya cupos por definir, el sorteo de la edición se rechaza.

### Descensos de la Liga Profesional sin promedios

- `getArgentinaRelegations` (`domain/services/argentina-division-transition.ts`) calcula el peor promedio de las tres temporadas y el último de la tabla anual. Si falta una temporada anterior dice exactamente cuál y por qué: «Falta la temporada 2024 de la Liga Profesional para los promedios: no está en la biblioteca.», «Hay 2 copias…» o «…su cobertura no está verificada como completa.», más un resumen («Para calcular los promedios faltan las temporadas 2024 y 2025…»).
- **Resolución documentada** (`OfficialResolution` con `scope: "lpf-relegations"`, campo opcional de v7): `application/use-cases/record-lpf-relegations.ts` registra los dos clubes (`orderedTeamIds` = [promedios, tabla anual]) con un documento HTTPS de `afa.com.ar` o `ligaprofesional.ar`, la confirmación expresa del usuario y el evento `official-resolution-recorded`. Un registro nuevo sustituye al anterior; `revokeOfficialResolution` lo revoca sin borrar el historial. El contexto (`domain/services/lpf-relegation-resolution.ts`) depende de toda la fase regular: cambiar un resultado lo invalida (`advanceSecondDivision` también revisa este alcance). Si los promedios llegan a calcularse y no coinciden con el registro, los descensos quedan pendientes con ese aviso.
- En la web, «Descensos oficiales <año>» (`components/lpf-relegations-form.tsx`, textos en `lpfRelegationsCopy`) aparece en «Cerrar temporada» para la Liga Profesional con su fase regular completa. Registrar cambia la temporada: el cierre vuelve a revisarse y confirmarse.

### En la web: Centro de cierre

- Al elegir en «Cerrar temporada» una liga de origen 2026 (Liga de Primera, Liga Profesional o Série A) o la propia Libertadores 2027, aparecen las secciones «Cupos de la Copa Libertadores 2027» y «Cupos de la Copa Sudamericana 2027» (`components/continental-slots-panel.tsx`, el mismo panel con la prop `cup`; `continentalSlotsTargets` decide qué copas mostrar). Al elegir una edición ya preparada, sólo la de su copa. Los textos viven en `continentalSlotsCopy` de `presentation/copy.ts`.
- «Preparar Libertadores 2027» o «Preparar Sudamericana 2027» muestra la revisión sin escribir nada: conteos, advertencias visibles (cupos provisionales y por definir), la tabla de cupos y, en «Más información», los motivos de cada país. «Crear Copa Libertadores 2027» (o «Crear Copa Sudamericana 2027») confirma; «Cancelar revisión de cupos» descarta.
- Con la edición creada: tabla «Participantes de la Copa Libertadores 2027», «Abrir Copa Libertadores 2027», el formulario «Asignar un cupo por definir» (cupo, club, nota y referencia HTTPS opcional) y el formulario «Partido por Chile 4» (ganador entre los dos clubes, nota y referencia opcional), que puede registrarse desde cualquiera de las dos copas. Chile 4 de la Sudamericana nunca se asigna a mano cuando se conocen los dos clubes del partido: es el perdedor.
- La tabla, las estadísticas, las plantillas, el sorteo, su configuración y el cierre muestran la etiqueta completa de los cupos «Por definir» (`presentation/participant-name.ts` y `participantDisplayName`), no el nombre corto del marcador.
- Pruebas: `apps/web/src/presentation/app-continental-slots.test.tsx` (fuera de `test:flows`); e2e «cupos continentales…» en `apps/web/e2e/cancha.e2e.ts` y la auditoría «cupos de la Libertadores y la Sudamericana» en `accessibility.e2e.ts`, ambos con `chileContinentalClosureLibrary` (`packages/core/src/test-utils/continental-slot-closure-fixtures.ts`).
- **Clasificación internacional del cierre**: para una liga que alimenta una ficha registrada (hoy la Liga de Primera, la Liga Profesional y la Série A 2026 → ediciones 2027), `nationalQualification` (`application/services/national-qualification.ts`) lee el mismo reparto que «Preparar Libertadores/Sudamericana»: grupos (`libertadores`), fases previas (`libertadores-qualifying`) y Sudamericana, con el estado del cupo y los cupos «Por definir» con su motivo. Lo usan el cierre, las decisiones deportivas, el archivo histórico y la planificación de temporada. Las demás temporadas siguen con la proyección por posiciones (`nationalContinentalProjection`). Así, una Série A guardada con franjas viejas (5.º–6.º previa, 7.º–12.º Sudamericana) ya no contradice el REC en el cierre.
- **Reglas guardadas desactualizadas (T66, resuelto)**: localStorage sigue migrando al leer las franjas de los ids oficiales; la biblioteca con sesión no migra nada por su cuenta. En ambos casos, **Herramientas → Actualizar con resultados oficiales** compara las reglas guardadas (desempates, puntos, `placementRules`, verificación) con la ficha vigente y ofrece actualizarlas sin tocar resultados, con confirmación y un evento de actividad. Ver `docs/official-refresh.md`.
- Integridad: `domain/services/continental-slot-validation.ts` valida la forma del cupo, que no se repita y que sólo aparezca en una copa continental; lo usan la integridad del torneo y el parseo del respaldo.

## Uso desde el centro

En **Biblioteca → Competiciones y temporadas**, selecciona una competición y abre **Clasificación internacional y ediciones continentales** en su temporada.

1. Elige Libertadores o Sudamericana, la temporada nacional de origen y la edición continental. Desde una temporada nacional, el campo de edición empieza vacío: no se supone que todos los países clasifican a la misma edición por una fórmula anual.
2. Selecciona las competiciones nacionales de origen. Se muestran clasificados confirmados por cálculo verificado, provisionales, pendientes y sus dependencias. Las zonas sin una tabla anual única registrada no se combinan.
3. Selecciona los equipos elegibles. Los pendientes y los conflictos de identidad permanecen bloqueados. Un provisional puede incorporarse a una planificación local con advertencia expresa; no se transforma en clasificación definitiva.
4. Registra URL HTTPS y una decisión documental que explique la relación entre temporadas, las fuentes y las discrepancias. La URL no se descarga ni se certifica automáticamente.
5. Revisa y confirma en el diálogo. La revisión se comprueba otra vez frente a los datos guardados antes de escribir.

Si la edición no existe, se crea una copa de **planificación local**, únicamente con los seleccionados, sin zonas, fases, cruces, calendario, plantillas copiadas ni reglamentos futuros heredados. Su reglamento queda pendiente.

Si ya existe, la operación registra **solo una revisión documental**, conservando participantes, plantillas, calendario y resultados. Muestra previstos ausentes, participantes fuera de esa selección parcial y coincidencias nominales por revisar. Una selección parcial no acredita que el resto de los participantes publicados sea incorrecto. Cuando hay varias copas guardadas de la misma edición, hay que abrir el destino concreto: no se elige uno arbitrariamente. Este flujo no reemplaza ni amplía la nómina de una edición existente.

Desde una copa nacional también se identifican las ligas que la referencian expresamente por ID para otorgar un cupo; se puede consultar el cálculo de esas ligas. Desde la temporada nacional se pueden abrir las ediciones vinculadas. Desde la copa se consultan las revisiones, estados al registrar, fuentes y competición/temporada de procedencia. Se conservan los nombres históricos y los IDs cuando falta un origen. Sin una relación registrada no se atribuye procedencia por coincidencia de nombres.

## Integridad y procedencia

- El estado **confirmado** significa que el cálculo satisface las reglas verificadas registradas. No certifica que los resultados ni la lista de participantes sean oficiales.
- Los eventos de simulación o edición de la liga o de la copa de origen identifican escenarios locales. Los proveedores externos y los datos sin historial suficiente quedan sin certificación oficial; la planificación creada siempre es local.
- Los destinos se vinculan mediante los identificadores explícitos existentes (`conmebol-libertadores`, `libertadores`, `libertadores-qualifying`, `conmebol-sudamericana`, `sudamericana`). Los textos desconocidos no se interpretan por similitud.
- IDs de club repetidos, identidades normalizadas ambiguas y cupos incompatibles se informan sin fusionar clubes. No hay un botón para conceder un cupo ignorando el conflicto: hay que revisar los datos/reglas de origen.
- Las proyecciones de consulta se recalculan. Cada revisión guardada conserva dependencias de sus ligas y copas, incluyendo ausencia de una copa referenciada. Si cambian resultados, estados operativos, tarjetas, participantes, reglamentos u otros datos deportivos capturados, se muestra **desactualizada**. La copa nunca se modifica como consecuencia automática.
- Se pueden registrar revisiones sucesoras; los registros anteriores y sus pendientes al registrar permanecen disponibles. La vigencia se calcula por comparación con el estado actual, no equivale a una certificación federativa ni a una invalidación irreversible.

## Arquitectura y compatibilidad

`domain/services/international-qualification.ts` conserva el cálculo deportivo y añade únicamente el ID explícito de origen a su resultado. `continental-plan.ts` valida la estructura del registro documental y su edición. La proyección en `application/services` reutiliza los servicios deportivos; el caso de uso controla revisión, concurrencia, confirmación y escritura coordinada con actividad. El panel React se carga al abrirlo y usa los borradores de sesión existentes.

La extensión opcional `Tournament.continentalPlans` usa esquema interno 1. Se mantiene **JSON v7** y se aceptan respaldos anteriores sin esa extensión. Se validan los campos, referencias internas, documentación y snapshots antes de persistir/restaurar. Los snapshots se serializan de forma canónica para que un respaldo completo no cambie su vigencia por el orden de propiedades JSON.

Las copias remapean referencias a los participantes de destino cuando cambian IDs y quedan marcadas para revisión. Las reimportaciones conservan el historial continental; una revisión con el mismo ID no puede sobrescribirse con contenido distinto. No se trasladan registros automáticamente a otra temporada. La restauración completa de biblioteca sigue sus modos y confirmaciones existentes.

Se reutilizan los eventos `season-created` para la nueva planificación y `regulations-updated` para la revisión documental de una copa existente; sus resúmenes y contenido identifican la operación. No se añade una base de datos ni sincronización remota.

## Pruebas y ejecución

Fixtures sintéticos deterministas, sin acceder a la biblioteca personal ni a proveedores. Se prueban reglas verificadas/provisionales/pendientes, empates, reasignación por copa, procedencia simulada, conflictos, años incompatibles, cambios antes/después de confirmar, conservación de copas, copias, JSON v7/respaldos antiguos, escrituras fallidas, borradores y navegación real desde el centro.

```powershell
npm test
npm run test:flows
npm run test:e2e
npm run build
```

Los navegadores usan el servidor local y contextos aislados de [la auditoría de navegador](browser-audit.md). El caso nuevo comprueba la confirmación antes de escribir, la procedencia tras recargar y el ancho del documento. No se usa Cloudflare ni se verifica una lista federativa real con estos fixtures.

Resultados finales del 17 de octubre de 2026:

| Comando | Resultado |
| --- | --- |
| `npm test` | 646 pruebas aprobadas, 68 archivos |
| `npm run test:flows` | 62 recorridos aprobados, 5 archivos |
| `npm run test:e2e -- --workers=3` | 192 pruebas aprobadas, sin reintentos, 6,8 minutos |
| `npm run build` | TypeScript y Vite correctos, sin aviso de tamaño |

Después de los últimos ajustes de procedencia y validación se repitió el caso continental con `npm run test:e2e -- --grep "clasificación internacional documentada" --workers=3`: sus 12 proyectos pasaron. Se ejecutaron Chromium, Firefox y WebKit en 1440×900, 1366×768, 768×1024 y 390×844; son resoluciones automatizadas, no pruebas en dispositivos físicos. Se inspeccionaron capturas de escritorio y móvil; la prueba controla además el ancho del documento, errores de consola y solicitudes fallidas. El informe HTML de Playwright corresponde a la última ejecución específica; la suite completa regenera su informe completo.

Se agregaron 32 casos unitarios/de componentes y un recorrido de navegador ejecutado en 12 proyectos. La detección de escenarios locales se comparte con el centro e incluye las decisiones explícitas de importar un archivo como copia. Se comprobaron registros inválidos de respaldo, incluidos snapshots ilegibles, referencias/documentos incompatibles, identidades repetidas y supuestas incorporaciones sin participante de destino o con un cupo pendiente.

Estas pruebas no verifican nuevas reglas oficiales ni listas federativas publicadas: utilizan datos sintéticos. Los presets de 2026 conservan su estado anterior. Las copas existentes se mantienen como destinos de revisión documental; el flujo no reemplaza ni amplía sus participantes.
