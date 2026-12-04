import { createRandomSource } from "jl-sprt-core";
import type { IPolityIndicators } from "../Polity/Polity";
import { diffuseShare, leisureOf, practiceGate } from "./practiceDiffusion";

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
 *   popularidad baja. El techo además se mueve con:
 *   - la **competencia**: los otros deportes del país le quitan atención
 *     (÷ (1 + 2·popularidad de los demás));
 *   - la **moda**: un factor persistente con ruido (log AR(1), 0.95; desvío ≈ 0.16);
 *   - **eventos del deporte**: edad de oro, escándalo, llegada a un medio masivo. Son
 *     golpes a la moda que se desvanecen con ella (vida media ≈ 14 años).
 * - **Prácticas**: genéricas (`PRACTICES`); cada deporte dice cuánto pesa cada una
 *   (`ISportEraProfile`). De cada práctica se guarda la parte de las instituciones del
 *   país que ya la adoptó (0 = no existe todavía). Aparecen y se difunden solas
 *   (`practiceDiffusion.ts`: innovación e imitación, con lo que la época permite); las
 *   instituciones del mundo con dirigencia deciden además por su cuenta.
 * - **Madurez y medios en la popularidad:** el techo se multiplica por
 *   (0.6 + 0.4·madurez)·(0.85 + 0.15·medios): un deporte profesional, con preparación y
 *   análisis, y que se ve en los medios, atrae más (1 en un deporte maduro con medios
 *   modernos; 0.51 en los comienzos).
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
  /** Semilla de la moda y los eventos (por defecto, la clave país|deporte). */
  seed?: number | string;
  /** Sin moda ni eventos (para pruebas). */
  noise?: boolean;
  /**
   * Las prácticas se difunden solas y la madurez y los medios suben el techo (por defecto,
   * sí). Con false, la adopción queda como se fije (`setAdoption`) y el techo es el de antes.
   */
  diffusion?: boolean;
}

export interface ISportStateRecord {
  year: number;
  popularity: number;
  ceiling: number;
  /** Factor de moda (1 = neutro). */
  fashion: number;
  adoption: Record<PracticeId, number>;
}

/** Eventos propios de un deporte en un país. */
export interface ISportEventType {
  id: string;
  name: string;
  /** Tasa anual. */
  rate: number;
  /** Golpe al log de la moda (sorteado entre min y max). */
  impulse: [number, number];
  /** La tasa se multiplica por (popularidad / techo)^k: k > 0, más probable si el deporte ya es grande. */
  sizeSensitivity: number;
}

export const SPORT_EVENT_TYPES: ISportEventType[] = [
  { id: 'golden-age', name: 'Edad de oro (una generación brillante)', rate: 0.02, impulse: [0.15, 0.35], sizeSensitivity: 0 },
  { id: 'scandal', name: 'Escándalo (corrupción, violencia, arreglos)', rate: 0.015, impulse: [-0.35, -0.15], sizeSensitivity: 1 },
  { id: 'mass-media', name: 'Llega a un medio masivo', rate: 0.01, impulse: [0.15, 0.3], sizeSensitivity: 1 },
  { id: 'decline', name: 'Pierde el interés de los jóvenes', rate: 0.012, impulse: [-0.3, -0.1], sizeSensitivity: 0 },
];

export interface ISportEventRecord { year: number; type: string; name: string; impulse: number }

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Velocidad de la logística de la popularidad (por año). */
const POPULARITY_RATE = 0.1;
/** Popularidad mínima: el deporte existe aunque casi nadie lo siga. */
const POPULARITY_FLOOR = 0.002;
/** Persistencia anual del log de la moda. */
const FASHION_PERSISTENCE = 0.95;
/** Ruido anual del log de la moda. */
const FASHION_NOISE = 0.05;
/** Cuánto le quitan a un deporte los demás: techo ÷ (1 + k·popularidad de los demás). */
const RIVALRY = 2;

export class SportState {
  readonly polityId: string;
  readonly sport: string;
  readonly profile: ISportEraProfile;
  private _popularity: number;
  private _ceiling = 0;
  private _logFashion = 0;
  private readonly _adoption: Record<PracticeId, number>;
  private readonly _rng: ReturnType<typeof createRandomSource>;
  private readonly _noise: boolean;
  private readonly _diffusion: boolean;
  /** Primer año avanzado: el azar se deriva de los años transcurridos, no de la etiqueta. */
  private _baseYear?: number;
  readonly history: ISportStateRecord[] = [];
  readonly eventLog: ISportEventRecord[] = [];

  constructor(opts: ISportStateOptions) {
    this.polityId = opts.polityId;
    this.sport = opts.sport;
    this.profile = opts.profile ?? defaultSportEraProfile(opts.sport);
    this._popularity = clamp(opts.popularity ?? 0.02, POPULARITY_FLOOR, 1);
    this._adoption = Object.fromEntries(
      PRACTICES.map((p) => [p, clamp(opts.adoption?.[p] ?? 0, 0, 1)]),
    ) as Record<PracticeId, number>;
    this._noise = opts.noise ?? true;
    this._diffusion = opts.diffusion ?? true;
    this._rng = createRandomSource(opts.seed ?? `${opts.polityId}|${opts.sport}`);
  }

  get key(): string { return SportState.key(this.polityId, this.sport); }
  static key(polityId: string, sport: string): string { return `${polityId}|${sport}`; }

  get popularity(): number { return this._popularity; }
  /** Techo de popularidad del último año. */
  get ceiling(): number { return this._ceiling; }
  /** Factor de moda vigente (1 = neutro). */
  get fashion(): number { return Math.exp(this._logFashion); }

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

  /**
   * Techo de popularidad dado el país: atractivo × ocio (ingreso) × ciudad × moda,
   * dividido por la competencia de los otros deportes del país.
   *
   * @param rivals suma de la popularidad de los otros deportes del país.
   */
  ceilingFor(ind: IPolityIndicators, rivals = 0): number {
    const leisure = leisureOf(ind.incomePerCapita);
    const urban = 0.4 + 0.6 * ind.urbanShare;
    const era = this._diffusion ? (0.6 + 0.4 * this.maturity()) * (0.85 + 0.15 * (ind.technology?.media ?? 0)) : 1;
    const base = this.profile.appeal * (0.15 + 0.85 * leisure) * urban * this.fashion * era;
    return Math.min(1, base / (1 + RIVALRY * rivals));
  }

  /**
   * Avanza un año con los indicadores de ese año del país.
   *
   * @param rivals suma de la popularidad de los otros deportes del país al empezar el año.
   */
  step(ind: IPolityIndicators, rivals = 0): ISportStateRecord {
    if (this._noise) {
      this._baseYear ??= ind.year;
      const rnd = this._rng.fork(`year-${ind.year - this._baseYear}`);
      const r = rnd.next;
      const z = Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());
      this._logFashion = FASHION_PERSISTENCE * this._logFashion + FASHION_NOISE * z;
      const size = this._ceiling > 0 ? clamp(this._popularity / this._ceiling, 0, 1) : 0;
      for (const ev of SPORT_EVENT_TYPES) {
        if (r() >= ev.rate * Math.pow(size, ev.sizeSensitivity)) continue;
        const impulse = ev.impulse[0] + (ev.impulse[1] - ev.impulse[0]) * r();
        this._logFashion += impulse;
        this.eventLog.push({ year: ind.year, type: ev.id, name: ev.name, impulse });
      }
      this._logFashion = clamp(this._logFashion, -1, 1);
    }
    this._ceiling = this.ceilingFor(ind, rivals);
    // Con poca estabilidad el deporte organizado crece más lento.
    const rate = POPULARITY_RATE * (0.4 + 0.6 * smooth(ind.stability, 0.15, 0.5));
    const p = this._popularity;
    this._popularity = clamp(p + rate * p * (1 - p / Math.max(this._ceiling, POPULARITY_FLOOR)), POPULARITY_FLOOR, 1);
    if (this._diffusion) {
      // Las prácticas, con lo del año anterior: todas ven la misma foto.
      const before = { ...this._adoption };
      for (const pr of PRACTICES) {
        this._adoption[pr] = diffuseShare(before[pr], practiceGate(pr, ind, this._popularity, before), ind.regime.openness);
      }
    }
    const rec: ISportStateRecord = {
      year: ind.year,
      popularity: this._popularity,
      ceiling: this._ceiling,
      fashion: this.fashion,
      adoption: { ...this._adoption },
    };
    this.history.push(rec);
    return rec;
  }
}
