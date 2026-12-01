# Auditoría de estabilidad de Vitest

Fecha: 6 de noviembre de 2026.

## Estado y alcance

No se reprodujeron los fallos históricos en esta auditoría. La causa permanece pendiente: las ejecuciones aprobadas no demuestran que la intermitencia esté corregida. No se cambió código de producción, configuración global ni pruebas para convertir una hipótesis en una supuesta solución.

Antecedentes aportados en `docs/save-recovery-center.md`: dos suites fallidas, 860/862 y 861/862, con fallos en `app.test.tsx` y `app-lazy.test.tsx`. No se dispone aquí del error íntegro ni del DOM de esas ejecuciones; no se reconstruyen ni se inventan.

## Entorno y configuración auditados

- Windows x64, Node v22.18.0, Vitest 5.0.4, React 18.3.1.
- `os.availableParallelism()`: 8. El código instalado de Vitest calcula 7 workers como máximo predeterminado para `run` (procesadores menos uno). Es un límite, no una medición de ocupación constante.
- `vitest.config.ts` solo configura el entorno predeterminado `node`. Los archivos afectados declaran `@vitest-environment jsdom`.
- Sin `setupFiles`, cambios globales de Testing Library, reintentos ni límites de workers personalizados. `VITEST_MAX_WORKERS`, `CI` y `RTL_SKIP_AUTO_CLEANUP` no estaban definidos.
- Aislamiento por archivo habilitado y globals deshabilitados por defecto. No se encontraron tests `concurrent`, timers falsos ni `resetModules` en los archivos afectados. No hay configuración de ejecución concurrente dentro de estos archivos.
- Testing Library usa `asyncUtilTimeout: 1000`. Sus consultas asíncronas observan mutaciones del DOM y vuelven a consultar; no son esperas fijas.
- No existe repositorio Git disponible en este directorio: `git status --short` devuelve “not a git repository”. La lista de modificaciones de esta auditoría se registra explícitamente abajo.

## Montaje, limpieza y estado compartido

`app.test.tsx` ejecuta `localStorage.clear()` antes de cada prueba y `cleanup()` seguido de `vi.restoreAllMocks()` después. Guarda y restaura los descriptores de `URL.createObjectURL`, `HTMLDialogElement.showModal` y `close`. Hay una asimetría real: define `URL.revokeObjectURL` mediante `Object.defineProperty` sin restaurar su descriptor. No se encontró una relación causal con los fallos de carga; no se modificó como supuesto remedio.

`app-lazy.test.tsx` limpia almacenamiento y llamadas a mocks antes de su única prueba y desmonta mediante `afterEach(cleanup)`. Su mock del cargador oficial es local al archivo aislado y se configura explícitamente antes de utilizarse. `clearAllMocks` no restablece implementaciones; en este archivo de una prueba no demuestra contaminación.

Los efectos de foco y desplazamiento de `App` cancelan sus `requestAnimationFrame` al limpiarse. No se identificaron intervalos ni suscripciones sin limpiar en el recorrido auditado. No se demostró contaminación de almacenamiento ni persistencia indebida de mocks entre archivos.

## Qué espera la prueba del calendario

`opens the selected season calendar and returns to its tournament without switching context`:

1. Guarda Liga Uno y la selecciona en el repositorio local; monta `App`.
2. Espera el heading “Liga Uno”, que confirma la selección inicial, pero no garantiza que todos los módulos diferidos estén resueltos.
3. Pulsa “Centro de calendario”.
4. Espera la región accesible “Calendario de Liga Uno”. Esta es la sección con `aria-label` de `MatchCalendar`, no el fallback de Suspense.
5. Edita y guarda 3–1 y comprueba la persistencia y el torneo activo.
6. Deja una edición 9 sin guardar, vuelve al torneo, abre otra vez el calendario y comprueba que conserva el 9 en pantalla y el 3 guardado.

`MatchCalendar` se declara con `React.lazy(() => import(...))`; su importación incluye `FixtureList`. `DeferredPanel` contiene Suspense y un error boundary que muestra un alert ante rechazo. La condición observable de disponibilidad es la región accesible montada y visible tras resolver el módulo y confirmar React su render. No basta con que desaparezca un texto de carga. No se ocultan errores del boundary.

El calendario solo empieza a montarse cuando `calendarInitialized` es verdadero y luego permanece montado dentro de un contenedor con `hidden={!calendarView}`, conservando la edición local al navegar. El resumen y su editor siguen montados. Las pruebas focalizadas verificaron este recorrido.

La prueba de `app-lazy.test.tsx` navega Biblioteca → importador diferido → torneo y comprueba que el cargador externo solo se invoca al solicitar la importación, además del partido y las estadísticas.

## Hipótesis y evidencia

- Importación dinámica todavía pendiente al agotarse los 1000 ms de la consulta: plausible, pero no demostrada sin un fallo capturado y su DOM.
- Saturación o contención de recursos: no demostrada. Pasan tanto 7 como 2 workers; 2 fue más lento.
- Carrera, limpieza incompleta, mocks persistentes o regresión funcional: no demostrados como origen de estos fallos.
- Las consultas existentes ya esperan estados observables. No se sustituyeron por timeouts mayores, reintentos, pausas fijas ni precarga de módulos.
- `vi.dynamicImportSettled()` sería una herramienta diagnóstica si se captura una importación pendiente; no se añadió preventivamente porque podría cambiar el escenario sin demostrar la causa.

## Reproducción controlada

Las ejecuciones se realizaron por orden, esperando la terminación de cada proceso. Excepción registrada: la primera suite completa se inició aproximadamente cinco segundos antes de terminar la primera ejecución conjunta. Esa suite se considera exploratoria, no una comparación estrictamente aislada ni parte de las tres validaciones finales.

| Comando | Máximo workers / archivos simultáneos | Duración Vitest | Resultado |
| --- | --- | --- | --- |
| `npm test -- src/presentation/app.test.tsx -t "opens the selected season calendar"` | 7 / 1 | 10,34 s | 1 aprobada, 34 omitidas por filtro |
| `npm test -- src/presentation/app-lazy.test.tsx` | 7 / 1 | 6,35 s | 1/1 |
| `npm test -- src/presentation/app.test.tsx src/presentation/app-lazy.test.tsx` | 7 / 2 | 27,19 s | 36/36 |
| `npm test` (exploratoria; solapamiento indicado) | 7 / hasta 7 | 69,44 s | 862/862, 85 archivos |
| `npm test -- --maxWorkers=2` | 2 / hasta 2 | 129,42 s | 862/862, 85 archivos |
| `npm test -- src/presentation/app.test.tsx src/presentation/app-lazy.test.tsx --no-file-parallelism` | 1 / 1 | 30,89 s | 36/36 |

No hubo errores ni DOM de fallo en estas ejecuciones. No se afirma que el DOM de los fallos históricos mostrara Suspense: ese dato no está disponible.

## Validación final

Ejecutadas consecutivamente, sin procesos de pruebas solapados y sin modificar configuración entre ellas:

| Orden | Comando | Máximo workers | Duración Vitest | Resultado |
| --- | --- | --- | --- | --- |
| 1 | `npm test` | 7 | 66,42 s | 85 archivos; 862/862 aprobadas |
| 2 | `npm run test` | 7 | 67,38 s | 85 archivos; 862/862 aprobadas |
| 3 | `npm run test` | 7 | 61,59 s | 85 archivos; 862/862 aprobadas |
| 4 | `npm run build` | No aplica | Vite: 668 ms; duración total no instrumentada | TypeScript y build aprobados; salida 0 |

Ninguna de las ejecuciones finales falló. No hubo errores ni DOM de fallo que capturar. No se omitieron pruebas en las suites completas.

## Correcciones y archivos modificados

Único archivo creado: `docs/vitest-stability-audit.md`. No se aplicó una corrección funcional ni se limitó el paralelismo porque no se demostró la causa. No se añadieron dependencias ni se tocaron reglas deportivas, resultados, JSON v7 o datos persistidos de usuario.

No se modifica `docs/save-recovery-center.md`: no hay un hallazgo causal que afecte al Centro y se conservan sus resultados históricos.

## Regresión y riesgos pendientes

Las suites completas incluyen los tests existentes de calendarios, simulación, dashboard, universos, planificación, guardado y recuperación, y navegación diferida. Los resultados anteriores de E2E no se presentan como nuevas ejecuciones de esta auditoría.

El fallo original sigue pendiente de explicación. Las ejecuciones finales aprobadas validan este estado del proyecto, pero no prueban una corrección de intermitencia. Ante una nueva reproducción se debe conservar el error íntegro y el DOM antes del desmontaje, distinguir fallback, alert de carga y región oculta/ausente, y registrar importaciones pendientes junto al máximo de workers. Solo entonces corresponde elegir una corrección causal.

Referencias oficiales para las opciones empleadas: [maxWorkers](https://vitest.dev/config/maxworkers) y [fileParallelism](https://vitest.dev/config/fileparallelism). Los valores predeterminados mencionados arriba se comprobaron también en el código instalado de Vitest y Testing Library.


## Actualización del 18 de noviembre de 2026: timeouts globales de web

Esta actualización cambia lo decidido arriba sobre los timeouts. Desde la auditoría se repitieron los timeouts de 5.000 ms en recorridos de App con jsdom al correr la suite completa con la máquina cargada: `app-checkpoints`, `app-closure`, `app-archive` y, sobre todo, el recorrido documental de `app-decisions`. Están registrados en `docs/sports-decisions-center.md`, `docs/draw-pots-and-restrictions.md`, `docs/constraint-based-group-generator.md` y `docs/club-associations-and-affiliations.md`. Esas pruebas pasan aisladas y fallan con carga. Se tratan como límites demasiado justos para recorridos que montan varios paneles diferidos, no como una regresión funcional.

Cambios (sólo en `apps/web`):

- `vitest.config.ts`: `testTimeout: 15_000` global (antes, 5.000 ms por defecto).
- `src/test-utils/setup-jest-dom.ts` (el `setupFiles` existente): `configure({ asyncUtilTimeout: 3000 })` de `@testing-library/react`, así que `findBy*`/`waitFor` esperan hasta 3 s (antes, 1.000 ms). Un `{ timeout }` explícito en la consulta sigue teniendo prioridad; por ejemplo, los de 10 s de `app-competitions`.
- `src/presentation/app-decisions.test.tsx`: se quitaron el timeout individual de 15 s del recorrido documental y su comentario; ahora lo cubre el valor global.

Las esperas siguen siendo consultas sobre estados observables. No se agregaron reintentos, pausas fijas, precarga de módulos ni límites de workers. Un fallo real todavía falla, sólo que más tarde.

### Validación

Windows x64, ejecuciones consecutivas sin solapamiento, workers por defecto. `npm test` corre core, web y api.

| Orden | Comando | Duración total | Resultado |
| --- | --- | --- | --- |
| 1 | `npm test` | 167 s (web 114,32 s) | core 663/663; **web 590/591, 1 fallo**; api 157/157 |
| 2 | `npm test` | 151 s (web 100,15 s) | core 663/663; web 591/591; api 157/157 |
| 3 | `npm test` | 152 s (web 98,45 s) | core 663/663; web 591/591; api 157/157 |
| 4 | `npm run test:flows` | 51 s (Vitest 47,57 s) | 10 archivos; 92/92 |
| 5 | `npm run test:flows` | 50 s (Vitest 46,52 s) | 10 archivos; 92/92 |
| 6 | `npm run test:flows` | 51 s (Vitest 47,14 s) | 10 archivos; 92/92 |

No hubo ningún timeout en los recorridos de App en las seis ejecuciones.

El único fallo, en la ejecución 1, no tiene relación con estos timeouts: `scripts/dev-public.test.mjs › bounds stalled requests and reports timeout` (`expected 1 to be greater than 1`). Esa prueba usa temporizadores reales con una ventana total de 50 ms y 10 ms por petición, y exige al menos dos intentos. Con la máquina cargada, el primer intento consumió toda la ventana. Ni `testTimeout` ni `asyncUtilTimeout` la afectan, y queda pendiente: habría que hacerla determinista, por ejemplo con temporizadores falsos o un reloj inyectado, en lugar de ampliar sus márgenes.

## Actualización del 25 de noviembre de 2026: timeout del sondeo público

Se corrigió la causa concreta que quedó pendiente arriba. `waitForHttp` acepta ahora un reloj y una fábrica de señales de timeout inyectables; en producción mantiene `Date.now()` y `AbortSignal.timeout()`. La prueba de solicitudes detenidas usa el reloj falso para avanzar los 50 ms y controla las señales de cada petición. Comprueba exactamente cinco intentos, que todas sus señales terminaron abortadas y que el resultado identifica timeout. Así el resultado no depende de cuándo el event loop real despierte.

Los recorridos React afectados esperan regiones o textos observables mediante `findBy*`/`waitFor`; no usan pausas fijas ni timers falsos. La configuración existente conserva `asyncUtilTimeout: 3000` y `testTimeout: 15_000`. Las cinco pruebas de App auditadas pasaron juntas (20/20), además de pasar dentro de las tres suites completas, sin cambios a aserciones o límites.

`official-sources.e2e.test.ts` pasó aislada (24/24) y en las tres ejecuciones completas (23 archivos/223 pruebas por corrida). Su servidor de origen falso liga a puerto 0 y comunica el puerto asignado; no usa puerto fijo ni reloj real. La API comparte un replica set en memoria por corrida, pero las tres ejecuciones completas no reprodujeron contención que fallara en esta prueba. No se encontró evidencia para cambiar workers o serializar archivos.

### Validación de esta actualización

- `npm test -w @cancha/web -- scripts/dev-public.test.mjs`: 31/31.
- `npm test -w @cancha/web -- app-checkpoints.test.tsx app-closure.test.tsx app-archive.test.tsx app-decisions.test.tsx app-lazy.test.tsx`: 20/20.
- `npm test -w @cancha/api -- official-sources.e2e.test.ts`: 24/24.
- Tres ejecuciones consecutivas de `npm test`, sin procesos solapados: cada una aprobó core 736/736, proxy 59/59, web 716/716 y API 223/223.
- `npm run lint`: 0 errores; 14 warnings preexistentes de `react-hooks/exhaustive-deps`.

## Actualización del 30 de noviembre de 2026: CI en rojo de la #37 a la #56

El CI estuvo en rojo desde la v1.0.0 (#36 en verde en `main`, #37 en rojo en `production` con el mismo commit). Las anotaciones de GitHub Actions y la reproducción local separaron cuatro causas, ninguna resuelta con timeouts más altos:

| Prueba | Síntoma en el CI | Causa | Corrección |
| --- | --- | --- | --- |
| `app.test.tsx` «creates a league…» | No encuentra «Ruedas…»: sigue en el paso 2 con el nombre vacío y «Siguiente» deshabilitado. | Tras «Crear mi propio torneo», app.tsx enfoca el título del paso dos cuadros (`requestAnimationFrame`) después. En el CI ese cuadro llegaba después del clic en el campo y las teclas iban al título. Además, `getByRole` sobre la lista de partidos (`FixtureList`, diferida) sólo pasaba si otra prueba del archivo ya la había cargado. | Esperar a que el título «Equipos» tenga el foco antes de escribir, comprobar cada paso del asistente y usar `findByRole` tras abrir Partidos. |
| `app-account.test.tsx` (credenciales incorrectas, cerrar sesión) | No aparecen «Mis torneos», «Cerrar sesión» o el `alert` (distinto en cada corrida, nunca en la primera prueba del archivo). | Abrir Cuenta navega a `/cuenta` y app.tsx enfoca el `h1` un cuadro después. Con el panel ya cargado, la prueba escribía antes de ese cuadro y el email o la contraseña quedaban a medias. | `openAccount` espera a que el `h1` tenga el foco. |
| `session-library-backend.test.ts:136` | MERGE devuelve sólo «Existente». | Los ids de `createTournament` salen de la hora de creación: los dos torneos se creaban en el mismo milisegundo y compartían id. | Relojes explícitos y distintos (parámetro `now`). |
| e2e «afiliaciones: dos pestañas…» y «restaurar un punto invalida…» | — (los logs del job exigen permisos de administrador) | Leían `localStorage` una sola vez justo después de confirmar; la escritura coordinada (Web Lock) es asíncrona y con la CPU cargada aún no había ocurrido. | `expect.poll` sobre la condición que se afirma. |

Reproducción: los fallos del foco se reproducen de forma determinista con un `requestAnimationFrame` de 150 ms (las versiones anteriores fallan y las corregidas pasan; con ese cuadro lento, las 242 pruebas de `presentation` pasan). Los fallos del e2e se reproducen con `--workers=6` en una máquina de 8 núcleos, que simula la contención de 2 workers en los 4 vCPU del runner.
