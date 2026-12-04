import { drawCoachProfile } from "jl-sprt-match";
import type { IRandomSource, TypeCategory } from "jl-sprt-core";
import { evaluationNoise, type IDirector } from "./Directors";
import { MEDIA_PARAMS } from "./mediaAmbience";

/**
 * Los entrenadores como personas (plan SPORTS_MANAGEMENT etapa 2, paso 1; docs/GESTION.md §6.2).
 *
 * Un entrenador es una persona del mundo con un nivel; su perfil (capacidades, atención,
 * juicio) y su estilo salen de su id (jl-sprt-match `createCoachingStaff`), así es el mismo
 * en cualquier institución. Cada categoría de una institución tiene su entrenador principal
 * con un contrato hasta una temporada.
 *
 * - **Mercado** (generado hasta la etapa 3, como el de jugadores): cada vez que hay que
 *   decidir, unos candidatos por categoría (4 para la primera, 3 para la reserva, 2 para
 *   las formativas), con nivel N(base, 8²); la base es 50 en la primera, 46 en la reserva y
 *   42 en las formativas, y sube con el gasto en plantel de la institución (+3 por
 *   duplicación respecto de la mediana del país, ±6: los mejores van a donde hay plata).
 * - **Estimar a un entrenador:** quien decide lo ve con el ruido de su capacidad de evaluar
 *   (el mismo que con los jugadores) y, al de la primera, con la fama que le dan los medios.
 *   Al que ya trabaja en la institución lo conoce mejor (ruido × 0.6).
 * - **Renovar o cambiar:** cuando el contrato vence o el entrenador se retira (a los 70),
 *   quien decide compara al que está (más 2·compromiso puntos de continuidad) con los
 *   candidatos y se queda con el mejor estimado. Contrato de 1 + 2·paciencia temporadas
 *   (redondeado: 1 a 3).
 *
 * Números fijados al diseñar; no hay datos con que calibrarlos.
 */

export interface ICoach {
  id: string;
  name: string;
  birthYear: number;
  /** Nivel con que se generó (el de su perfil). */
  level: number;
  /** Lo que vale (la media de sus capacidades como entrenador principal). */
  quality: number;
  /** Con perfil (capacidades, atención, juicio y estilo de su id) o parejo en su nivel. */
  profile: boolean;
}

/** Un contrato de un entrenador principal en una categoría de una institución. */
export interface ICoachTenure {
  personId: string;
  institutionId: string;
  category: TypeCategory;
  from: number;
  /** Última temporada del contrato. */
  contractUntil: number;
  /** Última temporada que dirigió (sin valor: sigue). */
  to?: number;
  /** Por qué se fue. */
  exit?: 'replaced' | 'retired';
}

export const COACH_MARKET = {
  candidates: { S: 4, S23: 3, youth: 2 },
  base: { S: 50, S23: 46, youth: 42 },
  spread: 8,
  perDoubling: 3,
  cap: 6,
  retirementAge: 70,
  /** Ruido al estimar a quien ya trabaja en la institución, relativo al de un candidato. */
  knownNoise: 0.6,
  /** Puntos de continuidad por unidad de compromiso. */
  continuity: 2,
};

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());
const group = (c: TypeCategory): 'S' | 'S23' | 'youth' => (c === 'S' || c === 'S23' ? c : 'youth');

/** Lo que vale un entrenador principal: la media de sus capacidades (las de su perfil). */
export function coachQuality(c: Pick<ICoach, 'id' | 'level'>): number {
  const caps = drawCoachProfile(c.level, c.id).capacities;
  return (caps.tacticalKnowledge + caps.playerEvaluation + caps.trainingPlanning + caps.gameManagement + caps.leadership) / 5;
}

/** Genera un entrenador con perfil (edad 32–62). */
export function drawCoach(random: IRandomSource, opts: { id: string; level: number; season: number }): ICoach {
  const r = random.next;
  const level = clamp(opts.level, 1, 99);
  return {
    id: opts.id, name: opts.id, birthYear: Math.floor(opts.season - (32 + 30 * r())), level,
    quality: coachQuality({ id: opts.id, level }), profile: true,
  };
}

/** Los candidatos del mercado para una categoría. `levelShift`: lo que corre el gasto. */
export function coachCandidates(
  random: IRandomSource, opts: { prefix: string; category: TypeCategory; season: number; levelShift: number },
): ICoach[] {
  const g = group(opts.category), M = COACH_MARKET;
  return Array.from({ length: M.candidates[g] }, (_, k) => {
    const r = random.fork(`c${k}`);
    const level = M.base[g] + opts.levelShift + M.spread * gauss(r.next);
    return drawCoach(r, { id: `${opts.prefix}-${k}`, level, season: opts.season });
  });
}

/**
 * Lo que quien decide estima que vale un entrenador.
 * @param o.known si ya trabaja en la institución.
 * @param o.media, o.pressure, o.hype los medios del país, la presión y la fama del entrenador
 *   (solo cuenta en la primera: `visibility`).
 */
export function estimateCoach(
  d: IDirector, quality: number, random: () => number,
  o: { known: boolean; media: number; pressure: number; hype: number; visibility: number },
): number {
  const noise = evaluationNoise(d) * (o.known ? COACH_MARKET.knownNoise : 1) * gauss(random);
  const media = d.judgment.mediaSusceptibility * MEDIA_PARAMS.amplitude * clamp(o.media, 0, 1) * (1 + o.pressure) * o.visibility * o.hype;
  return quality + noise + media;
}

/** Cuántas temporadas ofrece de contrato: 1 + 2·paciencia, redondeado (1 a 3). */
export function contractLengthOf(d: IDirector): number {
  return 1 + Math.round(2 * clamp(d.personality.patience, 0, 1));
}

export function coachAge(c: ICoach, season: number): number {
  return season - c.birthYear;
}
