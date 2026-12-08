# Sistema de diseño (fase 9): «Estadio nocturno»

Estilos de `apps/web`. Todo valor visual sale de tokens; las pantallas sólo combinan tokens.

## Archivos

| Archivo | Contenido |
| --- | --- |
| `apps/web/src/styles/tokens.css` | Único lugar con valores: colores, tipografía, espaciado, radios, sombras, capas y colores de zona. |
| `apps/web/src/styles/base.css` | Reset, cuerpo, enlaces, escala de títulos, foco visible y controles de formulario (con `:where()`, especificidad 0). |
| `apps/web/src/styles/components.css` | Piezas compartidas: `.eyebrow`, `.card-context`, los tres niveles de botón, avisos, botones de los centros, tablas de datos y medida de texto. |
| `apps/web/src/styles.css` | Pantallas y paneles. Importa los tres anteriores. |

## Temas

- Oscuro por defecto (`:root`).
- Claro con `prefers-color-scheme: light` o con `<html data-theme="light">`; `data-theme="dark"` fuerza el oscuro.
- **Selector «Tema» en la cabecera** (`components/theme-select.tsx`, textos en `themeCopy` de `copy.ts`): Sistema / Claro / Oscuro. «Sistema» quita `data-theme` y sigue la preferencia del sistema operativo; Claro y Oscuro lo fijan. La elección se guarda en `localStorage` con la clave `cancha.theme` (`infrastructure/persistence/theme-preference.ts`; «Sistema» la borra), se aplica en `main.tsx` antes del primer render para no parpadear y se sigue entre pestañas con el evento `storage`. Es una preferencia del navegador: no está en `sportingStorageKeys`, en los respaldos ni en la cuenta. A 400 px o menos la marca muestra sólo la «C» para dejar sitio al selector. Las acciones de la cabecera (`.topbar-actions`) pueden encogerse y pasar a una segunda línea dentro de la banda oscura: el ancho real depende de la fuente de respaldo (en Ubuntu, la del CI, es DejaVu Sans, más ancha) y con una sola fila fija «Cuenta» quedaba fuera de la pantalla a 360 px (scroll horizontal y, en tema claro, texto claro sobre el fondo de la página).
- La barra superior y la ilustración de cancha son oscuras en ambos temas (tokens `--top-*`, `--pitch-*`, `--chalk`, `--floodlight`).

## Tokens principales

- **Superficies**: `--bg` (página) < `--surface-2` (paneles) < `--surface` (tarjetas y controles) < `--surface-3` (seleccionado o hover).
- **Texto**: `--fg`, `--fg-soft`, `--muted`. Sobre `--primary` va `--on-primary`; sobre `--highlight` (amarillo marcador), `--on-highlight`. Para texto amarillo sobre fondos del tema, `--highlight-fg`.
- **Estados**: `--danger-*`, `--warning-*` e `--info-*` (`-fg`, `-bg`, `-line`).
- **Tabla**: `--thead-*`, `--row-alt`, `--row-hover`, `--points-*`.
- **Zonas** (una por cada valor de `PlacementClassification`): `--zone-<zona>` (barra lateral y leyenda), `--zone-<zona>-tint` (fila) y `--zone-<zona>-fg` (número de puesto). Zonas: `champion`, `libertadores`, `libertadores-qualifying`, `sudamericana`, `playoff`, `relegation-playoff`, `relegation`.
- **Tipografía**: `--font-display` / `--font-num` (Barlow Condensed) para títulos y cifras; `--font-body` / `--font-label` (Inter). Ambas se sirven desde el mismo origen (`apps/web/public/fonts`, `src/styles/fonts.css`, `font-display: swap`, subconjuntos latin y latin-ext; `index.html` precarga Inter latin y Barlow Condensed 700 latin). No uses Google Fonts: la CSP de producción lo bloquea. Escala `--fs-2xs` (12 px) a `--fs-4xl` (40 px); no hay texto por debajo de 12 px. Títulos: `--fs-h1` (32–48 px, adaptable), `--fs-h2` (26 px), `--fs-h3` (21 px), `--lh-heading` y `--fw-heading`.
- **Medidas**: `--space-1…12` (escala de 4 px), `--section-gap` (40 px, entre secciones de una pantalla), `--stack-gap` (20 px, entre bloques de una sección), `--radius-sm|md|lg|pill`, `--control-height` (40 px), `--control-height-sm` (34 px), `--page-max` (1680 px), `--measure` (72ch).
- **Botones**: `--btn-radius`, `--btn-font-size(-sm)` y `--btn-padding(-sm)`.
- **Foco**: `--focus` (anillo) y `--focus-gap` (separación entre el control y el anillo), en los tres bloques de tema.

## Reglas

1. **Sin colores literales** en `styles.css`: usa un token o agrega uno en `tokens.css`, en los tres bloques (oscuro, claro por preferencia y `data-theme="light"`).
2. **Contraste AA**: ≥ 4,5:1 en texto y ≥ 3:1 en bordes de controles y barras de zona. Al agregar un par texto/fondo, verifícalo en ambos temas.
3. **Scroll horizontal** sólo dentro de `.standings-scroll`, `.statistics-table-scroll` o `.table-scroll`. Son las clases que excluye el chequeo `layout()` de `apps/web/e2e/cancha.e2e.ts`, que falla si cualquier otro elemento sale del viewport (incluso recortado por `overflow: hidden`).
4. **Grillas**: usa columnas `minmax(0, 1fr)` y `min-width: 0` en los hijos que contienen tablas o texto largo; sin eso, una tabla ancha empuja la página.
5. **Sin cambios de texto ni de roles por estilo**: las pruebas buscan por rol y nombre accesible. No uses `text-transform` en encabezados ni botones con nombre que las pruebas consulten.
6. **Tablas anchas**: envuelve el contenedor con scroll en `ScrollArea` (`components/scroll-area.tsx`) y no en un `div` suelto: es enfocable (`tabIndex=0`, `role="group"`, nombre con `scrollCopy.label`) para desplazarlo con teclado. La auditoría con axe de `apps/web/e2e/accessibility.e2e.ts` falla si un contenedor desplazable no se puede enfocar.
7. **Nombre accesible = texto visible**: si un control tiene `aria-label`, debe empezar con (o contener) su texto visible (WCAG 2.5.3). Lo decorativo va con `aria-hidden` o en CSS (como la «C» del logo, `.brand-mark::before`).

## Títulos

- **Un `h1` visible por pantalla.** Inicio (`HomeScreen`), «Resumen» (`TournamentSummary`) y «Crear torneo» (el asistente: «Crea tu torneo», con sus pasos como `h2`) tienen el suyo. En las demás pantallas lo pone `app.tsx` en `.page-title` (`#page-title`), debajo de las pestañas del torneo:
  - Biblioteca: «Mis torneos». La biblioteca sólo muestra su `h2` «Biblioteca de torneos» en el inicio, donde es una sección más (`TournamentLibrary showHeading`); en «Mis torneos» no hay `h2` y la región se llama «Mis torneos».
  - Torneo: el nombre del torneo va como contexto (`.page-title-context`, en Inter) y el título es la sección («Partidos», «Tabla»…). En herramientas el `h1` es «Herramientas» y cada herramienta lleva su `h2` («Decisiones deportivas», etc.). El nombre accesible sigue siendo «Torneo · Sección».
  - Sin títulos ocultos que repitan uno visible, y sin títulos repetidos: el tablero del torneo ya no repite su nombre y el inicio de herramientas no repite «Herramientas» (sus grupos son `h2` y cada herramienta `h3`).
- **Escala** (en `base.css`, para todo el sitio): `h1` 32–48 px, `h2` 26 px y `h3` 21 px, en Barlow Condensed; `h4`–`h6` en Inter 15 px negrita. Las pantallas sólo ajustan márgenes y color de sus títulos, nunca tamaño ni familia.
- **Barlow Condensed sólo en `h1`–`h3` y cifras** (`--font-num`: puntos, marcadores, contadores, años). Lo demás va en Inter, incluidos nombres de clubes y etiquetas. Única excepción: la marca «cancha.» de la barra superior.
- Los títulos que reciben el foco por código al cambiar de pantalla (`tabindex="-1"`) no muestran el anillo: no son controles.

## Etiquetas superiores (eyebrow)

- Como máximo **una `.eyebrow` por sección**, encima de su título. Su texto ya está en mayúsculas en el código; no imites la etiqueta con `text-transform` en otros elementos.
- El contexto de una tarjeta dentro de una sección (país, categoría, temporada) usa `.card-context`, sin mayúsculas: tarjetas del archivo histórico y del panel del universo, y tarjeta de campeón.
- Se quitaron «TORNEO ACTIVO · CALENDARIO» del tablero del torneo y «TUS COMPETICIONES» de «Mis torneos» (sigue en el inicio, junto al `h2` de la biblioteca). El tipo de torneo de cada tarjeta de la biblioteca (`.tournament-type`) ya no va en mayúsculas.

## Botones

Tres niveles. Cada pantalla tiene **como máximo un primario**.

| Nivel | Clases | Aspecto | Uso |
| --- | --- | --- | --- |
| Primario | `.primary-button`, `.small-action.primary-library-action`, `.library-create-button` | Relleno `--primary`, texto `--on-primary` | La acción principal de la pantalla: «Probar con un ejemplo», «Continuar con…», «Crear o importar torneo», «Simular», «Siguiente» del asistente, confirmar en un diálogo. |
| Secundario | `.btn-secondary` (junto a `.small-action` en los compactos), `.next-match-button`, `.home-country-option`, `.library-create-button-secondary`, botones de los centros sin `.small-action` y todo `.small-action[type="submit"]` | Contorno `--line-strong` sobre fondo transparente; al pasar el puntero, borde `--primary` y fondo `--surface-3` (nunca relleno verde) | Acciones que guardan, confirman o revisan dentro de una sección: «Guardar» de cada partido, «Simular fecha», «Volver al torneo activo» o «Abrir» en la tarjeta de la biblioteca, «Revisar…», «Confirmar…», «Guardar…». |
| Terciario | `.small-action` (por defecto), `.small-action.secondary-action` (en `--fg-soft`) y `.text-button` | Sólo texto `--accent-fg`, sin borde; al pasar el puntero, fondo `--surface-3` | Navegar, abrir otra herramienta, cancelar, cerrar, filtros y menús. |

- Peligro: `.small-action.danger-library-action` es un secundario con los colores `--danger-*`.
- Un terciario con `aria-pressed` o `aria-expanded` en `true` se marca con fondo `--surface-3` y borde `--line-strong`.
- La barra superior usa terciarios sobre `--top-bg`. Las pestañas del torneo (`.tournament-route-nav`) son texto con subrayado `--primary` en la actual; ya no son pastillas.
- Al agregar un botón: terciario por defecto. Súbelo a secundario si guarda o confirma algo, y a primario sólo si es *la* acción de la pantalla y no hay otro primario visible. `apps/web/e2e/cancha.e2e.ts` comprueba que hay una sola `.primary-button` en el inicio y en el resumen.

## Retroalimentación: avisos, carga, vacíos y confirmaciones

- **Avisos breves (toasts)**: `ToastProvider` y `useToast()` en `components/toast-region.tsx`; `App` envuelve la biblioteca con el proveedor. La región `.toast-region` está siempre montada con `aria-live="polite"` (abajo a la derecha; en móvil, a todo el ancho) y por encima de la hoja de detalle del partido (`--z-toast`). Sólo el botón «Cerrar aviso» recibe el puntero.
  - Éxito: `role="status"`, se cierra solo a los 6 s (`toastDurationMs`) y se pausa con el puntero o el foco. Un éxito nuevo reemplaza al anterior.
  - Error: `role="alert"`, queda hasta que se cierra. El mismo texto no se repite.
  - Se usan al **simular, guardar, importar, restaurar y eliminar** (`notify` en `app.tsx`; `announce` en `tournament-library.tsx`). Los mensajes que orientan (qué hacer a continuación, cambios externos) siguen en la pantalla. Sin proveedor (`useToast()` = `null`), los paneles muestran el mensaje en su lugar de siempre.
- **Carga**: `LoadingSkeleton` (`components/loading-skeleton.tsx`, variantes `table` y `list`) para los paneles diferidos de tablas y listas y la carga de la biblioteca. El texto «Cargando…» queda visible con `role="status"`; las barras son decorativas (`aria-hidden`) y su brillo usa `--skeleton-shimmer`.
- **Vacíos**: `EmptyState` (`components/empty-state.tsx`) dice qué falta y ofrece **una** acción sugerida (p. ej. «Ir a Partidos», «Quitar filtros», «Mostrar todos los partidos», «Crear mi primer torneo»). Con `announce` el texto se anuncia cuando aparece por un cambio de filtros.
- **Confirmaciones sólo para lo destructivo**: `ConfirmationDialog` al eliminar un torneo y al **reemplazar resultados** (simular con «Volver a simularlos» si hay resultados en la selección, o «Simular» en un partido que ya tiene resultado). Los textos están en `feedbackCopy` de `copy.ts`. Lo que no borra datos (simular pendientes, guardar, importar sin conflicto) no pide confirmación: se informa con un aviso.

## Espaciado y cajas

- Entre secciones de una pantalla, `--section-gap` (`.workspace`); entre bloques de una sección, `--stack-gap` (tablero, resumen y barra de herramientas del torneo).
- **Una caja por nivel.** El panel del torneo (`.workspace > .preview-panel`) ya no tiene borde ni fondo: sus secciones (simulación, fecha, tabla) son las tarjetas. Dentro de una tarjeta, los grupos se separan con espacio o una línea, no con otra caja: `.fixture-list-controls` y `.matchday-navigation` no tienen caja, y «Acceso rápido» (`.next-match-navigation`) es sólo una barra lateral.

## Contraste del amarillo sobre verde

| Par | Oscuro | Claro | Resultado |
| --- | --- | --- | --- |
| Anillo `--focus` directo sobre `--primary` (antes) | 1,49:1 | 1,02:1 | No cumplía 3:1 |
| Anillo `--focus` sobre `--focus-gap` | 12,5:1 | 4,9:1 | Cumple |
| `--focus-gap` sobre `--primary` | 8,4:1 | 5,0:1 | Cumple |
| `--floodlight` sobre `--pitch-light` / `--pitch-dark` (ilustraciones) | 5,4:1 / 6,9:1 | igual | Cumple |
| `--highlight-fg` sobre `--surface-3` (tinte verde) | 9,5:1 | 5,9:1 | Cumple |

- El foco es doble (`base.css`): una sombra de 2 px en `--focus-gap` y, por fuera, el anillo de 2 px en `--focus`, así se ve también sobre los botones verdes. Las pantallas ya no redefinen el foco.
- **Vista del torneo en móvil (≤ 560 px, `useCompactViewport`)**: para que el primer partido de «Partidos» se vea sin desplazarse a 375 × 812, la confirmación «Cambio guardado en este dispositivo…» no ocupa espacio fijo (es un aviso breve, salvo que la acción ya haya dado el suyo), «Ver calendario», «Programar calendario», «Pendientes de la temporada» e «Historial de actividad» van en el desplegable «Herramientas» (`.view-tools-menu`, se cierra al elegir o con Escape; flecha dibujada con bordes para no entrar en el nombre accesible), la descripción del formato queda en «Más información» y «Acceso rápido» se reduce a una fila sin la etiqueta. El quiebre es el mismo que el de las pestañas en grilla: si cambias uno, cambia el otro.
- «Ver fuente ↗» (`.official-source-link a`) tiene un área táctil de al menos 24 px (WCAG 2.5.8) sin cambiar el tamaño del texto.
- «Ir al partido» dejó el relleno amarillo (`--highlight`) porque competía con el primario verde; ahora es secundario. El amarillo queda para marcar (barra de «Acceso rápido» y de «Próximo paso», columna de puntos, zona de campeón), no para acciones.

## Inicio

`HomeScreen` (`components/home-screen.tsx`, textos en `homeCopy` de `copy.ts`) reemplaza la antigua portada `.hero`. Bienvenida: `.home-intro` (único `h1`), `.home-paths` (tres `.home-path`; el de ejemplo, `.home-path-featured`, lleva la única `.primary-button`) y `.home-steps` con ilustraciones SVG (`.home-step-art`) pintadas con los tokens de cancha (`--pitch-*`, `--chalk*`, `--floodlight`), iguales en ambos temas. Regreso: `.home-continue` con «Continuar con…» como acción primaria; el botón «Crear o importar torneo» de la biblioteca pasa a secundario (`.library-create-button-secondary`).

## Layout del torneo

La ruta inicial del torneo es «Resumen»: muestra el título, datos básicos, el próximo paso, avance, una tabla compacta y los últimos resultados y próximos partidos. La tabla completa vive en «Tabla». Cada tabla de «Tabla» (la elegida en «Tabla que quieres consultar» y cada grupo continental) tiene «Descargar imagen» (botón secundario, texto en `standingsImageCopy` de `copy.ts`): `presentation/standings-image.ts`, cargado al pulsar, arma los datos con `buildStandingsImageData` (posición, club, PJ, DIF, PTS y zona con `classifyPosition`, como la tabla) y los dibuja en un canvas con los tokens del tema vigente; el PNG se llama `tabla-<torneo>-<tabla>-AAAA-MM-DD.png`. Los controles de simulación y los editores de partidos viven en «Partidos»; «Herramientas → Ver calendario» mantiene la vista de calendario.

`app.tsx` agrupa las secciones de tabla, partidos y herramientas en `.tournament-board` (`.board-controls`, `.board-extra`, `.board-standings` y `.board-fixtures`, sólo `div` con clase). Cada sección ocupa el ancho disponible; la vista inicial de resumen usa `.tournament-summary` y su grilla adaptable.

La tabla de posiciones (`StandingsTable`, `.standings-table`) mantiene todas las columnas. Hasta 760 px, `#` y el equipo quedan fijos a la izquierda y `Pts` a la derecha; el resto se desplaza dentro de `.standings-scroll` (hasta 420 px la columna del equipo se angosta). La leyenda de zonas va plegada en `.standings-legend-disclosure` («Zonas de la tabla»). Los empates sin resolver se muestran con un ícono `!` junto al título (`.standings-tie-info`, desplegable con la explicación) y la misma marca, sólo en CSS, delante del nombre de cada equipo afectado (`.standing-tied`), para no cambiar el texto de la celda.

En «Partidos», `.fixture-list-controls` permite recorrer una fecha a la vez y filtrar todos, pendientes o jugados. Cada fila conserva los nombres de local y visita junto al ingreso directo del marcador; «Simular» y «Detalle» quedan dentro del menú de acciones del encuentro.

## Agregar una zona de clasificación

1. Agrega `--zone-<zona>`, `--zone-<zona>-tint` y `--zone-<zona>-fg` en los tres bloques de `tokens.css`.
2. Agrega en `styles.css` la fila `.standings-table tbody tr.standing-<zona>` (variables `--zone` y `--zone-fg` y el fondo) y `.standing-legend-<zona>::before`.
