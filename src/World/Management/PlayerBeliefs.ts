import type { IDirector, PlayerFamily } from "./Directors";
import { evaluationNoise, judgmentBias } from "./Directors";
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
 * - **Entre temporadas** el jugador cambia (crece, se desarrolla, declina): la duda crece
 *   (más en los jóvenes), y lo que se creía queda igual: al que mejora rápido se lo
 *   subestima un tiempo.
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
 * del deporte qué capacidades se lucen en cada puesto; y que se espere la mejora por edad.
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

const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

/** Lo que cambia un jugador de esa edad en una temporada (desvío). */
export function beliefDrift(age: number): number {
  const [y, m, o] = PLAYER_BELIEFS.drift;
  return age <= 21 ? y : age <= 25 ? m : o;
}

/**
 * Cuánto pesa lo que creía frente a lo nuevo: 1 es bayesiano; más, actualiza lento.
 * Confirmación: 0.5 + compromiso. Recencia: 0.5 / recency (0.2 → 2.5; 0.8 → 0.6).
 */
export function priorWeight(d: IDirector): number {
  return (0.5 + d.personality.commitment) * (0.5 / Math.max(0.05, d.judgment.recency));
}

/** Lo que pesa la mirada de quien decide (en unidades de una estimación) según lo que jugó. */
export function matchExposure(category: TypeCategory, family: PlayerFamily, minutesShare: number): number {
  const B = PLAYER_BELIEFS;
  const share = Math.min(1, Math.max(0, minutesShare));
  return B.baseExposure + (B.fullExposure - B.baseExposure) * share * B.visibility[category] * B.salience[family];
}

/** Sesgos al leer una temporada (puntos): halo de la primera y autoservicio. */
export function readingBias(
  d: IDirector, o: { category: TypeCategory; minutesShare: number; teamSurprise?: number; signedByDecider: boolean },
): number {
  const halo = o.category === 'S' && o.teamSurprise !== undefined
    ? PLAYER_BELIEFS.halo * o.teamSurprise * (1 - d.capacities.playerEvaluation / 200) * Math.min(1, o.minutesShare) : 0;
  return halo + (o.signedByDecider ? PLAYER_BELIEFS.selfServing * d.personality.commitment : 0);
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
}

/**
 * Actualiza (o crea, sin creencia previa) lo que se cree de un jugador con lo que se vio en
 * la temporada. `familyOf` da la familia de cada capacidad (sin familia: constitutiva, se ve).
 */
export function updateBelief(
  prior: IPlayerBelief | undefined, d: IDirector, o: ISeasonObservation, season: number,
  familyOf: (k: string) => PlayerFamily | undefined, random: () => number,
): IPlayerBelief {
  const sdD = evaluationNoise(d);
  const bias = readingBias(d, o);
  const k0 = priorWeight(d);
  const mean: Record<string, number> = {};
  const sdByFamily: Partial<Record<PlayerFamily, number>> = {};
  const drift = beliefDrift(o.age) * Math.sqrt(Math.max(1, prior ? season - prior.season : 1));
  for (const k of Object.keys(o.real)) {
    const family = familyOf(k);
    if (!family) { mean[k] = o.real[k]; continue; }
    // Lo que ve quien decide en los partidos.
    const tauD = matchExposure(o.category, family, o.minutesShare) / sdD ** 2;
    const sdMatch = 1 / Math.sqrt(tauD);
    let y = o.real[k] + judgmentBias(d, { family, age: o.age, homegrown: o.homegrown }) + bias + sdMatch * gauss(random);
    let tauY = tauD;
    // Lo que le informa el cuerpo técnico.
    const c = o.coach?.estimate[k];
    if (c !== undefined) {
      const tauC = 1 / Math.max(o.coach!.spread, 0.5) ** 2;
      y = (tauY * y + tauC * c) / (tauY + tauC);
      tauY += tauC;
    }
    const pm = prior?.mean[k];
    if (pm === undefined || !prior) { mean[k] = Math.max(0, y); sdByFamily[family] = Math.max(sdByFamily[family] ?? 0, 1 / Math.sqrt(tauY)); continue; }
    const sdP = Math.sqrt(prior.sd[family] ** 2 + drift ** 2);
    const tauP = 1 / sdP ** 2;
    mean[k] = Math.max(0, (k0 * tauP * pm + tauY * y) / (k0 * tauP + tauY));
    sdByFamily[family] = Math.max(sdByFamily[family] ?? 0, 1 / Math.sqrt(tauP + tauY));
  }
  const sd = Object.fromEntries((['physical', 'technical', 'cognitive', 'psychological'] as const)
    .map((f) => [f, sdByFamily[f] ?? prior?.sd[f] ?? sdD])) as Record<PlayerFamily, number>;
  return { mean, sd, season, signedBy: prior?.signedBy };
}

/** La creencia con que llega un fichaje: lo estimado al ficharlo y su duda. */
export function beliefFromSigning(estimate: Record<string, number>, sd: number, season: number, signedBy: string): IPlayerBelief {
  return {
    mean: { ...estimate }, season, signedBy,
    sd: { physical: sd, technical: sd, cognitive: sd, psychological: sd },
  };
}
