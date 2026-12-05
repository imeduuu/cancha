/**
 * Rutas que entiende la web. Cualquier otra muestra «Página no encontrada» (main.tsx).
 * apps/web/vercel.json sólo envía a index.html estas formas de ruta; el resto recibe
 * 404.html con estado 404 (vercel-config.test.mjs comprueba que ambas listas coinciden).
 */
export const tournamentSections = ["resumen", "partidos", "tabla", "estadisticas", "plantel", "herramientas"] as const;

const sections = tournamentSections.join("|");
const knownPathPatterns: readonly RegExp[] = [
  /^\/$/,
  /^\/(torneos|torneos\/nuevo|cuenta)\/?$/,
  // /torneos/<id>[/<sección>][/herramientas/<herramienta>]
  new RegExp(`^/torneos/[^/]+(/(${sections}))?/?$`),
  /^\/torneos\/[^/]+\/herramientas\/[a-z-]+\/?$/,
  // Enlace público de solo lectura (main.tsx → PublicTournament).
  /^\/share\/[A-Za-z0-9_-]{20,}\/?$/,
];

export function isKnownAppPath(pathname: string): boolean {
  return knownPathPatterns.some(pattern => pattern.test(pathname));
}
