import type { IInformationAccess } from "jl-sprt-core";

/**
 * Tecnología, comunicación y globalización (docs/MUNDO_EXTERIOR.md §Tecnología; plan
 * SPORTS_MANAGEMENT, paso 4b).
 *
 * El mundo inventa: cada hito llega cuando el ingreso de la frontera mundial cruza su
 * umbral (no hay fechas; si el mundo crece más lento, llega más tarde). Tres ejes:
 *
 * - **Medios:** radio, televisión, grabación de video, internet. Deciden cuánto se puede
 *   ver de un rival sin viajar a verlo.
 * - **Transporte:** motor, aviación comercial, aviación masiva. Deciden hasta dónde se
 *   puede ir a ver jugadores y traerlos.
 * - **Datos:** estadística básica, análisis de video, datos por computadora, seguimiento
 *   (tracking). Deciden la calidad del análisis.
 *
 * Cada país accede a lo inventado con atraso: se difunde más rápido cuanto más rico
 * (relativo a la frontera) y más abierto es (`IPolityRegime.openness`). Eso lo lleva
 * `Polity`; acá están los hitos y las cuentas.
 *
 * Umbrales, pesos y velocidades fijados al diseñar (con la frontera en 10 en 2180 y
 * creciendo 1.5 % por año, los hitos caen en fechas parecidas a las del mundo real
 * corridas 280 años); no hay datos con que calibrarlos.
 */

export const TECHNOLOGY_AXES = ['media', 'transport', 'data'] as const;
export type TechnologyAxis = typeof TECHNOLOGY_AXES[number];

/** Nivel de cada eje (0–1): la parte de sus hitos ya disponible. */
export type ITechnologyLevels = Record<TechnologyAxis, number>;

export interface ITechnologyMilestone {
  id: string;
  name: string;
  axis: TechnologyAxis;
  /** Ingreso de la frontera mundial con que empieza a existir. */
  frontier: number;
}

/**
 * Los hitos. Cada uno se completa entre su umbral y 1.25 veces su umbral (≈ 15 años con
 * la frontera creciendo 1.5 %). Con frontera 10 en 2180: ~2205 radio, ~2235 televisión,
 * ~2260 video, ~2285 internet.
 */
export const TECHNOLOGY_MILESTONES: readonly ITechnologyMilestone[] = [
  { id: 'radio', name: 'Radio', axis: 'media', frontier: 14.5 },
  { id: 'television', name: 'Televisión', axis: 'media', frontier: 22.8 },
  { id: 'video', name: 'Grabación de video', axis: 'media', frontier: 33 },
  { id: 'internet', name: 'Internet', axis: 'media', frontier: 48 },
  { id: 'motor', name: 'Transporte a motor', axis: 'transport', frontier: 12.5 },
  { id: 'aviation', name: 'Aviación comercial', axis: 'transport', frontier: 21 },
  { id: 'mass-aviation', name: 'Aviación masiva', axis: 'transport', frontier: 28.5 },
  { id: 'statistics', name: 'Estadística básica', axis: 'data', frontier: 8 },
  { id: 'video-analysis', name: 'Análisis de video', axis: 'data', frontier: 35.6 },
  { id: 'computer-data', name: 'Datos por computadora', axis: 'data', frontier: 41.5 },
  { id: 'tracking', name: 'Seguimiento (tracking)', axis: 'data', frontier: 56 },
];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** 0 en a, 1 en b, suave en el medio. */
export const smoothstep = (x: number, a: number, b: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Cuánto de un hito existe en el mundo con ese ingreso de frontera (0–1). */
export function milestoneLevel(m: ITechnologyMilestone, frontierIncome: number): number {
  return smoothstep(frontierIncome, m.frontier, 1.25 * m.frontier);
}

/** Lo inventado en el mundo con ese ingreso de frontera: cada eje, la media de sus hitos. */
export function worldTechnology(frontierIncome: number): ITechnologyLevels {
  const out = { media: 0, transport: 0, data: 0 } as ITechnologyLevels;
  for (const axis of TECHNOLOGY_AXES) {
    const ms = TECHNOLOGY_MILESTONES.filter((m) => m.axis === axis);
    out[axis] = ms.reduce((s, m) => s + milestoneLevel(m, frontierIncome), 0) / ms.length;
  }
  return out;
}

/**
 * Velocidad anual con que el país se acerca a lo inventado (fracción de la brecha):
 * 0.15 para uno rico (≥ 60 % de la frontera) y abierto; 0.018 para uno pobre y cerrado.
 */
export function diffusionRate(relativeIncome: number, openness: number): number {
  return 0.15 * (0.3 + 0.7 * clamp01(openness)) * (0.4 + 0.6 * clamp01(relativeIncome / 0.6));
}

/** Acceso inicial de un país: lo que hay en el mundo, menos cuanto más pobre. */
export function initialAccess(world: ITechnologyLevels, relativeIncome: number): ITechnologyLevels {
  const k = 0.5 + 0.5 * clamp01(relativeIncome / 0.6);
  return { media: k * world.media, transport: k * world.transport, data: k * world.data };
}

/** Un año de difusión: cada eje se acerca a lo inventado. */
export function diffuse(access: ITechnologyLevels, world: ITechnologyLevels, relativeIncome: number, openness: number): ITechnologyLevels {
  const rate = diffusionRate(relativeIncome, openness);
  const out = { ...access };
  for (const a of TECHNOLOGY_AXES) out[a] = Math.min(world[a], access[a] + rate * Math.max(0, world[a] - access[a]));
  return out;
}

/**
 * Lo que la tecnología del país le deja saber del rival a un cuerpo técnico
 * (jl-sprt-core: `IInformationAccess`):
 *
 * - **Partidos que puede estudiar:** sin grabación, 1 (el que se vio en vivo); crece con
 *   los medios (la televisión agrega poco, la grabación de video casi todo) hasta 20.
 * - **Techo de la calidad:** 0.25 sin medios ni datos; los medios suman hasta 0.45 y los
 *   datos hasta 0.3.
 */
export function informationAccessOf(access: ITechnologyLevels): IInformationAccess {
  const footage = 1 + 19 * smoothstep(access.media, 0.45, 0.95);
  return {
    maxFootage: Math.round(footage),
    qualityCap: Math.min(1, 0.25 + 0.45 * access.media + 0.3 * access.data),
  };
}

/** Hasta dónde llega la mirada de una institución para buscar jugadores. */
export type ScoutingRange = 'agglomeration' | 'country' | 'continent' | 'world';

/**
 * Alcance del scouting según el transporte (hasta que el mundo tenga coordenadas):
 * la propia ciudad sin transporte a motor; el país con él; el continente con aviación
 * comercial; el mundo con aviación masiva.
 */
export function scoutingRangeOf(access: ITechnologyLevels): ScoutingRange {
  const t = access.transport;
  return t >= 0.85 ? 'world' : t >= 0.55 ? 'continent' : t >= 0.2 ? 'country' : 'agglomeration';
}

/**
 * Qué prácticas puede adoptar una institución de un país con ese acceso: el análisis
 * del rival necesita medios que muestren al rival (algo de televisión); el scouting, ir
 * a ver (transporte a motor); el mercado internacional, aviación y un país abierto.
 * Las demás no dependen de la tecnología de este modelo.
 */
export function practiceAllowed(practice: string, access: ITechnologyLevels, openness: number): boolean {
  switch (practice) {
    case 'opponent-analysis': return access.media >= 0.3;
    case 'scouting': return access.transport >= 0.2;
    case 'international-market': return access.transport >= 0.4 && openness >= 0.3;
    default: return true;
  }
}
