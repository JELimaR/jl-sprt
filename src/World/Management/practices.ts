import type { IFormationEra } from "jl-sprt-match";
import { PRACTICES, type PracticeId } from "../Sport/SportState";
import { DIFFUSION_PARAMS } from "../Sport/practiceDiffusion";
import type { IDirector } from "./Directors";
import type { BudgetItem } from "./Economy";

/**
 * Las prácticas de cada institución (plan SPORTS_MANAGEMENT etapa 1, paso 7;
 * docs/GESTION.md §3).
 *
 * El país tiene su difusión (`Sport/practiceDiffusion.ts`); las instituciones con
 * dirigencia deciden por su cuenta, con la misma lógica pero con su gente:
 *
 * - **Adoptar:** cada temporada, una práctica que no tiene la adopta con probabilidad
 *   (innovación + imitación) × compuerta de la época, donde
 *   - la innovación es la del país × 2·apertura de quien decide × su dinero (ingresos
 *     relativos a la mediana del deporte en el país, entre 0.5 y 2);
 *   - la imitación es la del país × (0.5 + apertura) × (1.5 − compromiso): el terco
 *     copia tarde.
 * - **Pagarla:** cada práctica cuesta cada temporada una parte de los ingresos (preparación
 *   física 3 %, medicina 4 %, análisis 3 %, scouting 4 %, mercado internacional 2 %; el
 *   profesionalismo se paga con el plantel). Sale del rubro funcionamiento, que además
 *   tiene un 10 % fijo. Si no alcanza, no adopta, y deja las que no puede pagar.
 * - **Repartir el presupuesto** según la persona: el plantel apunta a 0.6 + 0.25·(compromiso
 *   − apertura), y más si la institución tiene más plata que las demás (los tercos con
 *   plata compran de más); la cantera, 0.2 + 0.1·(paciencia − 0.5); el resto, el
 *   funcionamiento (las prácticas, la inversión). Lo que el plantel pide de más sale de la
 *   inversión hasta su piso (13 %) y después de la cantera (hasta 10 %).
 *
 * **Efectos:** las instalaciones de entrenamiento (0.25 + 0.25 preparación física + 0.15
 * medicina + 0.1 análisis: 0.75 con las tres; el core usa 0.5 por defecto); el método de
 * la formación de sus chicos (con sus propias prácticas, no las del país); y cuántos
 * candidatos ve del mercado (sin scouting, a lo sumo uno por puesto; con mercado
 * internacional, uno más si su alcance es continental o mundial).
 *
 * Números fijados al diseñar; no hay datos con que calibrarlos.
 */

export const PRACTICE_COST: Record<PracticeId, number> = {
  professionalism: 0,
  'physical-preparation': 0.03,
  'sports-medicine': 0.04,
  'opponent-analysis': 0.03,
  scouting: 0.04,
  'international-market': 0.02,
};

/** Parte fija de los ingresos que se va en funcionamiento. */
export const BASE_OPERATIONS = 0.1;
/** Lo mínimo que cualquiera deja para funcionamiento: la parte fija y una práctica barata. */
export const OPERATIONS_FLOOR = 0.13;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** Instalaciones de entrenamiento (0–1) según las prácticas de la institución. */
export function facilitiesOf(has: (p: PracticeId) => boolean): number {
  return 0.25 + 0.25 * +has('physical-preparation') + 0.15 * +has('sports-medicine') + 0.1 * +has('opponent-analysis');
}

/** La época de formación de los chicos de la institución: el volumen del país, el método propio. */
export function institutionFormationEra(country: IFormationEra, has: (p: PracticeId) => boolean): IFormationEra {
  const methods = 0.4 * +has('physical-preparation') + 0.3 * +has('sports-medicine') + 0.3 * +has('opponent-analysis');
  return { volume: country.volume, method: 0.1 + 0.9 * methods };
}

/** Probabilidad de que la institución adopte la práctica esta temporada. */
export function institutionAdoptionProbability(
  d: IDirector, gate: number, countryShare: number, countryOpenness: number, money: number,
): number {
  const P = DIFFUSION_PARAMS;
  const open = d.personality.openness, stubborn = d.personality.commitment;
  const innovation = P.innovation * (0.5 + countryOpenness) * 2 * open * clamp(money, 0.5, 2);
  const imitation = P.imitation * countryShare * (0.5 + open) * (1.5 - stubborn);
  return clamp((innovation + imitation) * gate, 0, 1);
}

/**
 * Reparto del presupuesto según quien decide.
 * @param wealth ingresos relativos a la mediana del deporte en el país (1 = la mediana).
 */
export function budgetSharesOf(d: IDirector, wealth = 1): Record<BudgetItem, number> {
  const p = d.personality;
  const rich = clamp(Math.log2(Math.max(wealth, 1e-9)), 0, 1);
  const lean = p.commitment - p.openness;
  const target = clamp(0.6 + 0.25 * lean * (lean > 0 ? 1 + rich : 1), 0.35, 0.85);
  const youthTarget = clamp(0.2 + 0.1 * (p.patience - 0.5), 0.1, 0.3);
  // Lo que el plantel pide de más sale primero de la inversión (hasta su piso) y después de
  // la cantera (hasta 10 %).
  const operations = Math.max(OPERATIONS_FLOOR, 1 - target - youthTarget);
  const youth = Math.max(0.1, Math.min(youthTarget, 1 - target - operations));
  return { squad: 1 - youth - operations, youth, operations };
}

/** Lo que cuestan las prácticas, como parte de los ingresos. */
export function practicesCost(practices: Iterable<PracticeId>): number {
  let c = 0;
  for (const p of practices) c += PRACTICE_COST[p];
  return c;
}

/**
 * Las prácticas que se pueden pagar con el rubro funcionamiento (parte de los ingresos),
 * en el orden dado (las primeras, las que más pesan en el deporte).
 */
export function affordablePractices(order: PracticeId[], operationsShare: number): Set<PracticeId> {
  let left = operationsShare - BASE_OPERATIONS;
  const out = new Set<PracticeId>();
  for (const p of order) {
    // Lo que no cuesta (el profesionalismo se paga con el plantel) siempre se puede tener.
    if (PRACTICE_COST[p] === 0 || PRACTICE_COST[p] <= left + 1e-12) { out.add(p); left -= PRACTICE_COST[p]; }
  }
  return out;
}

export { PRACTICES };
