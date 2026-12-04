import type { IRandomSource } from "jl-sprt-core";

/**
 * Las personas que dirigen una institución (docs/GESTION.md §4; plan SPORTS_MANAGEMENT
 * etapa 1, paso 4).
 *
 * Como el cuerpo técnico (jl-sprt-match: docs/ATENCION.md, docs/ESTILO.md), deciden con
 * capacidades, juicio (sesgos) y personalidad:
 *
 * - **Capacidades** (0–100): evaluar jugadores, planificar, negociar, manejar la plata,
 *   conducir.
 * - **Juicio:** sesgos al estimar a un jugador: por familia de capacidades (como el
 *   entrenador), por edad (prefiere jóvenes o veteranos), por origen (los de la casa o
 *   los de afuera); y cuánto pesa la última temporada al juzgar (sobrerreacción).
 * - **Personalidad** (0–1): terquedad (mantener sus sesgos a toda costa), lealtad (apego a
 *   lo que tiene), paciencia, aversión al riesgo, apertura a lo nuevo.
 *
 * Roles: el **presidente** existe siempre; el **director deportivo**, solo cuando el
 * deporte de su país ya es profesional (antes, lo deportivo lo deciden el presidente y el
 * entrenador principal).
 *
 * Los rangos de los generados se fijaron al diseñar; no hay datos con que calibrarlos.
 */

export type DirectorRole = 'president' | 'sporting-director';

export const DIRECTOR_CAPACITIES = ['playerEvaluation', 'planning', 'negotiation', 'financialManagement', 'leadership'] as const;
export type DirectorCapacity = typeof DIRECTOR_CAPACITIES[number];

export const PLAYER_FAMILIES = ['physical', 'technical', 'cognitive', 'psychological'] as const;
export type PlayerFamily = typeof PLAYER_FAMILIES[number];

export interface IDirectorJudgment {
  /** Puntos que suma o resta a lo que estima de cada familia (todos los jugadores). */
  familyBias: Record<PlayerFamily, number>;
  /** Puntos por año de diferencia con los 26: > 0 sobrevalora al joven, < 0 al veterano. */
  ageBias: number;
  /** Puntos que suma a los de la casa (formados en la institución); < 0, prefiere a los de afuera. */
  originBias: number;
  /** Peso de la última temporada al juzgar resultados (0 = mira la historia larga, 1 = solo la última). */
  recency: number;
  /** Cuánto le pesa lo que dicen los medios de un jugador (0–1; mediaAmbience.ts). */
  mediaSusceptibility: number;
}

export interface IDirectorPersonality {
  /**
   * Terquedad: tener una idea (un sesgo) y mantenerla a toda costa. El terco no corrige sus
   * sesgos con lo que ve, confía en su ojo más que en el cuerpo técnico, actualiza lento lo
   * que cree de un jugador, defiende sus fichajes y copia tarde lo que hacen los demás.
   */
  commitment: number;
  /** Cuánto espera antes de despedir a un entrenador o soltar a un juvenil. */
  patience: number;
  /** Prefiere lo seguro (el veterano conocido) a lo incierto (el juvenil, el fichaje caro). */
  riskAversion: number;
  /** Qué tan pronto adopta las prácticas nuevas de su época. */
  openness: number;
  /**
   * Lealtad: apego a lo que ya tiene (sus jugadores, su entrenador). No es terquedad: el leal
   * puede ver bien que otro es mejor y quedarse igual con el suyo.
   */
  loyalty: number;
}

export interface IDirector {
  id: string;
  name: string;
  birthYear: number;
  capacities: Record<DirectorCapacity, number>;
  judgment: IDirectorJudgment;
  personality: IDirectorPersonality;
}

/** Un cargo de una persona en una institución. `to` = última temporada (sin `to`, sigue). */
export interface IDirectorTenure {
  personId: string;
  role: DirectorRole;
  institutionId: string;
  from: number;
  to?: number;
}

export interface IDirectorDrawOptions {
  id: string;
  name?: string;
  /** Nivel medio de sus capacidades (cada una, nivel + N(0, 6²)). */
  level: number;
  /** Temporada en que se genera (para su año de nacimiento). */
  season: number;
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());
/** Triangular en [0, 1] con moda 0.5: la mayoría, moderados; algunos, extremos. */
const tri = (r: () => number): number => (r() + r()) / 2;

/**
 * Genera una persona para dirigir. Con su propia fuente de azar (`random`), así el resto
 * del mundo no cambia.
 *
 * | Qué | Cómo se sortea |
 * |---|---|
 * | Edad | 35–70 (uniforme) |
 * | Capacidades | nivel + N(0, 6²), en [1, 100] |
 * | Sesgo por familia | N(0, 3²) puntos |
 * | Sesgo por edad | N(0, 0.4²) puntos por año |
 * | Sesgo por origen | N(0, 2²) puntos |
 * | Peso de la última temporada | 0.2–0.8 (triangular) |
 * | Personalidad | cada rasgo triangular en [0, 1], moda 0.5 |
 * | Susceptibilidad a los medios | triangular en [0, 1], moda 0.5 (se sortea al final: lo demás no cambia) |
 * | Lealtad | triangular en [0, 1], moda 0.5 (después de la susceptibilidad, por lo mismo) |
 */
export function drawDirector(random: IRandomSource, opts: IDirectorDrawOptions): IDirector {
  const r = random.next;
  const age = 35 + 35 * r();
  const capacities = Object.fromEntries(
    DIRECTOR_CAPACITIES.map((c) => [c, clamp(opts.level + 6 * gauss(r), 1, 100)]),
  ) as Record<DirectorCapacity, number>;
  const familyBias = Object.fromEntries(PLAYER_FAMILIES.map((f) => [f, 3 * gauss(r)])) as Record<PlayerFamily, number>;
  const judgment = { familyBias, ageBias: 0.4 * gauss(r), originBias: 2 * gauss(r), recency: 0.2 + 0.6 * tri(r), mediaSusceptibility: 0 };
  const personality = { commitment: tri(r), patience: tri(r), riskAversion: tri(r), openness: tri(r), loyalty: 0.5 };
  judgment.mediaSusceptibility = tri(r);
  personality.loyalty = tri(r);
  return { id: opts.id, name: opts.name ?? opts.id, birthYear: Math.floor(opts.season - age), capacities, judgment, personality };
}

export function directorAge(d: IDirector, season: number): number {
  return season - d.birthYear;
}

/** Lo que se sabe de un jugador para estimar una de sus capacidades. */
export interface IPlayerObservation {
  /** Valor real de la capacidad. */
  value: number;
  family: PlayerFamily;
  age: number;
  /** Formado en la institución que evalúa. */
  homegrown: boolean;
}

/** Ruido (desvío) de la estimación según la capacidad de evaluar: 12 con 0, 7 con 50, 2 con 100. */
export function evaluationNoise(d: IDirector): number {
  return 12 - 0.1 * d.capacities.playerEvaluation;
}

/** El sesgo (sin ruido) con que la persona ve esa capacidad de ese jugador. */
export function judgmentBias(d: IDirector, o: Omit<IPlayerObservation, 'value'>): number {
  const j = d.judgment;
  return j.familyBias[o.family] + j.ageBias * (26 - o.age) + (o.homegrown ? j.originBias : 0);
}

/**
 * Lo que la persona estima de una capacidad de un jugador: el valor real más su sesgo y
 * un ruido que baja con su capacidad de evaluar. `random` lo da quien observa (una fuente
 * por observación, así es reproducible).
 */
export function estimateCapacity(d: IDirector, o: IPlayerObservation, random: () => number): number {
  return o.value + judgmentBias(d, o) + evaluationNoise(d) * gauss(random);
}

/**
 * Quién decide lo deportivo: el director deportivo si lo hay; si no, el presidente.
 */
export function sportingDecisionMaker(m: { president: IDirector; sportingDirector?: IDirector }): IDirector {
  return m.sportingDirector ?? m.president;
}

/** Cuánto corrige por temporada sus sesgos al estimar quien no es nada terco. */
export const BIAS_LEARNING = 0.15;

/**
 * Lo que aprende de una temporada: lo que vio contradice sus sesgos al estimar (por familia y
 * por edad) y los corrige en parte, salvo que sea terco: 15 % por temporada con terquedad 0,
 * nada con 1. El sesgo de origen no se corrige: es una preferencia, no un error.
 */
export function learnFromSeason(d: IDirector): void {
  const k = 1 - BIAS_LEARNING * (1 - Math.min(1, Math.max(0, d.personality.commitment)));
  for (const f of PLAYER_FAMILIES) d.judgment.familyBias[f] *= k;
  d.judgment.ageBias *= k;
}

/**
 * Cuánto confía en su propio ojo frente a lo que le informa el cuerpo técnico (1 con
 * terquedad 0.5; 4 con 1; 0.25 con 0).
 */
export function ownEyeTrust(d: IDirector): number {
  return 4 ** (2 * (Math.min(1, Math.max(0, d.personality.commitment)) - 0.5));
}
