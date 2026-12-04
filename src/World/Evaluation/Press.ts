import { createRandomSource, type TypeCategory } from "jl-sprt-core";
import type { IClubPlayer, IClubSport } from "jl-sprt-match";
import type { PlayerFamily } from "../Management/Directors";
import type { IPlayerBelief } from "../Management/PlayerBeliefs";
import { Evaluator, type IEvaluatorProfile } from "./Evaluator";

/**
 * La prensa (docs/GESTION.md §5.2, paso 2 de la evaluación centralizada).
 *
 * Cada país tiene su prensa: un evaluador que solo ve los partidos (no los entrenamientos)
 * y le pone a cada jugador una **nota global** (el promedio de sus capacidades, no cada
 * una). Ve con los sesgos del oficio:
 *
 * - **lo vistoso:** sobrevalora lo técnico (y no ve lo cognitivo ni lo psicológico: la nota
 *   es la de lo que se ve);
 * - **lo nuevo:** sobrevalora a los jóvenes;
 * - **el resultado:** el halo del equipo, más fuerte que en quien decide;
 * - **la racha:** mira sobre todo la última temporada (recencia alta);
 * - **el relato:** una vez instalado, cuesta cambiarlo (terquedad moderada).
 *
 * Lo que cree se acumula temporada a temporada como el de cualquier evaluador
 * (`Evaluator.update`), con la precisión que dan los minutos y la visibilidad de la
 * categoría. Al que nunca vio jugar (un candidato del mercado, un juvenil) lo conoce de
 * oídas: dice poco de él (la mitad del error de su mirada, y sus sesgos).
 *
 * **La fama** de un jugador es lo que la prensa dice de más (o de menos): su nota menos lo
 * que vale de verdad, en unidades de `PRESS.hypeScale` puntos. Antes era un sorteo; ahora
 * sale de lo que la prensa ve, así que se infla al que juega en un equipo al que le va
 * bien, al joven, al vistoso. Quien decide la suma a lo que estima según su susceptibilidad
 * (mediaAmbience.ts).
 *
 * Números fijados al diseñar; no hay datos con que calibrarlos.
 */

const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

export const PRESS = {
  /** Capacidad de evaluar de la prensa de un país: entre estos valores (uniforme). */
  skill: [35, 55] as const,
  /** Puntos que suma a la nota de todos (lo vistoso: es la nota de lo que se ve). */
  flair: 0,
  /** Puntos por año de diferencia con los 26 (> 0: sobrevalora al joven). */
  ageBias: 0.3,
  stubbornness: 0.6,
  recency: 0.8,
  /** Halo de la prensa respecto del de quien decide. */
  haloFactor: 2,
  /** Puntos de diferencia entre la nota y lo real por unidad de fama. */
  hypeScale: 4,
  /**
   * Lo que dice del que no vio jugar, respecto del error de su mirada: poco (no se infla ni
   * se hunde a un desconocido).
   */
  hearsayNoise: 0.5,
  /** Peso de cada familia en la nota (lo que se ve): lo técnico, lo físico; lo demás, poco. */
  familyWeight: { technical: 1, physical: 0.75, cognitive: 0.25, psychological: 0.25 } as Record<PlayerFamily, number>,
};

/** El perfil de la prensa de un país (sale de la semilla del mundo y del país). */
export function pressProfile(worldSeed: number | string, polityId: string): IEvaluatorProfile {
  const r = createRandomSource(`${worldSeed}/press/${polityId}`).next;
  const [a, b] = PRESS.skill;
  return {
    id: `press-${polityId}`, role: 'journalist', detail: 'overall', skill: a + (b - a) * r(),
    familyBias: { physical: 0, technical: PRESS.flair, cognitive: 0, psychological: 0 },
    ageBias: PRESS.ageBias, originBias: 0, mediaSusceptibility: 0,
    stubbornness: PRESS.stubbornness, recency: PRESS.recency, loyalty: 0.5,
  };
}

/** La nota global de un jugador como la ve la prensa: el promedio de lo que se ve de él (pesado por familia). */
export function pressOverall(S: IClubSport, caps: Record<string, number>): number {
  let total = 0, weight = 0;
  for (const [k, v] of Object.entries(caps)) {
    const d = (S.space as Record<string, { family?: string; modifiability?: string }>)[k];
    if (!d || d.modifiability === 'constitutive' || !d.family) continue;
    const w = PRESS.familyWeight[d.family as PlayerFamily] ?? 0;
    total += w * v; weight += w;
  }
  return weight > 0 ? total / weight : 0;
}

/** La prensa de un país como evaluador, con su halo. */
export class Press extends Evaluator {
  readingBias(o: { category: TypeCategory; minutesShare: number; teamSurprise?: number; signedByDecider: boolean }): number {
    return PRESS.haloFactor * super.readingBias({ ...o, signedByDecider: false });
  }
}

/** Lo que la prensa cree de un jugador después de verlo jugar una temporada. */
export function pressUpdate(
  press: Press, prior: IPlayerBelief | undefined, S: IClubSport, p: IClubPlayer,
  o: { age: number; category: TypeCategory; minutesShare: number; teamSurprise?: number }, season: number, random: () => number,
): IPlayerBelief {
  return press.update(prior, {
    real: { overall: pressOverall(S, p.system.capacities) }, age: o.age, homegrown: false, category: o.category,
    minutesShare: o.minutesShare, teamSurprise: o.teamSurprise, signedByDecider: false,
  }, season, () => 'technical', random);
}

/** La nota de oídas (al que la prensa no vio jugar): una mirada suelta, con más error. */
export function pressHearsay(press: Press, S: IClubSport, p: IClubPlayer, age: number, random: () => number): number {
  return pressOverall(S, p.system.capacities) + press.bias({ family: 'technical', age, homegrown: false })
    + PRESS.hearsayNoise * press.noise * gauss(random);
}

/** La fama: lo que la prensa dice de más, en unidades de fama. */
export function hypeOf(pressNote: number, S: IClubSport, p: IClubPlayer): number {
  return (pressNote - pressOverall(S, p.system.capacities)) / PRESS.hypeScale;
}
