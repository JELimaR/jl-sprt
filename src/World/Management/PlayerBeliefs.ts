import type { IDirector, PlayerFamily } from "./Directors";
import { directorEvaluator } from "../Evaluation/Evaluator";
import type { TypeCategory } from "jl-sprt-core";

/**
 * Lo que una institución cree de sus jugadores (plan SPORTS_MANAGEMENT etapa 2, paso 2b;
 * docs/GESTION.md §6.3).
 *
 * Antes, cada temporada se estimaba a cada jugador desde cero, con un ruido nuevo. Ahora la
 * institución guarda una **creencia** por jugador (por capacidad: lo que cree y cuánto
 * duda) y la actualiza al cerrar cada temporada con lo que vio, como un filtro bayesiano:
 *
 * - **Lo que se ve:** el cuerpo técnico de la categoría lo observa entrenando (con su
 *   desvío y sus sesgos, como antes) y quien decide lo ve jugar. Lo que ve quien decide es
 *   más preciso cuanto más jugó (parte de los minutos del que más jugó en su equipo), cuanto
 *   más visible es la categoría (la primera se mira, las formativas poco) y cuanto más
 *   visible es la familia (lo técnico se ve en un partido; lo cognitivo y lo psicológico,
 *   poco). Sin minutos, igual lo ve algo (entrenamientos, comentarios).
 * - **Entre temporadas** el jugador cambia (crece, se desarrolla, declina): lo que se creía
 *   se corre por lo que cambia en promedio uno de su edad (lo que se sabe del deporte: la
 *   media de lo que cambiaron los jugadores del mundo a esa edad, `DevelopmentTable`), y la
 *   duda crece (más en los jóvenes, que se apartan más del promedio).
 * - **Sesgos al leer lo que vio:**
 *   - *halo*: si a la primera le fue mejor que lo esperado, todos los que jugaron parecen
 *     mejores (y peores, si le fue peor); menos en quien sabe evaluar;
 *   - *autoservicio*: los que fichó quien decide le parecen mejores (más al comprometido);
 *   - *confirmación*: el comprometido con su idea actualiza lento;
 *   - *recencia*: quien mira solo la última temporada actualiza rápido (`recency`).
 *   El juicio de siempre (familia, edad, origen) entra en lo que ve.
 * - **El que llega del mercado** empieza con lo que estimó al ficharlo (con el sesgo del
 *   ganador: se ficha al que parecía mejor).
 *
 * Falta: la visibilidad por puesto (el goleador se ve más que el defensor), que necesita
 * del deporte qué capacidades se lucen en cada puesto.
 */

export interface IPlayerBelief {
  /** Lo que cree de cada capacidad (con familia; las constitutivas se ven sin error). */
  mean: Record<string, number>;
  /** Cuánto duda, por familia (desvío, puntos). */
  sd: Record<PlayerFamily, number>;
  /** Última temporada observada. */
  season: number;
  /** Quien decidía cuando lo fichó (para el autoservicio). */
  signedBy?: string;
}

export const PLAYER_BELIEFS = {
  /** Visibilidad de lo que hace en un partido, por categoría (quién mira). */
  visibility: { S: 1, S23: 0.5, S19: 0.25, S17: 0.25, S15: 0.25, S13: 0.25 } as Record<TypeCategory, number>,
  /** Visibilidad por familia: lo técnico se ve en el partido; lo cognitivo y lo psicológico, poco. */
  salience: { technical: 1, physical: 0.75, cognitive: 0.35, psychological: 0.35 } as Record<PlayerFamily, number>,
  /** Precisión de la mirada de quien decide, en unidades de una estimación (su ruido): sin minutos y con todos. */
  baseExposure: 0.3,
  fullExposure: 2,
  /** Lo que cambia un jugador en una temporada que no se ve (desvío): hasta 21, hasta 25, después. */
  drift: [5, 3, 2] as const,
  /** Halo: puntos por unidad de sorpresa (0–1) del equipo, con evaluación 50 (con 100, la mitad). */
  halo: 4,
  /** Autoservicio: puntos a sus fichajes, con compromiso 1. */
  selfServing: 3,
};


/** Lo que cambia un jugador de esa edad en una temporada (desvío). */
export function beliefDrift(age: number): number {
  const [y, m, o] = PLAYER_BELIEFS.drift;
  return age <= 21 ? y : age <= 25 ? m : o;
}

/** Cuánto pesa lo que creía frente a lo nuevo (Evaluator.priorWeight). */
export function priorWeight(d: IDirector): number {
  return directorEvaluator(d).priorWeight;
}

/** Lo que pesa la mirada de quien decide (en unidades de una estimación) según lo que jugó. */
export function matchExposure(category: TypeCategory, family: PlayerFamily, minutesShare: number): number {
  const B = PLAYER_BELIEFS;
  const share = Math.min(1, Math.max(0, minutesShare));
  return B.baseExposure + (B.fullExposure - B.baseExposure) * share * B.visibility[category] * B.salience[family];
}

/** Sesgos al leer una temporada (puntos): halo de la primera y autoservicio (Evaluator.readingBias). */
export function readingBias(
  d: IDirector, o: { category: TypeCategory; minutesShare: number; teamSurprise?: number; signedByDecider: boolean },
): number {
  return directorEvaluator(d).readingBias(o);
}

export interface ISeasonObservation {
  /** Valores reales de las capacidades. */
  real: Record<string, number>;
  age: number;
  homegrown: boolean;
  category: TypeCategory;
  /** Minutos jugados sobre los del que más jugó de su equipo (0–1). */
  minutesShare: number;
  /** Lo que estimó el cuerpo técnico de la categoría entrenándolo, y su desvío. */
  coach?: { estimate: Record<string, number>; spread: number };
  /** Resultado de la primera contra lo esperado (−1 a 1). */
  teamSurprise?: number;
  signedByDecider: boolean;
  /**
   * Lo que se espera que haya cambiado cada capacidad desde la última vez que se lo vio (la
   * mejora o el declive típicos de su edad: `developmentExpectation`). Sin valor, nada.
   */
  expectedChange?: Record<string, number>;
}

/** Actualiza (o crea) lo que quien decide cree de un jugador con lo que vio (Evaluator.update). */
export function updateBelief(
  prior: IPlayerBelief | undefined, d: IDirector, o: ISeasonObservation, season: number,
  familyOf: (k: string) => PlayerFamily | undefined, random: () => number,
): IPlayerBelief {
  return directorEvaluator(d).update(prior, o, season, familyOf, random);
}

/** La creencia con que llega un fichaje: lo estimado al ficharlo y su duda. */
export function beliefFromSigning(estimate: Record<string, number>, sd: number, season: number, signedBy: string): IPlayerBelief {
  return {
    mean: { ...estimate }, season, signedBy,
    sd: { physical: sd, technical: sd, cognitive: sd, psychological: sd },
  };
}

/**
 * Lo que cambia en promedio cada capacidad en una temporada, por edad: lo que se sabe del
 * deporte. Se aprende de los jugadores de las instituciones con dirigencia (lo que cambiaron
 * de verdad de una apertura a la otra), con media móvil (las últimas ~`window` observaciones
 * por edad y capacidad), así sigue a la época.
 */
export class DevelopmentTable {
  private readonly cells = new Map<string, { mean: number; n: number }>();
  constructor(readonly window = 300) {}
  /** Registra lo que cambió un jugador de esa edad (al empezar la temporada) en una temporada. */
  record(age: number, delta: Record<string, number>): void {
    for (const [k, d] of Object.entries(delta)) {
      const key = `${Math.round(age)}|${k}`;
      const c = this.cells.get(key) ?? { mean: 0, n: 0 };
      c.n = Math.min(this.window, c.n + 1);
      c.mean += (d - c.mean) / c.n;
      this.cells.set(key, c);
    }
  }
  /** Lo que se espera que cambie de los `fromAge` a los `fromAge + seasons` (sin datos, 0). */
  expected(fromAge: number, seasons: number, keys: readonly string[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const k of keys) {
      let x = 0;
      for (let s = 0; s < seasons; s++) x += this.cells.get(`${Math.round(fromAge) + s}|${k}`)?.mean ?? 0;
      out[k] = x;
    }
    return out;
  }
}
