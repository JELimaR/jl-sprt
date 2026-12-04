import type { TypeCategory } from "jl-sprt-core";
import type { PracticeId } from "../Sport/SportState";

/**
 * Los ayudantes del cuerpo técnico (plan SPORTS_MANAGEMENT etapa 2, paso 3;
 * docs/GESTION.md §6.4). Los tipos y lo que hace cada uno son los del cuerpo técnico estándar
 * del core (`STANDARD_STAFF_SPACES`):
 *
 * - **Asistente** (enseñar técnica, evaluar, táctica): viene con el entrenador principal de
 *   la primera (cada uno trae el suyo y se va con él), con profesionalismo. Su nivel, cerca
 *   del de su entrenador (−4 ± 4), sale del id del entrenador.
 * - **Preparador físico** (cargas, desarrollo físico, recuperación y lesiones): de la
 *   institución, en cada categoría, con la práctica preparación física.
 * - **Analista** (observar y procesar: lo propio y el rival): de la institución, en la
 *   primera y la reserva, con la práctica análisis del rival.
 *
 * Los de la institución se contratan por 3 temporadas con un nivel que sube con el gasto
 * en funcionamiento (+3 por cada vez que se duplica respecto de la mediana del deporte en
 * el país, ±6) sobre 45, con desvío 6; al vencer, si aparece uno mejor (al nivel de ese
 * momento), se lo reemplaza. Sin la práctica, no hay (la práctica ya se paga con el rubro
 * funcionamiento: practices.ts). Hasta que haya mercado de ayudantes, se generan.
 *
 * Números fijados al diseñar; no hay datos con que calibrarlos.
 */

export type HelperKind = 'assistant-coach' | 'fitness-coach' | 'analyst';

export interface IHelper {
  id: string;
  kind: HelperKind;
  institutionId: string;
  category: TypeCategory;
  level: number;
  capacities: Record<string, number>;
  /** Primera temporada. */
  from: number;
  /** Última temporada del contrato (los asistentes: la del entrenador). */
  until: number;
}

export const HELPERS = {
  baseLevel: 45,
  spread: 6,
  perDoubling: 3,
  cap: 6,
  contractSeasons: 3,
  /** El asistente: tantos puntos debajo de su entrenador, con este desvío. */
  assistantGap: 4,
  assistantSpread: 4,
  /** Desvío de cada capacidad alrededor del nivel. */
  capacitySpread: 4,
  analystCategories: ['S', 'S23'] as TypeCategory[],
};

const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());
const clamp = (x: number) => Math.min(100, Math.max(1, x));

/** Los ayudantes de la institución (no el asistente) que corresponden a una categoría según sus prácticas. */
export function institutionHelperKinds(category: TypeCategory, has: (p: PracticeId) => boolean): HelperKind[] {
  const out: HelperKind[] = [];
  if (has('physical-preparation')) out.push('fitness-coach');
  if (has('opponent-analysis') && HELPERS.analystCategories.includes(category)) out.push('analyst');
  return out;
}

/** Nivel del asistente que trae un entrenador (sale de su id: es el mismo en cualquier institución). */
export function assistantLevel(coachLevel: number, random: () => number): number {
  return clamp(coachLevel - HELPERS.assistantGap + HELPERS.assistantSpread * gauss(random));
}

/** Nivel de un ayudante de la institución que se contrata, con el nivel del mercado de ese momento. */
export function drawHelperLevel(marketLevel: number, random: () => number): number {
  return clamp(marketLevel + HELPERS.spread * gauss(random));
}

/** Las capacidades de un ayudante (las de su tipo en el core), alrededor de su nivel. */
export function helperCapacities(kind: HelperKind, level: number, random: () => number): Record<string, number> {
  const v = () => clamp(level + HELPERS.capacitySpread * gauss(random));
  switch (kind) {
    case 'assistant-coach': return { tacticalKnowledge: v(), playerEvaluation: v(), skillCoaching: v() };
    case 'fitness-coach': return { loadPlanning: v(), physicalCoaching: v(), recoveryManagement: v() };
    case 'analyst': return { observation: v(), processing: v() };
  }
}
