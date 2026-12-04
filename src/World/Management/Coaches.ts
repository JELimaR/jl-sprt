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
  /** Deporte que entrena. */
  sport?: string;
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
  /**
   * Por qué se fue: no lo renovaron (`replaced`), se retiró, lo despidieron, se fue a otra
   * institución (`left`) o pasó a otra categoría de la misma (`promoted`).
   */
  exit?: 'replaced' | 'retired' | 'dismissed' | 'left' | 'promoted';
  /** Salario por temporada (dinero del mundo; 0 sin economía). */
  salary: number;
  /** Lo que quien decide piensa de su trabajo: resultado contra lo esperado, con memoria (0 = lo esperado). */
  evaluation: number;
  /** Temporada en que le renovaron el contrato (puede irse igual si lo llaman de un lugar mejor). */
  renewedAt?: number;
  /** Si asumió a mitad de temporada, la media semana (esa temporada no se le evalúa entera). */
  fromHw?: number;
}

/**
 * Un proyecto deportivo (versión mínima; la etapa 6 lo completa): se arma con el entrenador
 * de la primera y su contrato dura lo que el proyecto. En uno de **desarrollo** se construye
 * primero: lo esperado arranca más abajo y sube hasta el final; en uno de **competencia** se
 * espera resultado desde el principio.
 */
export interface IInstitutionProject {
  from: number;
  /** Última temporada del proyecto. */
  until: number;
  goal: 'develop' | 'compete';
  /** El entrenador con que se armó. */
  coachId?: string;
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
  /** Salario por temporada, como parte de los ingresos de la institución al firmar. */
  salaryShare: { S: 0.04, S23: 0.01, youth: 0.005 },
  /** Peso de cada categoría en lo atractivo de un puesto (la reputación de la institución × esto). */
  categoryWeight: { S: 1, S23: 0.5, youth: 0.3 },
  /** Cuánto mejor tiene que ser un lugar para que deje el suyo. */
  moveMargin: 1.1,
  /** Temporadas que un entrenador libre sigue en el mercado. */
  freeSeasons: 3,
  /**
   * Al vencer el contrato del de la primera, si cumplió (evaluación arriba de la mitad del
   * umbral de despido) se lo renueva, salvo que un candidato parezca mejor por estos puntos.
   */
  upgradeMargin: 5,
  /** En las demás categorías (sin evaluación por resultados), puntos a favor del que está. */
  statusQuo: 3,
  /**
   * Cuánto de la sorpresa (resultado contra lo esperado) le atribuye al entrenador quien
   * decide con capacidad de evaluar 100: el resto sabe que es suerte. Con 0, todo.
   */
  luckDiscount: 0.5,
};

/** El despido (Coaches.ts §despido): parámetros de diseño. */
export const COACH_DISMISSAL = {
  /** Umbral de la evaluación (en partes de la tabla) con paciencia 0, sin proyecto ni costo. */
  base: 0.05,
  /** Cuánto lo sube la paciencia (0–1). */
  patience: 0.25,
  /** Paciencia extra con un proyecto en curso. */
  project: 0.25,
  /** Paciencia que quita la presión del ambiente plena. */
  pressure: 0.3,
  /** Umbral por temporada de contrato que queda por pagar (con manejo de la plata 50). */
  costPerSeason: 0.03,
  /** Horizonte de un proyecto: de 3 a 5 temporadas. */
  projectMin: 3,
  projectMax: 5,
  /** En un proyecto de desarrollo, cuánto menos se espera al empezar (partes de la tabla). */
  developShortfall: 0.25,
  /** A mitad de temporada cuesta más decidirse (umbral extra). */
  midSeason: 0.05,
};

/**
 * Si quien decide arma un proyecto con el entrenador que contrata para la primera: con
 * probabilidad capacidad de planificar / 100. De desarrollo si es paciente o prefiere a los
 * de la casa; si no, de competencia. De 3 a 5 temporadas.
 */
export function projectPlanOf(d: IDirector, random: () => number): { goal: IInstitutionProject['goal']; length: number } | undefined {
  const D = COACH_DISMISSAL;
  if (!(random() < clamp(d.capacities.planning, 0, 100) / 100)) return undefined;
  const goal = d.personality.patience + Math.max(0, d.judgment.originBias) / 10 >= 0.55 ? 'develop' : 'compete';
  return { goal, length: D.projectMin + Math.floor((D.projectMax - D.projectMin + 1) * random()) };
}

/**
 * Lo esperado de la temporada con el proyecto en curso: en uno de desarrollo, menos al
 * principio (lo que falta por construir), lo mismo al final.
 */
export function projectExpectation(base: number, project: IInstitutionProject | undefined, season: number): number {
  if (!project || project.goal !== 'develop') return base;
  const progress = clamp((season - project.from + 1) / (project.until - project.from + 1), 0, 1);
  return base - COACH_DISMISSAL.developShortfall * (1 - progress);
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());
const group = (c: TypeCategory): 'S' | 'S23' | 'youth' => (c === 'S' || c === 'S23' ? c : 'youth');

export const coachGroupOf = group;

/** Lo atractivo de un puesto para un entrenador: la atracción de la institución × la categoría. */
export function positionValue(attraction: number, category: TypeCategory): number {
  return attraction * COACH_MARKET.categoryWeight[group(category)];
}

/** Salario por temporada al firmar (dinero del mundo). */
export function coachSalary(category: TypeCategory, revenue: number | undefined): number {
  return (revenue ?? 0) * COACH_MARKET.salaryShare[group(category)];
}

/**
 * La evaluación del entrenador después de una temporada: el resultado contra lo esperado
 * (`surprise`, en partes de la tabla: −1 a 1) con la memoria de quien decide (`recency`:
 * cuánto pesa la última).
 */
export function updateCoachEvaluation(evaluation: number, surprise: number, recency: number): number {
  const w = clamp(recency, 0, 1);
  return (1 - w) * evaluation + w * surprise;
}

/**
 * El umbral de despido (la evaluación tiene que caer debajo de −umbral).
 * @param o.project si hay un proyecto en curso.
 * @param o.pressure la presión del ambiente (0–1).
 * @param o.remainingSeasons temporadas de contrato que quedan por pagar.
 */
export function dismissalThreshold(d: IDirector, o: { project: boolean; pressure: number; remainingSeasons: number }): number {
  const D = COACH_DISMISSAL;
  const patience = clamp(d.personality.patience + (o.project ? D.project : 0) - D.pressure * o.pressure, 0, 1.5);
  const cost = D.costPerSeason * Math.max(0, o.remainingSeasons) * (0.5 + d.capacities.financialManagement / 100);
  return D.base + D.patience * patience + cost;
}

/**
 * La parte de la sorpresa que quien decide le atribuye al entrenador: el que sabe evaluar
 * descuenta la suerte (una temporada de liga tiene mucha); el que no, lee el resultado solo.
 */
export function attributedSurprise(d: IDirector, surprise: number): number {
  return surprise * (1 - COACH_MARKET.luckDiscount * clamp(d.capacities.playerEvaluation, 0, 100) / 100);
}

/** Lo esperado de una institución: la parte de las demás que estima más débiles (0–1). */
export function expectedPerformance(strength: number, others: number[]): number {
  if (!others.length) return 0.5;
  return others.filter((x) => x < strength).length / others.length;
}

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

/** Cuántas temporadas ofrece de contrato sin proyecto: 1 + paciencia, redondeado (1 o 2). */
export function contractLengthOf(d: IDirector): number {
  return 1 + Math.round(clamp(d.personality.patience, 0, 1));
}

export function coachAge(c: ICoach, season: number): number {
  return season - c.birthYear;
}
