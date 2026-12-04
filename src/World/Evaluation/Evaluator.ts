import type { TypeCategory } from "jl-sprt-core";
import type { IDirector, PlayerFamily } from "../Management/Directors";
import { PLAYER_BELIEFS, beliefDrift, matchExposure, type IPlayerBelief, type ISeasonObservation } from "../Management/PlayerBeliefs";
import { MEDIA_PARAMS, MEDIA_SALIENCE } from "../Management/mediaAmbience";

/**
 * La evaluación de los jugadores, en un solo lugar (docs/GESTION.md §5.2; plan
 * SPORTS_MANAGEMENT, evaluación centralizada).
 *
 * Quien evalúa (un directivo, un periodista, un entrenador) es un **evaluador** con un
 * perfil: qué tan bien ve (su ruido), con qué detalle (por capacidad, por familia, una nota),
 * qué sesgos tiene, cuánto le pesan los medios, qué tan terco es (cuánto mantiene sus sesgos
 * y lo que creía) y cuánto mira la última temporada. Lo que cree de un jugador es siempre:
 *
 *     lo real (al detalle que ve) + sus sesgos + un ruido según lo que sabe y lo que vio,
 *
 * acumulado en una memoria que actualiza según su terquedad y su recencia
 * (`PlayerBeliefs.ts`), y combinado con lo que le dicen otros (el cuerpo técnico, la prensa)
 * según cuánto les confía.
 *
 * Hoy el directivo es un evaluador (`directorEvaluator`); el cuerpo técnico del core entra
 * como una fuente (su estimación y su desvío). El periodista y los niveles de detalle
 * vienen después.
 */

export type EvaluatorRole = 'director' | 'coach' | 'journalist';
/** Con qué detalle ve: cada capacidad, cada familia (un valor por familia) o una nota global. */
export type EvaluationDetail = 'capacity' | 'family' | 'overall';

export interface IEvaluatorProfile {
  id: string;
  role: EvaluatorRole;
  detail: EvaluationDetail;
  /** Capacidad de evaluar (0–100): de ella salen su ruido, el halo y la cautela. */
  skill: number;
  /** Puntos que suma a lo que ve de cada familia (todos los jugadores). */
  familyBias: Record<PlayerFamily, number>;
  /** Puntos por año de diferencia con los 26: > 0 sobrevalora al joven, < 0 al veterano. */
  ageBias: number;
  /** Puntos a los de la casa (una preferencia: no se corrige). */
  originBias: number;
  /** Cuánto le pesa lo que dicen los medios (0–1). */
  mediaSusceptibility: number;
  /** Terquedad (0–1): mantiene sus sesgos y lo que creía; confía en su ojo. */
  stubbornness: number;
  /** Peso de la última temporada (0–1). */
  recency: number;
  /** Lealtad (0–1): apego a lo suyo; sobrevalora la química de los suyos. */
  loyalty: number;
}

/** Lo que otro le informa de un jugador: su estimación por capacidad y su desvío. */
export interface IEvaluationSource {
  estimate: Record<string, number>;
  spread: number;
}

/** Lo que se sabe de un jugador para estimar una de sus capacidades. */
export interface ICapacityObservation {
  /** Valor real de la capacidad. */
  value: number;
  family: PlayerFamily;
  age: number;
  /** Formado en la institución que evalúa. */
  homegrown: boolean;
}

export const EVALUATION = {
  /** Error de lo que percibe de la química de un jugador (puntos), con capacidad 0 (con 100, nada). */
  chemistryNoise: 1,
  /** Cuánto corrige por temporada sus sesgos al estimar quien no es nada terco. */
  biasLearning: 0.15,
};

const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const FAMILIES = ['physical', 'technical', 'cognitive', 'psychological'] as const;

export class Evaluator {
  constructor(readonly profile: IEvaluatorProfile) {}

  // --- una mirada ------------------------------------------------------------------------

  /** Desvío de una estimación suelta (por capacidad): 12 con capacidad 0, 7 con 50, 2 con 100. */
  get noise(): number { return 12 - 0.1 * this.profile.skill; }

  /** El sesgo (sin ruido) con que ve esa capacidad de ese jugador. */
  bias(o: Omit<ICapacityObservation, 'value'>): number {
    const p = this.profile;
    return p.familyBias[o.family] + p.ageBias * (26 - o.age) + (o.homegrown ? p.originBias : 0);
  }

  /** Lo que estima de una capacidad: lo real más su sesgo y su ruido. */
  glance(o: ICapacityObservation, random: () => number): number {
    return o.value + this.bias(o) + this.noise * gauss(random);
  }

  /** Cuánto confía en su ojo frente a lo que le informan (1 con terquedad 0.5; 4 con 1; 0.25 con 0). */
  get ownEyeTrust(): number {
    return 4 ** (2 * (clamp(this.profile.stubbornness, 0, 1) - 0.5));
  }

  /**
   * Lo que estima de las capacidades de un jugador con una mirada, combinado con lo que le
   * informa otro (el cuerpo técnico): promedio pesado por la inversa de las varianzas, con
   * su mirada pesada por su confianza en su ojo. Las constitutivas (sin familia) se ven.
   */
  estimate(
    real: Record<string, number>, o: { age: number; homegrown: boolean },
    familyOf: (capacity: string) => PlayerFamily | undefined, random: () => number, source?: IEvaluationSource,
  ): Record<string, number> {
    const out: Record<string, number> = {};
    const sdD = this.noise;
    for (const k of Object.keys(real)) {
      const family = familyOf(k);
      if (!family) { out[k] = real[k]; continue; }
      const d = this.glance({ value: real[k], family, age: o.age, homegrown: o.homegrown }, random);
      if (!source || source.estimate[k] === undefined) { out[k] = Math.max(0, d); continue; }
      const wc = 1 / Math.max(source.spread, 0.5) ** 2, wd = this.ownEyeTrust / sdD ** 2;
      out[k] = Math.max(0, (wc * source.estimate[k] + wd * d) / (wc + wd));
    }
    return out;
  }

  /** Desvío de lo que estima combinando su mirada con la de otro (sin otro, el suyo). */
  combinedSpread(source?: { spread: number }): number {
    const sdD = this.noise;
    if (!source) return sdD;
    const wc = 1 / Math.max(source.spread, 0.5) ** 2, wd = 1 / sdD ** 2;
    return 1 / Math.sqrt(wc + wd);
  }

  // --- los medios ------------------------------------------------------------------------

  /** Puntos que le suma a cada capacidad de esa familia de un jugador con esa fama. */
  mediaBias(o: { media: number; pressure: number; visibility: number; hype: number; family: PlayerFamily }): number {
    return this.profile.mediaSusceptibility * MEDIA_PARAMS.amplitude * clamp(o.media, 0, 1) * (1 + o.pressure)
      * o.visibility * MEDIA_SALIENCE[o.family] * o.hype;
  }

  // --- la memoria ------------------------------------------------------------------------

  /**
   * Cuánto pesa lo que creía frente a lo nuevo: 1 es bayesiano; más, actualiza lento.
   * Confirmación: 0.5 + terquedad. Recencia: 0.5 / recency (0.2 → 2.5; 0.8 → 0.6).
   */
  get priorWeight(): number {
    return (0.5 + this.profile.stubbornness) * (0.5 / Math.max(0.05, this.profile.recency));
  }

  /** Sesgos al leer una temporada (puntos): halo de la primera y autoservicio. */
  readingBias(o: { category: TypeCategory; minutesShare: number; teamSurprise?: number; signedByDecider: boolean }): number {
    const halo = o.category === 'S' && o.teamSurprise !== undefined
      ? PLAYER_BELIEFS.halo * o.teamSurprise * (1 - this.profile.skill / 200) * Math.min(1, o.minutesShare) : 0;
    return halo + (o.signedByDecider ? PLAYER_BELIEFS.selfServing * this.profile.stubbornness : 0);
  }

  /**
   * Actualiza (o crea, sin creencia previa) lo que cree de un jugador con lo que vio en la
   * temporada (PlayerBeliefs.ts). `familyOf` da la familia de cada capacidad.
   */
  update(
    prior: IPlayerBelief | undefined, o: ISeasonObservation, season: number,
    familyOf: (k: string) => PlayerFamily | undefined, random: () => number,
  ): IPlayerBelief {
    const sdD = this.noise;
    const bias = this.readingBias(o);
    const k0 = this.priorWeight;
    const mean: Record<string, number> = {};
    const sdByFamily: Partial<Record<PlayerFamily, number>> = {};
    const drift = beliefDrift(o.age) * Math.sqrt(Math.max(1, prior ? season - prior.season : 1));
    for (const k of Object.keys(o.real)) {
      const family = familyOf(k);
      if (!family) { mean[k] = o.real[k]; continue; }
      // Lo que ve en los partidos.
      const tauD = matchExposure(o.category, family, o.minutesShare) / sdD ** 2;
      const sdMatch = 1 / Math.sqrt(tauD);
      let y = o.real[k] + this.bias({ family, age: o.age, homegrown: o.homegrown }) + bias + sdMatch * gauss(random);
      let tauY = tauD;
      // Lo que le informa el cuerpo técnico (el terco confía más en su ojo: pesa su mirada de más).
      const c = o.coach?.estimate[k];
      if (c !== undefined) {
        const tauC = 1 / Math.max(o.coach!.spread, 0.5) ** 2;
        const trust = this.ownEyeTrust;
        y = (trust * tauY * y + tauC * c) / (trust * tauY + tauC);
        tauY += tauC;
      }
      const pm = prior?.mean[k];
      if (pm === undefined || !prior) { mean[k] = Math.max(0, y); sdByFamily[family] = Math.max(sdByFamily[family] ?? 0, 1 / Math.sqrt(tauY)); continue; }
      const sdP = Math.sqrt(prior.sd[family] ** 2 + drift ** 2);
      const tauP = 1 / sdP ** 2;
      const pmNow = pm + (o.expectedChange?.[k] ?? 0);
      mean[k] = Math.max(0, (k0 * tauP * pmNow + tauY * y) / (k0 * tauP + tauY));
      sdByFamily[family] = Math.max(sdByFamily[family] ?? 0, 1 / Math.sqrt(tauP + tauY));
    }
    const sd = Object.fromEntries(FAMILIES.map((f) => [f, sdByFamily[f] ?? prior?.sd[f] ?? sdD])) as Record<PlayerFamily, number>;
    return { mean, sd, season, signedBy: prior?.signedBy };
  }

  // --- aprender y decidir ----------------------------------------------------------------

  /**
   * Lo que aprende de una temporada: lo que vio contradice sus sesgos al estimar (por familia
   * y por edad) y los corrige en parte, salvo que sea terco (15 % por temporada con terquedad
   * 0, nada con 1). El sesgo de origen no se corrige: es una preferencia, no un error.
   */
  learn(): void {
    const p = this.profile;
    const k = 1 - EVALUATION.biasLearning * (1 - clamp(p.stubbornness, 0, 1));
    for (const f of FAMILIES) p.familyBias[f] *= k;
    p.ageBias *= k;
  }

  /**
   * Lo que percibe de la química de un jugador (Chemistry.ts): la real, sobrevalorada por el
   * leal (×0.75 con lealtad 0, ×1.25 con 1), con un error que baja con su capacidad.
   */
  perceiveChemistry(value: number, random: () => number): number {
    return value * (0.75 + 0.5 * clamp(this.profile.loyalty, 0, 1)) + EVALUATION.chemistryNoise * (1 - this.profile.skill / 100) * gauss(random);
  }

  /** Cautela con lo que no conoce (puntos por punto de duda): quien sabe evaluar sabe que se equivoca. */
  get uncertaintyAversion(): number { return this.profile.skill / 100; }
}

/** El perfil de evaluador de un directivo: una vista sobre la persona (lo que aprende queda en ella). */
class DirectorProfile implements IEvaluatorProfile {
  readonly role = 'director' as const;
  readonly detail = 'capacity' as const;
  constructor(private readonly d: IDirector) {}
  get id() { return this.d.id; }
  get skill() { return this.d.capacities.playerEvaluation; }
  get familyBias() { return this.d.judgment.familyBias; }
  get ageBias() { return this.d.judgment.ageBias; }
  set ageBias(v: number) { this.d.judgment.ageBias = v; }
  get originBias() { return this.d.judgment.originBias; }
  get mediaSusceptibility() { return this.d.judgment.mediaSusceptibility; }
  get stubbornness() { return this.d.personality.commitment; }
  get recency() { return this.d.judgment.recency; }
  get loyalty() { return this.d.personality.loyalty; }
}

/** El directivo como evaluador. */
export function directorEvaluator(d: IDirector): Evaluator {
  return new Evaluator(new DirectorProfile(d));
}
