import { createRandomSource, type TypeCategory } from "jl-sprt-core";
import type { IDirector, PlayerFamily } from "./Directors";
import { directorEvaluator } from "../Evaluation/Evaluator";

/**
 * Los medios y el ambiente (docs/GESTION.md §5.1).
 *
 * - **Los medios destacan jugadores.** La fama de un jugador es lo que la prensa de su
 *   país dice de más o de menos (Evaluation/Press.ts: su nota menos lo que vale): sale de
 *   lo que la prensa ve jugar, con sus sesgos (lo vistoso, lo joven, el resultado, la
 *   racha). Sin país, un sorteo (`playerHype`: una parte de toda la carrera y otra de cada
 *   temporada); los entrenadores, todavía con el sorteo. Quien decide la suma a lo que estima, según
 *   lo susceptible que sea (juicio `mediaSusceptibility`), con un peso que crece con la
 *   tecnología de medios del país (radio 0.25, televisión 0.5, video 0.75, internet 1), con
 *   lo visible que es el jugador (la primera, toda; la reserva, poco; las formativas, casi
 *   nada) y con lo vistoso de cada capacidad (lo técnico se ve más que lo cognitivo).
 * - **El ambiente sesga las decisiones.** Cada institución tiene una expectativa (lo que su
 *   gente espera: la memoria lenta de sus resultados) y una racha (la memoria rápida). Si
 *   la racha queda debajo de lo esperado, hay presión, amplificada por los medios. Con
 *   presión, la fama pesa más y quien decide, si es impaciente, se inclina a fichar (puntos
 *   a los candidatos del mercado al armar la primera).
 *
 * Números fijados al diseñar; no hay datos con que calibrarlos.
 */

export const MEDIA_PARAMS = {
  /** Puntos por desvío de fama, con medios 1, susceptibilidad 1, sin presión y visibilidad 1. */
  amplitude: 4,
  /** Parte de la fama que lo acompaña toda la carrera (el resto es de la temporada). */
  careerShare: 0.6,
  /** Memoria de la expectativa (lenta) y de la racha (rápida). */
  expectationRate: 0.15,
  recentRate: 0.7,
  /** Presión plena con la racha 1/3 debajo de lo esperado. */
  gapScale: 3,
  /** Puntos a los candidatos del mercado con presión plena y paciencia 0. */
  signingPressure: 3,
};

/** Cuánto se ve en los medios a un jugador según su categoría. */
export const MEDIA_VISIBILITY: Record<TypeCategory, number> = {
  S: 1, S23: 0.4, S19: 0.1, S17: 0.1, S15: 0.1, S13: 0.1,
};

/** Lo vistoso de cada familia de capacidades. */
export const MEDIA_SALIENCE: Record<PlayerFamily, number> = {
  technical: 1, physical: 0.75, cognitive: 0.25, psychological: 0.25,
};

export interface IAmbience {
  /** Lo que su gente espera (0–1; 1 = ser la mejor). */
  expectation: number;
  /** La racha (0–1). */
  recent: number;
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

export function initialAmbience(): IAmbience {
  return { expectation: 0.5, recent: 0.5 };
}

/** El ambiente después de una temporada con ese resultado (0–1). */
export function updateAmbience(a: IAmbience, performance: number): IAmbience {
  const p = clamp(performance, 0, 1), P = MEDIA_PARAMS;
  return { expectation: a.expectation + P.expectationRate * (p - a.expectation), recent: a.recent + P.recentRate * (p - a.recent) };
}

/** La presión (0–1): la racha debajo de lo esperado, amplificada por los medios (0–1). */
export function pressureOf(a: IAmbience, media: number): number {
  return clamp(MEDIA_PARAMS.gapScale * (a.expectation - a.recent), 0, 1) * (0.3 + 0.7 * clamp(media, 0, 1));
}

/**
 * La fama de un jugador en una temporada (en desvíos, media 0, desvío 1): la misma para
 * todo el mundo (es la de la prensa), reproducible con la semilla del mundo.
 */
export function playerHype(worldSeed: number | string, playerId: string, season: number): number {
  const c = MEDIA_PARAMS.careerShare;
  const career = gauss(createRandomSource(`${worldSeed}/hype/${playerId}`).next);
  const now = gauss(createRandomSource(`${worldSeed}/hype/${playerId}/${season}`).next);
  return c * career + Math.sqrt(1 - c * c) * now;
}

/** Puntos que quien decide suma a cada capacidad de esa familia de un jugador con esa fama. */
export function mediaBias(
  d: IDirector, o: { media: number; pressure: number; visibility: number; hype: number; family: PlayerFamily },
): number {
  return directorEvaluator(d).mediaBias(o);
}

/** Puntos a los candidatos del mercado por la presión, según la paciencia de quien decide. */
export function signingBiasOf(d: IDirector, pressure: number): number {
  return MEDIA_PARAMS.signingPressure * pressure * (1 - d.personality.patience);
}
