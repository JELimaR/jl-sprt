import type { IPolityIndicators } from "../Polity/Polity";
import type { PracticeId } from "./SportState";

/**
 * Aparición y difusión de las prácticas de un deporte en un país (plan SPORTS_MANAGEMENT
 * etapa 1, paso 7; docs/GESTION.md §3).
 *
 * Cada práctica se difunde entre las instituciones del país como una innovación (modelo de
 * Bass): cada año, de las que no la tienen, la adopta una fracción
 *
 *     (p + q · parte que ya la tiene) · compuerta
 *
 * - **p (innovación):** alguna la inventa o la trae; 0.01 por año con apertura 0.5, más
 *   con más apertura (0.5 + apertura).
 * - **q (imitación):** las demás copian a las que ya la tienen; 0.25 por año.
 * - **compuerta (0–1):** si la época la permite: el dinero del deporte (popularidad × ocio)
 *   para el profesionalismo; el profesionalismo para las demás; los medios para el análisis
 *   del rival; el transporte para el scouting; transporte y apertura para el mercado
 *   internacional; la salud del país para la medicina deportiva.
 *
 * Si la compuerta se cierra (el deporte pierde su dinero, un país se cierra), la práctica
 * retrocede un 5 % por año de lo que la compuerta deja afuera.
 *
 * Con q = 0.25, de la primera adopción a la mitad del país pasan unos 15–20 años y a casi
 * todo, unos 25–30: un deporte tarda décadas en madurar. Parámetros fijados al diseñar.
 */

export const DIFFUSION_PARAMS = {
  innovation: 0.01,
  imitation: 0.25,
  decline: 0.05,
};

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Ocio: cuánto del ingreso queda para el deporte (0 con 2, 1 con 20 de ingreso por habitante). */
export function leisureOf(incomePerCapita: number): number {
  return smooth(Math.log(incomePerCapita), Math.log(2), Math.log(20));
}

/** El dinero del deporte en el país (0–1): popularidad × ocio. */
export function sportMoney(popularity: number, ind: IPolityIndicators): number {
  return popularity * leisureOf(ind.incomePerCapita);
}

/**
 * La compuerta de cada práctica (0–1): cuánto permite la época que se adopte.
 * @param adoption lo adoptado en el país (para las que dependen del profesionalismo).
 */
export function practiceGate(
  p: PracticeId, ind: IPolityIndicators, popularity: number, adoption: Record<PracticeId, number>,
): number {
  const pro = adoption.professionalism;
  const t = ind.technology, open = ind.regime.openness;
  switch (p) {
    case 'professionalism': return smooth(sportMoney(popularity, ind), 0.015, 0.06);
    case 'physical-preparation': return smooth(pro, 0.05, 0.4);
    case 'sports-medicine': return smooth(pro, 0.1, 0.5) * smooth(ind.hdi, 0.3, 0.6);
    case 'opponent-analysis': return smooth(pro, 0.2, 0.6) * smooth(t.media, 0.25, 0.5);
    case 'scouting': return smooth(pro, 0.2, 0.6) * smooth(t.transport, 0.15, 0.4);
    case 'international-market': return smooth(pro, 0.4, 0.8) * smooth(t.transport, 0.35, 0.7) * smooth(open, 0.25, 0.5);
  }
}

/** Probabilidad anual de adoptarla para una institución que no la tiene. */
export function adoptionHazard(gate: number, share: number, openness: number, innovationFactor = 1): number {
  const P = DIFFUSION_PARAMS;
  return clamp((P.innovation * (0.5 + openness) * innovationFactor + P.imitation * share) * gate, 0, 1);
}

/** Un año de difusión en el país: devuelve la nueva parte que la adoptó. */
export function diffuseShare(share: number, gate: number, openness: number): number {
  const up = (1 - share) * adoptionHazard(gate, share, openness);
  const down = DIFFUSION_PARAMS.decline * share * (1 - gate);
  return clamp(share + up - down, 0, 1);
}
