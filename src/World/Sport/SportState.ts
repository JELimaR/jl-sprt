import type { IPolityIndicators } from "../Polity/Polity";

/**
 * Estado de un deporte en un país: la "época" del deporte (docs/GESTION.md §3).
 *
 * No es un año del calendario: es cuánto se sigue el deporte (popularidad) y qué se
 * conoce y se usa (prácticas). Cada deporte avanza a su ritmo en cada país.
 *
 * - **Popularidad** (0–1): parte de la gente que lo sigue. Crece de forma logística
 *   hacia un techo que depende del atractivo propio del deporte y del país: con más
 *   ingreso hay más tiempo y plata para el ocio; con más ciudad, más deporte
 *   organizado; con poca estabilidad, crece más lento. Si el techo baja, la
 *   popularidad baja.
 * - **Prácticas**: genéricas (`PRACTICES`); cada deporte dice cuánto pesa cada una
 *   (`ISportEraProfile`). De cada práctica se guarda la parte de las instituciones del
 *   país que ya la adoptó (0 = no existe todavía). La aparición y la difusión las
 *   deciden las instituciones (paso 7 del plan); acá solo se guardan y se consultan.
 */

/** Prácticas genéricas, independientes del deporte. */
export const PRACTICES = [
  'professionalism',
  'physical-preparation',
  'sports-medicine',
  'opponent-analysis',
  'scouting',
  'international-market',
] as const;
export type PracticeId = typeof PRACTICES[number];

/** Lo propio de un deporte para su época. Lo aporta el perfil de cada deporte. */
export interface ISportEraProfile {
  sport: string;
  /** Atractivo del deporte: techo de popularidad en un país rico y urbano (0–1). */
  appeal: number;
  /** Cuánto pesa cada práctica en este deporte (0 = no aplica, 1 = central). */
  practiceWeights: Record<PracticeId, number>;
}

/** Perfil por defecto: todas las prácticas pesan lo mismo; atractivo medio. */
export function defaultSportEraProfile(sport: string): ISportEraProfile {
  const practiceWeights = Object.fromEntries(PRACTICES.map((p) => [p, 1])) as Record<PracticeId, number>;
  return { sport, appeal: 0.3, practiceWeights };
}

export interface ISportStateOptions {
  polityId: string;
  sport: string;
  profile?: ISportEraProfile;
  /** Popularidad inicial (0–1). */
  popularity?: number;
  /** Parte de las instituciones que ya adoptó cada práctica al empezar. */
  adoption?: Partial<Record<PracticeId, number>>;
}

export interface ISportStateRecord {
  year: number;
  popularity: number;
  ceiling: number;
  adoption: Record<PracticeId, number>;
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Velocidad de la logística de la popularidad (por año). */
const POPULARITY_RATE = 0.1;
/** Popularidad mínima: el deporte existe aunque casi nadie lo siga. */
const POPULARITY_FLOOR = 0.002;

export class SportState {
  readonly polityId: string;
  readonly sport: string;
  readonly profile: ISportEraProfile;
  private _popularity: number;
  private _ceiling = 0;
  private readonly _adoption: Record<PracticeId, number>;
  readonly history: ISportStateRecord[] = [];

  constructor(opts: ISportStateOptions) {
    this.polityId = opts.polityId;
    this.sport = opts.sport;
    this.profile = opts.profile ?? defaultSportEraProfile(opts.sport);
    this._popularity = clamp(opts.popularity ?? 0.02, POPULARITY_FLOOR, 1);
    this._adoption = Object.fromEntries(
      PRACTICES.map((p) => [p, clamp(opts.adoption?.[p] ?? 0, 0, 1)]),
    ) as Record<PracticeId, number>;
  }

  get key(): string { return SportState.key(this.polityId, this.sport); }
  static key(polityId: string, sport: string): string { return `${polityId}|${sport}`; }

  get popularity(): number { return this._popularity; }
  /** Techo de popularidad del último año. */
  get ceiling(): number { return this._ceiling; }

  /** Parte de las instituciones del país que adoptó la práctica (0 si no existe todavía). */
  adoption(p: PracticeId): number { return this._adoption[p]; }
  /** La práctica ya existe en el país (alguna institución la usa). */
  isAvailable(p: PracticeId): boolean { return this._adoption[p] > 0; }
  /** Cambia la parte que la adoptó (lo usan las decisiones de las instituciones). */
  setAdoption(p: PracticeId, share: number): void { this._adoption[p] = clamp(share, 0, 1); }

  /**
   * Madurez del deporte en el país (0–1): adopción media de las prácticas pesada por lo
   * que valen en este deporte. Resume la época para quien no necesita el detalle.
   */
  maturity(): number {
    let num = 0;
    let den = 0;
    for (const p of PRACTICES) {
      const w = this.profile.practiceWeights[p];
      num += w * this._adoption[p];
      den += w;
    }
    return den > 0 ? num / den : 0;
  }

  /** Techo de popularidad dado el país: atractivo × ocio (ingreso) × ciudad. */
  ceilingFor(ind: IPolityIndicators): number {
    const leisure = smooth(Math.log(ind.incomePerCapita), Math.log(2), Math.log(20));
    const urban = 0.4 + 0.6 * ind.urbanShare;
    return this.profile.appeal * (0.15 + 0.85 * leisure) * urban;
  }

  /** Avanza un año con los indicadores de ese año del país. */
  step(ind: IPolityIndicators): ISportStateRecord {
    this._ceiling = this.ceilingFor(ind);
    // Con poca estabilidad el deporte organizado crece más lento.
    const rate = POPULARITY_RATE * (0.4 + 0.6 * smooth(ind.stability, 0.15, 0.5));
    const p = this._popularity;
    this._popularity = clamp(p + rate * p * (1 - p / Math.max(this._ceiling, POPULARITY_FLOOR)), POPULARITY_FLOOR, 1);
    const rec: ISportStateRecord = {
      year: ind.year,
      popularity: this._popularity,
      ceiling: this._ceiling,
      adoption: { ...this._adoption },
    };
    this.history.push(rec);
    return rec;
  }
}
