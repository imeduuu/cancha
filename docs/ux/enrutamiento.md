# Enrutamiento de la web

La web usa la History API del navegador para gestionar rutas del lado del cliente. La arquitectura actual necesita navegación entre unas pocas pantallas de una sola SPA y no necesita anidamiento avanzado, loaders ni acciones de formulario propias de un framework de rutas. La History API evita sumar y mantener una dependencia; `pushState` guarda cada navegación y `popstate` restaura la vista al usar Atrás o Adelante.

## Rutas conectadas

- `/`: inicio. Sin torneos guardados muestra la bienvenida (qué es Cancha, tres caminos —«Importar una liga real», «Crear mi propio torneo», «Probar con un ejemplo»— y los tres pasos). Con torneos muestra «Continuar con [último torneo]» y la biblioteca; el torneo ya no se abre solo al recargar. Si la biblioteca no se pudo leer, muestra la biblioteca con sus herramientas de recuperación.
- `/torneos`: biblioteca.
- `/torneos/nuevo`: asistente «Crear torneo» en 4 pasos (cómo empezar, equipos, formato y desempates, revisar y crear). El paso es un borrador de la sesión, no forma parte de la ruta.
- `/torneos/:id` y `/torneos/:id/resumen`: torneo activo.
- `/torneos/:id/partidos`, `/tabla`, `/estadisticas` y `/plantel`: torneo activo en las vistas existentes.
- `/torneos/:id/herramientas/:herramienta`: vistas de herramientas en rutas propias. Las tarjetas de Herramientas abren `calendario`, `programacion`, `pendientes`, `decisiones`, `reglamentos`, `sorteos`, `incidencias`, `asociaciones`, `actividad`, `archivo`, `cierre`, `simulacion` o `diagnostico`; cada ruta ofrece «Volver a herramientas».
- `/cuenta`: cuenta y acceso.

Las secciones de tabla, estadísticas y plantel todavía forman parte del tablero existente; sus rutas preservan el torneo y permiten abrir directamente la vista actual. Esta conexión no cambia su composición visual.

Cada cambio de ruta actualiza el título del documento y lleva el foco al `h1` de la página. Si ese `h1` es solo para lectores de pantalla, al recibir el foco se muestra sobre la página para quien usa teclado, pero no intercepta toques ni clics (`pointer-events: none`): en móvil quedaba sobre las pestañas del torneo.

«Revisar y cerrar temporada» y «Archivo histórico» recuerdan la ruta desde la que se abrieron (por ejemplo, el calendario) y «Volver al contexto anterior» regresa a ella. Si se abrieron desde la tarjeta de Herramientas, vuelven a Herramientas. El origen se olvida en cuanto se navega a otra ruta. Vercel conserva las reglas de proxy para API y fuentes oficiales antes de la reescritura general de rutas a `index.html`.

