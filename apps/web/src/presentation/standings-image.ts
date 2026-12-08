import type { TournamentPlacementRules } from "@cancha/core/domain/entities/tournament";
import {
  classifyPosition,
  type PlacementClassification,
} from "@cancha/core/domain/services/placement-classification";
import type { TeamStanding } from "@cancha/core/domain/services/standings";
import { standingsImageCopy } from "./copy";
import { downloadBlob } from "./download-text";

/**
 * Imagen PNG de una tabla de posiciones: posición, club, PJ, DIF y PTS con los colores de zona,
 * el nombre del torneo y la fecha. `buildStandingsImageData` arma los datos (puro, se prueba
 * sin DOM); `downloadStandingsImage` los dibuja en un canvas con los tokens del tema actual.
 */

export interface StandingsImageRow {
  readonly position: number;
  readonly teamName: string;
  readonly played: number;
  readonly goalDifference: string;
  readonly points: number;
  readonly zone?: PlacementClassification;
}

export interface StandingsImageZone {
  readonly zone: PlacementClassification;
  readonly label: string;
}

export interface StandingsImageData {
  readonly title: string;
  readonly heading: string;
  readonly dateLabel: string;
  readonly rows: readonly StandingsImageRow[];
  /** Zonas presentes en la tabla, en el orden en que aparecen. */
  readonly zones: readonly StandingsImageZone[];
  readonly fileName: string;
}

export interface StandingsImageInput {
  readonly tournamentName: string;
  readonly heading?: string;
  readonly standings: readonly TeamStanding[];
  readonly placementRules?: TournamentPlacementRules;
  readonly now?: Date;
}

const monthNames = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
] as const;

function formatLongDate(date: Date): string {
  return `${date.getDate()} de ${monthNames[date.getMonth()]} de ${date.getFullYear()}`;
}

function isoDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function slug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function buildStandingsImageData({
  tournamentName,
  heading,
  standings,
  placementRules,
  now = new Date(),
}: StandingsImageInput): StandingsImageData {
  const resolvedHeading = heading ?? standingsImageCopy.defaultHeading;
  const rows = standings.map((standing, index): StandingsImageRow => ({
    position: index + 1,
    teamName: standing.teamName,
    played: standing.played,
    goalDifference: standing.goalDifference > 0 ? `+${standing.goalDifference}` : String(standing.goalDifference),
    points: standing.points,
    zone: placementRules ? classifyPosition(index + 1, standings.length, placementRules) : undefined,
  }));
  const zones = [...new Set(rows.flatMap(({ zone }) => zone ? [zone] : []))]
    .map((zone) => ({ zone, label: standingsImageCopy.zones[zone] }));
  const nameParts = [tournamentName, heading].filter((part): part is string => Boolean(part)).map(slug);
  return {
    title: tournamentName,
    heading: resolvedHeading,
    dateLabel: standingsImageCopy.date(formatLongDate(now)),
    rows,
    zones,
    fileName: `tabla-${[...nameParts, isoDate(now)].filter(Boolean).join("-")}.png`,
  };
}

interface ZoneColors { readonly bar: string; readonly tint: string; readonly fg: string }

interface StandingsImageTheme {
  readonly background: string;
  readonly surface: string;
  readonly fg: string;
  readonly fgSoft: string;
  readonly muted: string;
  readonly line: string;
  readonly accent: string;
  readonly fontBody: string;
  readonly fontDisplay: string;
  readonly fs: { readonly xs: number; readonly sm: number; readonly md: number; readonly lg: number; readonly xl: number; readonly title: number };
  readonly space: { readonly s1: number; readonly s2: number; readonly s3: number; readonly s4: number; readonly s6: number };
  readonly radius: number;
  readonly zones: Readonly<Record<PlacementClassification, ZoneColors>>;
}

const zoneTokens: Readonly<Record<PlacementClassification, string>> = {
  champion: "champion",
  libertadores: "libertadores",
  "libertadores-qualifying": "libertadores-qualifying",
  sudamericana: "sudamericana",
  playoff: "playoff",
  "relegation-playoff": "relegation-playoff",
  relegation: "relegation",
};

/** Lee los tokens de `tokens.css` tal como los resuelve el tema actual en `element`. */
function readTheme(element: Element): StandingsImageTheme {
  const style = getComputedStyle(element);
  const token = (name: string) => style.getPropertyValue(name).trim();
  const size = (name: string) => Number.parseFloat(token(name)) || 0;
  const zones = Object.fromEntries(Object.entries(zoneTokens).map(([zone, name]) => [zone, {
    bar: token(`--zone-${name}`),
    tint: token(`--zone-${name}-tint`),
    fg: token(`--zone-${name}-fg`),
  }])) as Record<PlacementClassification, ZoneColors>;
  return {
    background: token("--surface-2"),
    surface: token("--surface"),
    fg: token("--fg"),
    fgSoft: token("--fg-soft"),
    muted: token("--muted"),
    line: token("--line"),
    accent: token("--primary"),
    fontBody: token("--font-body"),
    fontDisplay: token("--font-display"),
    fs: {
      xs: size("--fs-2xs"),
      sm: size("--fs-sm"),
      md: size("--fs-md"),
      lg: size("--fs-lg"),
      xl: size("--fs-xl"),
      title: size("--fs-3xl"),
    },
    space: {
      s1: size("--space-1"),
      s2: size("--space-2"),
      s3: size("--space-3"),
      s4: size("--space-4"),
      s6: size("--space-6"),
    },
    radius: size("--radius-md"),
    zones,
  };
}

/** Ancho lógico de la imagen; se dibuja al doble para que se vea nítida en pantallas densas. */
const imageWidth = 640;
const imageScale = 2;

function fitText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (context.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && context.measureText(`${text.slice(0, end)}…`).width > maxWidth) end -= 1;
  return `${text.slice(0, end)}…`;
}

function drawStandingsImage(data: StandingsImageData, theme: StandingsImageTheme, canvas: HTMLCanvasElement): boolean {
  const { fs, space } = theme;
  const padding = space.s6;
  const rowHeight = fs.md * 2.4;
  const headerHeight = fs.xs * 2.6;
  const barWidth = space.s1;
  const numberColumn = fs.lg * 3.2;
  const titleBlock = fs.title * 1.15 + space.s2 + fs.lg * 1.3 + space.s1 + fs.sm * 1.3;
  const tableTop = padding + titleBlock + space.s6;
  const tableBottom = tableTop + headerHeight + rowHeight * data.rows.length;

  const legendItems = data.zones;
  const legendLineHeight = fs.sm * 1.8;
  const measure = canvas.getContext("2d");
  if (!measure) return false;
  measure.font = `500 ${fs.sm}px ${theme.fontBody}`;
  const swatch = fs.sm;
  const legendLines: { item: StandingsImageZone; x: number; line: number }[] = [];
  let cursor = padding;
  let line = 0;
  for (const item of legendItems) {
    const itemWidth = swatch + space.s2 + measure.measureText(item.label).width + space.s4;
    if (cursor + itemWidth > imageWidth - padding && cursor > padding) {
      line += 1;
      cursor = padding;
    }
    legendLines.push({ item, x: cursor, line });
    cursor += itemWidth;
  }
  const legendHeight = legendItems.length > 0 ? space.s4 + (line + 1) * legendLineHeight : 0;
  const footerHeight = space.s4 + fs.xs * 1.4;
  const height = Math.ceil(tableBottom + legendHeight + footerHeight + padding);

  canvas.width = imageWidth * imageScale;
  canvas.height = height * imageScale;
  const context = canvas.getContext("2d");
  if (!context) return false;
  context.scale(imageScale, imageScale);
  context.textBaseline = "middle";

  context.fillStyle = theme.background;
  context.fillRect(0, 0, imageWidth, height);
  context.fillStyle = theme.accent;
  context.fillRect(0, 0, imageWidth, space.s1);

  let y = padding + fs.title * 0.6;
  context.fillStyle = theme.fg;
  context.font = `700 ${fs.title}px ${theme.fontDisplay}`;
  context.textAlign = "left";
  context.fillText(fitText(context, data.title, imageWidth - padding * 2), padding, y);
  y += fs.title * 0.55 + space.s2 + fs.lg * 0.65;
  context.fillStyle = theme.fgSoft;
  context.font = `600 ${fs.lg}px ${theme.fontBody}`;
  context.fillText(fitText(context, data.heading, imageWidth - padding * 2), padding, y);
  y += fs.lg * 0.65 + space.s1 + fs.sm * 0.65;
  context.fillStyle = theme.muted;
  context.font = `400 ${fs.sm}px ${theme.fontBody}`;
  context.fillText(data.dateLabel, padding, y);

  const right = imageWidth - padding;
  const pointsX = right - space.s3;
  const differenceX = pointsX - numberColumn;
  const playedX = differenceX - numberColumn;
  const positionX = padding + barWidth + space.s3;
  const teamX = positionX + fs.lg * 2;
  const teamMaxWidth = playedX - numberColumn + space.s3 - teamX;

  context.fillStyle = theme.surface;
  context.beginPath();
  context.roundRect(padding, tableTop, imageWidth - padding * 2, tableBottom - tableTop, theme.radius);
  context.fill();
  context.save();
  context.beginPath();
  context.roundRect(padding, tableTop, imageWidth - padding * 2, tableBottom - tableTop, theme.radius);
  context.clip();

  const headerY = tableTop + headerHeight / 2;
  context.fillStyle = theme.muted;
  context.font = `600 ${fs.xs}px ${theme.fontBody}`;
  context.textAlign = "left";
  context.fillText(standingsImageCopy.columns.position, positionX, headerY);
  context.fillText(standingsImageCopy.columns.team.toUpperCase(), teamX, headerY);
  context.textAlign = "right";
  context.fillText(standingsImageCopy.columns.played, playedX, headerY);
  context.fillText(standingsImageCopy.columns.goalDifference, differenceX, headerY);
  context.fillText(standingsImageCopy.columns.points, pointsX, headerY);

  data.rows.forEach((row, index) => {
    const top = tableTop + headerHeight + rowHeight * index;
    const middle = top + rowHeight / 2;
    const zone = row.zone ? theme.zones[row.zone] : undefined;
    if (zone) {
      context.fillStyle = zone.tint;
      context.fillRect(padding, top, imageWidth - padding * 2, rowHeight);
      context.fillStyle = zone.bar;
      context.fillRect(padding, top, barWidth, rowHeight);
    }
    context.fillStyle = theme.line;
    context.fillRect(padding, top, imageWidth - padding * 2, 1);

    context.textAlign = "left";
    context.fillStyle = zone?.fg ?? theme.muted;
    context.font = `700 ${fs.lg}px ${theme.fontDisplay}`;
    context.fillText(String(row.position), positionX, middle);
    context.fillStyle = theme.fg;
    context.font = `500 ${fs.md}px ${theme.fontBody}`;
    context.fillText(fitText(context, row.teamName, teamMaxWidth), teamX, middle);
    context.textAlign = "right";
    context.fillStyle = theme.fgSoft;
    context.font = `600 ${fs.lg}px ${theme.fontDisplay}`;
    context.fillText(String(row.played), playedX, middle);
    context.fillText(row.goalDifference, differenceX, middle);
    context.fillStyle = theme.fg;
    context.font = `800 ${fs.xl}px ${theme.fontDisplay}`;
    context.fillText(String(row.points), pointsX, middle);
  });
  context.restore();

  const legendTop = tableBottom + space.s4;
  context.font = `500 ${fs.sm}px ${theme.fontBody}`;
  context.textAlign = "left";
  for (const { item, x, line: itemLine } of legendLines) {
    const middle = legendTop + itemLine * legendLineHeight + legendLineHeight / 2;
    const colors = theme.zones[item.zone];
    context.fillStyle = colors.bar;
    context.fillRect(x, middle - swatch / 2, swatch, swatch);
    context.fillStyle = theme.fgSoft;
    context.fillText(item.label, x + swatch + space.s2, middle);
  }

  context.fillStyle = theme.muted;
  context.font = `600 ${fs.xs}px ${theme.fontBody}`;
  context.textAlign = "right";
  context.fillText(standingsImageCopy.footer, right, height - padding - fs.xs * 0.7);
  return true;
}

async function waitForFonts() {
  try {
    await document.fonts?.ready;
  } catch {
    // Sin fuentes cargadas, el canvas usa las de respaldo de la pila de tokens.
  }
}

/**
 * Dibuja la tabla con los tokens del tema vigente en `themeElement` y descarga el PNG.
 * Lanza si el navegador no puede crear la imagen.
 */
export async function downloadStandingsImage(data: StandingsImageData, themeElement: Element): Promise<void> {
  await waitForFonts();
  const canvas = document.createElement("canvas");
  if (!drawStandingsImage(data, readTheme(themeElement), canvas)) {
    throw new Error(standingsImageCopy.failed);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error(standingsImageCopy.failed);
  downloadBlob(data.fileName, blob);
}
