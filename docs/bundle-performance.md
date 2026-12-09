# Medición del paquete JavaScript

Medición del 16 de octubre de 2026. Tamaños decimales (1 kB = 1000 bytes). Se comparó el mismo proyecto, dependencias y configuración de producción antes y después de introducir cargas diferidas. No se aumentó `chunkSizeWarningLimit`, no se añadieron dependencias y no se configuraron divisiones manuales de Vite.

| JavaScript | Antes | Después |
| --- | ---: | ---: |
| Entrada principal | 589,23 kB | 373,27 kB |
| Dependencias estáticas compartidas adicionales | 0 kB | 45,78 kB |
| **Carga inicial completa** | **589,23 kB** | **419,04 kB** |
| Carga inicial comprimida (gzip de Node) | 162,56 kB | 120,93 kB |
| Fragmentos diferidos, todos sumados | 0 kB | 177,98 kB |
| Total JavaScript disponible | 589,23 kB | 597,02 kB |

La carga inicial baja **28,9 %**, y su gzip **25,6 %**. El total disponible sube **1,3 %** por las referencias entre módulos, envoltorios de carga y compresión separada; el beneficio es descargar y evaluar menos código al abrir la biblioteca. No se afirma una mejora medida de tiempo de arranque o FPS. Con un torneo activo guardado, sus paneles se solicitan al abrirlo, por lo que esa navegación descarga más código que la biblioteca vacía.

## Auditoría y decisiones

El proyecto solo usa React y React DOM como dependencias de ejecución. Los módulos de mayor contribución según `chunk.modules[].renderedLength` fueron React DOM (~183,8 kB), biblioteca (~59,8 kB), App (~52,5 kB), repositorio local (~46,6 kB), lista de partidos (~36,1 kB), detalles de partido (~31,6 kB), archivo JSON (~29,6 kB), resoluciones oficiales (~26,3 kB) y ESPN de Argentina/Brasil (~24,8 kB). Son contribuciones de código renderizado por el empaquetador, previas a la minificación final; no deben sumarse como tamaños finales transferidos.

La biblioteca, el repositorio, las validaciones y los servicios deportivos compartidos siguen disponibles al iniciar porque se necesitan para consultar y reconciliar los datos guardados. No se fraccionaron motores deportivos ni simulaciones. Se reutilizó la tabla ya calculada al calcular los cupos internacionales, eliminando una segunda llamada inmediata a `calculateStandings` con el mismo torneo. No se añadieron cachés ni memoizaciones especulativas.

## Fragmentos generados

Los nombres llevan hashes que pueden variar con cambios posteriores. Vite decide automáticamente los fragmentos compartidos; las fronteras explícitas corresponden a seis paneles y cinco familias de proveedores.

| Fragmento | kB | Momento de carga |
| --- | ---: | --- |
| index | 373,27 | Inicial |
| jsx-runtime y código compartido | 43,22 | Inicial |
| match-scheduling | 2,35 | Inicial |
| team-name | 0,21 | Inicial |
| fixture-list y detalles de partido | 33,67 | Al abrir un torneo o sus partidos |
| tournament-statistics-panel y editores de plantillas/reglamento | 22,82 | Al abrir un torneo |
| second-division-panel y resoluciones oficiales | 29,87 | Al abrir una segunda división de 2026 |
| season-preparation-panel | 11,97 | Al abrir una temporada posterior a 2026 |
| match-calendar | 10,42 | Al abrir el calendario por primera vez |
| import-official-tournament (interfaz) | 9,17 | Al abrir la creación/importación |
| import-official-tournament (caso de uso compartido) | 12,50 | Al cargar una interfaz de importación |
| anfa-third-division-source | 4,13 | Al solicitar ANFA |
| anfp-official-league-source | 12,06 | Al solicitar ANFP |
| espn-continental-cup-source | 6,71 | Al solicitar una copa continental |
| espn-south-american-league-source | 15,53 | Al solicitar Argentina/Brasil o su calendario posterior |
| south-american-cup-sources | 8,52 | Al solicitar Copa Argentina/Copa do Brasil |
| espn-match-status (compartido) | 0,62 | Con los proveedores ESPN |

`React.lazy` se declara fuera de `App` para conservar la identidad de los componentes. Cada panel tiene su propio `Suspense`, con un estado de carga accesible. El calendario conserva el montaje una vez abierto y se oculta al volver al resumen; una prueba comprueba que una edición sin guardar sobrevive a ese recorrido. Se conservaron las condiciones y claves anteriores de los demás paneles.

Los casos de uso de planificación (`plan-season`, que arrastra el cierre y las fichas de cupos) se cargan con el panel «Planificación de temporadas»: `SeasonPlanningAccess` espera a `loadPlanSeason()` (`presentation/plan-season-module.ts`) junto con el panel, y `app.tsx` los usa con `planSeason()`. Así salieron de la carga inicial (de 234,82 kB a 214,24 kB gzip al agregar las fichas al cierre).

## Límite del JS inicial

`npm run check:bundle` (paso «Tamaño del JS inicial» del job `checks` del CI, después del build) mide el JS inicial con la misma lógica que `npm run analyze:bundle` (`apps/web/scripts/bundle-size.mjs`: entradas más sus importaciones estáticas, gzip de `node:zlib`) y falla si supera `maxInitialGzipBytes` de [`apps/web/bundle-budget.json`](../apps/web/bundle-budget.json). El mensaje de error dice cuánto creció respecto de la línea base (kB y %), por cuánto supera el límite y los valores sugeridos para una línea base nueva.

| Campo | Valor actual | Significado |
| --- | ---: | --- |
| `baselineInitialGzipBytes` | 211 746 (211,75 kB) | JS inicial gzip medido el `measuredAt` (2026-12-04, 707,06 kB sin comprimir) |
| `maxInitialGzipBytes` | 232 921 (232,92 kB) | Línea base + 10 %, redondeado hacia arriba |
| `measuredAt` / `reason` | | Fecha de la medición y por qué se fijó este límite |

El margen absorbe crecimientos pequeños y diferencias de `zlib` entre versiones de Node (la medición local se hizo con Node 26; el CI usa Node 22). Si el chequeo falla:

1. Ejecuta `npm run analyze:bundle` y mira los fragmentos con `initial: true` y `largestModules`: casi siempre es un import estático nuevo de algo que puede cargarse con `import()` o `React.lazy`, como los paneles de este documento.
2. **Sólo si el crecimiento es intencional** (la función nueva se necesita al abrir la app), sube el límite a conciencia: en un commit propio o junto al cambio que lo explica, reemplaza `baselineInitialGzipBytes` por el `initialGzip` medido, `maxInitialGzipBytes` por `ceil(línea base × 1,1)` (el mensaje de error trae ambos números), actualiza `measuredAt` y escribe en `reason` qué se agregó y por qué no puede diferirse. Actualiza también la tabla de arriba. No subas sólo `maxInitialGzipBytes` (el margen dejaría de medirse desde lo real) ni pongas un margen mayor que el 10 %: `bundle-budget.test.mjs` lo exige.
3. Si el JS inicial baja mucho, conviene bajar también la línea base con el mismo procedimiento, para que el margen siga siendo del 10 % sobre lo real.

## Reproducción y validación

- `npm run analyze:bundle`: compila en memoria, recorre las importaciones estáticas desde la entrada y reporta por separado los bytes iniciales y diferidos, gzip y los módulos de mayor contribución. No escribe en `dist`. Gzip usa `node:zlib` con su configuración predeterminada; puede diferir ligeramente del gzip informado por Vite.
- `npm run check:bundle`: compara el JS inicial gzip con `apps/web/bundle-budget.json` (ver «Límite del JS inicial»); la lógica pura y su prueba están en `apps/web/scripts/bundle-budget.mjs` y `bundle-budget.test.mjs`.
- `npm run build`: genera el paquete de producción, sin el aviso de fragmentos superiores a 500 kB y sin cambiar el umbral de Vite.
- `npm test`: incluye navegación real por componentes diferidos, importación bajo demanda, selección de todos los proveedores originales, propagación de errores y conservación de ediciones del calendario, además de las pruebas deportivas, archivos JSON v7 e historial existentes.

Las pruebas de proveedores usan datos sintéticos; no se hizo una importación real ni se modificaron torneos del usuario para medir el paquete.
