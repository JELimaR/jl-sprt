import { createRandomSource } from 'jl-sprt-core';
import { HINGE_EVENT_TYPES, IHingeEventType, IPolityRegime, RegimeShift } from './hingeEvents';
import { ITechnologyLevels, diffuse, initialAccess, worldTechnology } from '../Technology/technology';

/**
 * Un país (polity) como proceso externo al deporte: economía, desigualdad, IDH,
 * estabilidad social y demografía por municipio, con un paso por año.
 *
 * Es deliberadamente simple: unas pocas variables nacionales, el ingreso local
 * de cada municipio relativo al nacional, y la población que crece, se muere y
 * se mueve. Los eventos bisagra (`hingeEvents.ts`) cambian las tendencias. Ver
 * `docs/MUNDO_EXTERIOR.md`.
 */

type RandomSource = ReturnType<typeof createRandomSource>;

export interface IMunicipalityRecord {
  name: string;
  population: number;
  areaKm2: number;
  /** Aglomeración urbana a la que pertenece (vacío si es rural). */
  agglomeration?: string;
  /** Ruta administrativa, del nivel más alto al más bajo (estado, departamento...). */
  admin?: string[];
}

export interface IMunicipality {
  id: string;
  name: string;
  areaKm2: number;
  agglomeration?: string;
  admin: string[];
  population: number;
  /** Ingreso por habitante local relativo al nacional (media ponderada = 1). */
  incomeFactor: number;
}

export interface IPolityIndicators {
  year: number;
  population: number;
  /** Parte de la población en aglomeraciones o municipios de 20 000 o más. */
  urbanShare: number;
  /** Parte de la población en la aglomeración más grande. */
  primacy: number;
  incomePerCapita: number;
  /** Ingreso de la frontera mundial ese año. */
  frontierIncome: number;
  /**
   * Ingreso por habitante relativo a la frontera. Para comparar entre épocas: el
   * ingreso absoluto crece sin fin con la frontera (1.5 % por año).
   */
  relativeIncome: number;
  growth: number;
  gini: number;
  hdi: number;
  stability: number;
  birthRate: number;
  deathRate: number;
  /** Migración internacional neta (positiva = llegan). */
  netMigrationRate: number;
  regime: IPolityRegime;
  /** Lo inventado en el mundo ese año (según la frontera). */
  worldTechnology: ITechnologyLevels;
  /** Lo que llegó al país (≤ lo inventado). */
  technology: ITechnologyLevels;
}

export interface IPolityEventRecord {
  year: number;
  type: string;
  name: string;
}

export interface IPolityOptions {
  id: string;
  name: string;
  seed: number | string;
  startYear: number;
  /** Nombres de los niveles administrativos del país, de arriba a abajo. */
  adminLevels?: string[];
  /** Ingreso por habitante inicial, en dinero del mundo por año. */
  incomePerCapita?: number;
  /** Ingreso de los países más desarrollados del mundo al empezar (la frontera). */
  frontierIncome?: number;
  frontierGrowth?: number;
  gini?: number;
  hdi?: number;
  stability?: number;
  /** Tendencias de base, a las que vuelve el régimen. */
  regime?: Partial<IPolityRegime>;
  /** Sin eventos bisagra (para pruebas). */
  events?: boolean;
}

export const DEFAULT_REGIME: IPolityRegime = {
  trendGrowth: 0.008,
  giniBase: 0.36,
  centralization: 0.2,
  mobility: 0.02,
  stabilityBase: 0.6,
  openness: 0.5,
};

/** Tamaño de referencia (habitantes) para el ingreso y la atracción local. */
const SIZE_REF = 10_000;
/**
 * Costo de la congestión: las aglomeraciones grandes atraen algo menos de lo que
 * pagan, y mucho menos cuando ya concentran una parte grande del país (exp(−2·parte)).
 */
const CONGESTION = 0.03;
/** Umbral de población para contar como urbano. */
const URBAN_THRESHOLD = 20_000;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = (r: () => number): number => {
  const u = Math.max(r(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
};

interface IActiveShift { shift: RegimeShift; halfLife: number; age: number }
interface IActiveFlow { mortality: number; emigration: number; birthBonus: number; yearsLeft: number }

export class Polity {
  readonly id: string;
  readonly name: string;
  readonly adminLevels: string[];
  readonly municipalities: IMunicipality[];

  private readonly _rng: RandomSource;
  private readonly _baseline: IPolityRegime;
  private readonly _events: boolean;
  private readonly _aggloIndex = new Map<string, number[]>();
  /** Componente propio y persistente del ingreso de cada municipio (log). */
  private readonly _localTaste: number[];

  private _year: number;
  /** Año de inicio: el azar de cada año se deriva de los años transcurridos, no de la etiqueta. */
  private readonly _startYear: number;
  private _potential: number;
  private _gap = 0;
  private _income: number;
  private _frontier: number;
  private readonly _frontierGrowth: number;
  private _gini: number;
  private _hdi: number;
  /**
   * Desarrollo que marca la natalidad: el promedio de IDH y salud, el más alto alcanzado,
   * que se olvida despacio (0.0005 por año).
   */
  private _fertilityHdi: number;
  /** Salud (0–1): sigue al ingreso absoluto, porque la medicina se difunde aunque el país quede atrás. */
  private _health: number;
  private _stability: number;
  private _technology: ITechnologyLevels;
  private _growthAvg = 0.01;
  private _shifts: IActiveShift[] = [];
  private _flows: IActiveFlow[] = [];
  private readonly _lastEvent = new Map<string, number>();

  readonly history: IPolityIndicators[] = [];
  readonly eventLog: IPolityEventRecord[] = [];

  constructor(records: IMunicipalityRecord[], opts: IPolityOptions) {
    this.id = opts.id;
    this.name = opts.name;
    this.adminLevels = opts.adminLevels ?? [];
    this._rng = createRandomSource(opts.seed);
    this._baseline = { ...DEFAULT_REGIME, ...opts.regime };
    this._events = opts.events ?? true;
    this._year = opts.startYear;
    this._startYear = opts.startYear;
    this._income = this._potential = opts.incomePerCapita ?? 3;
    this._frontier = opts.frontierIncome ?? 10;
    this._frontierGrowth = opts.frontierGrowth ?? 0.015;
    this._gini = opts.gini ?? 0.42;
    this._hdi = opts.hdi ?? 0.3;
    this._fertilityHdi = this._hdi;
    this._health = this._hdi;
    this._stability = opts.stability ?? 0.55;
    this._technology = initialAccess(worldTechnology(this._frontier), this._income / this._frontier);

    const init = this._rng.fork('init');
    this.municipalities = records.map((r, i) => ({
      id: `${opts.id}-m${i}`,
      name: r.name,
      areaKm2: r.areaKm2,
      agglomeration: r.agglomeration || undefined,
      admin: r.admin ?? [],
      population: r.population,
      incomeFactor: 1,
    }));
    this.municipalities.forEach((m, i) => {
      if (!m.agglomeration) return;
      const list = this._aggloIndex.get(m.agglomeration) ?? [];
      list.push(i);
      this._aggloIndex.set(m.agglomeration, list);
    });
    this._localTaste = this.municipalities.map(() => 0.08 * gauss(init.next));
    // Ingreso local inicial en su objetivo.
    const sizes = this.sizes();
    const premium = this.urbanPremium(this.regime());
    this.municipalities.forEach((m, i) => {
      m.incomeFactor = Math.exp(premium * Math.log(sizes[i] / SIZE_REF) + this._localTaste[i]);
    });
    this.normalizeIncome();
  }

  get year(): number { return this._year; }
  get incomePerCapita(): number { return this._income; }
  get gini(): number { return this._gini; }
  get hdi(): number { return this._hdi; }
  get stability(): number { return this._stability; }
  /** Lo que llegó al país de la tecnología del mundo. */
  get technology(): ITechnologyLevels { return { ...this._technology }; }
  get frontierIncome(): number { return this._frontier; }
  get population(): number { return this.municipalities.reduce((s, m) => s + m.population, 0); }

  /** Las tendencias vigentes: la base más los corrimientos de los eventos, desvanecidos. */
  regime(): IPolityRegime {
    const r = { ...this._baseline };
    for (const s of this._shifts) {
      const k = Math.pow(0.5, s.age / s.halfLife);
      for (const key of Object.keys(s.shift) as (keyof IPolityRegime)[]) r[key] += (s.shift[key] ?? 0) * k;
    }
    r.centralization = Math.tanh(r.centralization);
    r.mobility = Math.max(0, r.mobility);
    r.giniBase = clamp(r.giniBase, 0.2, 0.6);
    r.stabilityBase = clamp(r.stabilityBase, 0.1, 0.9);
    r.openness = clamp(r.openness, 0, 1);
    return r;
  }

  /** Tamaño de cada municipio a efectos económicos: el de su aglomeración, o el propio. */
  sizes(): number[] {
    const aggloPop = new Map<string, number>();
    for (const [a, idx] of this._aggloIndex) aggloPop.set(a, idx.reduce((s, i) => s + this.municipalities[i].population, 0));
    return this.municipalities.map(m => Math.max(1, m.agglomeration ? aggloPop.get(m.agglomeration)! : m.population));
  }

  /** Ingreso por habitante de un municipio. */
  localIncome(m: IMunicipality): number { return this._income * m.incomeFactor; }

  /** Avanza un año. */
  step(): IPolityIndicators {
    const year = ++this._year;
    const rnd = this._rng.fork(`year-${year - this._startYear}`);
    const r = rnd.next;

    // 1. Eventos bisagra.
    let outputShock = 0;
    let stabilityShock = 0;
    if (this._events) {
      for (const type of HINGE_EVENT_TYPES) {
        if (r() >= this.eventRate(type, year)) continue;
        const eff = type.draw(rnd.fork(type.id).next);
        outputShock += eff.outputShock ?? 0;
        stabilityShock += eff.stabilityShock ?? 0;
        for (const s of eff.shifts) this._shifts.push({ ...s, age: 0 });
        if (eff.excessMortality || eff.emigration) {
          this._flows.push({ mortality: eff.excessMortality ?? 0, emigration: eff.emigration ?? 0, birthBonus: 0, yearsLeft: eff.years ?? 1 });
        }
        this._lastEvent.set(type.id, year);
        this.eventLog.push({ year, type: type.id, name: type.name });
      }
    }
    const regime = this.regime();

    // 2. Economía: tendencia más alcance a la frontera (más rápido con estabilidad), ciclo y golpes.
    this._frontier *= Math.exp(this._frontierGrowth);
    const distance = Math.log(this._frontier / this._potential);
    // Por debajo de la frontera se alcanza (más rápido con estabilidad); por encima se frena.
    const catchUp = distance > 0 ? 0.02 * distance * this._stability : 0.04 * distance;
    this._potential *= Math.exp(regime.trendGrowth + catchUp);
    this._gap = 0.5 * this._gap + 0.02 * gauss(r) + outputShock;
    const prev = this._income;
    this._income = this._potential * Math.exp(this._gap);
    const growth = this._income / prev - 1;
    this._growthAvg = 0.7 * this._growthAvg + 0.3 * growth;

    // 3. Desigualdad: estructural más la joroba del desarrollo (Kuznets).
    const lnY = Math.log(this._income);
    const kuznets = 0.07 * Math.exp(-((lnY - Math.log(8)) ** 2) / 2);
    this._gini = clamp(this._gini + 0.08 * (regime.giniBase + kuznets - this._gini) + 0.003 * gauss(r), 0.2, 0.7);

    // 4. IDH: sigue al ingreso con retraso, la desigualdad lo baja.
    // Mitad absoluto (lo que se puede comprar: salud, escuela) y mitad relativo a la frontera
    // (la posición del país en su época): un país que quedó atrás no llega al IDH de los ricos
    // solo porque la frontera crezca.
    const incomeIndex = 0.5 * clamp(lnY / Math.log(40), 0, 1) + 0.5 * smooth(this._income / this._frontier, 0.1, 1);
    const hdiTarget = clamp(0.1 + 0.85 * incomeIndex - 0.3 * Math.max(0, this._gini - 0.3), 0.05, 0.98);
    this._hdi = clamp(this._hdi + 0.06 * (hdiTarget - this._hdi), 0, 1);
    const healthTarget = clamp(0.1 + 0.85 * clamp(lnY / Math.log(40), 0, 1), 0.05, 0.98);
    this._health = clamp(this._health + 0.06 * (healthTarget - this._health), 0, 1);

    // 5. Estabilidad: crecer la sube; la desigualdad la baja.
    const stabTarget = regime.stabilityBase + 2.5 * (this._growthAvg - 0.01) - 0.8 * (this._gini - 0.38) + 0.2 * (this._hdi - 0.5);
    this._stability = clamp(this._stability + 0.2 * (stabTarget - this._stability) + stabilityShock + 0.02 * gauss(r), 0.02, 0.98);

    // 6. Demografía: la transición la marca el IDH.
    let excessMortality = 0;
    let emigration = 0;
    let birthBonus = 0;
    for (const f of this._flows) {
      excessMortality += f.mortality; emigration += f.emigration; birthBonus += f.birthBonus; f.yearsLeft--;
      // Al terminar una mortandad grande (conflicto, epidemia fuerte), repunte de nacimientos.
      if (f.yearsLeft === 0 && f.mortality >= 0.002) this._flows.push({ mortality: 0, emigration: 0, birthBonus: 0.003, yearsLeft: 6 });
    }
    this._flows = this._flows.filter(f => f.yearsLeft > 0);
    // Transición: de 45 a 12 ‰; con desarrollo muy alto baja hasta 8 ‰ (debajo del reemplazo).
    // Las crisis bajan la natalidad hasta un 10 %; tras una mortandad, repunta.
    // La natalidad que bajó no vuelve a subir con el IDH: sigue al más alto alcanzado.
    this._fertilityHdi = Math.max((this._hdi + this._health) / 2, this._fertilityHdi - 0.0005);
    const fh = this._fertilityHdi;
    const birthRate = (0.012 + 0.033 * (1 - smooth(fh, 0.3, 0.72)) - 0.004 * smooth(fh, 0.82, 0.95))
      * (0.9 + 0.1 * smooth(this._stability, 0.2, 0.6)) + birthBonus;
    const deathRate = 0.008 + 0.024 * (1 - smooth(this._health, 0.2, 0.62)) + 0.003 * smooth(this._health, 0.75, 0.95) + excessMortality;
    // Migración internacional: llega gente con estabilidad, crecimiento y un ingreso cercano a
    // la frontera (los países ricos con natalidad baja se sostienen así); se va con lo contrario.
    const relative = this._income / this._frontier;
    const netMigrationRate = clamp(
      0.004 * (this._stability - 0.5) + 0.1 * (this._growthAvg - 0.015) + 0.006 * (smooth(relative, 0.4, 1) - 0.5),
      -0.008, 0.008,
    ) - emigration;

    // 7. Ingreso local: la prima de las grandes aglomeraciones crece con la centralización.
    const sizes = this.sizes();
    const premium = this.urbanPremium(regime);
    this.municipalities.forEach((m, i) => {
      this._localTaste[i] = 0.97 * this._localTaste[i] + 0.02 * gauss(r);
      const target = premium * Math.log(sizes[i] / SIZE_REF) + this._localTaste[i];
      m.incomeFactor = Math.exp(Math.log(m.incomeFactor) + 0.1 * (target - Math.log(m.incomeFactor)));
    });
    this.normalizeIncome();

    // 8. Migración interna: la gente va hacia donde se gana más (y, con centralización, hacia lo grande).
    const mobility = regime.mobility * (0.5 + 0.5 * smooth(this._hdi, 0.25, 0.6));
    const total0 = this.population;
    const pull = this.municipalities.map((m, i) => Math.pow(
      m.incomeFactor * Math.pow(sizes[i] / SIZE_REF, 0.1 * regime.centralization - CONGESTION) * Math.exp(-2 * sizes[i] / total0),
      1.5,
    ));
    const total = this.population;
    const meanPull = this.municipalities.reduce((s, m, i) => s + m.population * pull[i], 0) / total;
    const flow = this.municipalities.map((m, i) => Math.max(-0.04 * m.population, mobility * m.population * (pull[i] / meanPull - 1)));
    const out = flow.filter(f => f < 0).reduce((s, f) => s - f, 0);
    const inn = flow.filter(f => f > 0).reduce((s, f) => s + f, 0);
    const k = inn > 0 ? out / inn : 0;

    // 9. Población: nacimientos (más en lo rural), muertes, migración interna e internacional.
    const sizesUrban = sizes.map(s => s >= URBAN_THRESHOLD);
    const intlWeight = this.municipalities.reduce((s, m, i) => s + m.population * pull[i], 0);
    const net = netMigrationRate * total;
    this.municipalities.forEach((m, i) => {
      const births = birthRate * (sizesUrban[i] ? 0.88 : 1.15) * m.population;
      const deaths = deathRate * m.population;
      const internal = flow[i] > 0 ? flow[i] * k : flow[i];
      const intl = net > 0 ? net * m.population * pull[i] / intlWeight : net * m.population / total;
      m.population = Math.max(0, m.population + births - deaths + internal + intl);
    });

    // La migración movió gente hacia lo más rico: se vuelve a normalizar el ingreso local.
    this.normalizeIncome();

    // La tecnología del mundo llega al país (después de la economía del año).
    this._technology = diffuse(this._technology, worldTechnology(this._frontier), this._income / this._frontier, regime.openness);

    for (const s of this._shifts) s.age++;
    this._shifts = this._shifts.filter(s => Math.pow(0.5, s.age / s.halfLife) > 0.02);

    const ind = this.indicators({ year, growth, birthRate, deathRate, netMigrationRate, regime });
    this.history.push(ind);
    return ind;
  }

  /** Avanza hasta el año dado (incluido). */
  runUntil(year: number): IPolityIndicators[] {
    const out: IPolityIndicators[] = [];
    while (this._year < year) out.push(this.step());
    return out;
  }

  /** Tamaño de cada aglomeración (y de cada municipio rural), de mayor a menor. */
  agglomerations(): { name: string; population: number }[] {
    const out: { name: string; population: number }[] = [];
    for (const [a, idx] of this._aggloIndex) out.push({ name: a, population: idx.reduce((s, i) => s + this.municipalities[i].population, 0) });
    for (const m of this.municipalities) if (!m.agglomeration) out.push({ name: m.name, population: m.population });
    return out.sort((x, y) => y.population - x.population);
  }

  /**
   * Una aglomeración (o un municipio rural, por su nombre): su población y su ingreso
   * local relativo al nacional (media ponderada por población).
   */
  agglomeration(name: string): { population: number; incomeFactor: number } | undefined {
    const idx = this._aggloIndex.get(name)
      ?? (() => { const i = this.municipalities.findIndex(m => !m.agglomeration && m.name === name); return i >= 0 ? [i] : undefined; })();
    if (!idx) return undefined;
    const population = idx.reduce((s, i) => s + this.municipalities[i].population, 0);
    const income = idx.reduce((s, i) => s + this.municipalities[i].population * this.municipalities[i].incomeFactor, 0);
    return { population, incomeFactor: population > 0 ? income / population : 1 };
  }

  private eventRate(type: IHingeEventType, year: number): number {
    const rate = type.baseRate * Math.exp(type.instabilitySensitivity * (0.5 - this._stability));
    const last = this._lastEvent.get(type.id);
    return last !== undefined && year - last < 8 ? rate * 0.3 : rate;
  }

  private urbanPremium(regime: IPolityRegime): number {
    return clamp(0.08 + 0.06 * regime.centralization, 0.01, 0.2);
  }

  private normalizeIncome(): void {
    const total = this.population;
    const mean = this.municipalities.reduce((s, m) => s + m.population * m.incomeFactor, 0) / total;
    for (const m of this.municipalities) m.incomeFactor /= mean;
  }

  private indicators(x: Omit<IPolityIndicators, 'population' | 'urbanShare' | 'primacy' | 'incomePerCapita' | 'frontierIncome' | 'relativeIncome' | 'gini' | 'hdi' | 'stability' | 'worldTechnology' | 'technology'>): IPolityIndicators {
    const total = this.population;
    const sizes = this.sizes();
    const urban = this.municipalities.reduce((s, m, i) => s + (sizes[i] >= URBAN_THRESHOLD ? m.population : 0), 0);
    const largest = this.agglomerations()[0]?.population ?? 0;
    return {
      ...x,
      population: total,
      urbanShare: urban / total,
      primacy: largest / total,
      incomePerCapita: this._income,
      frontierIncome: this._frontier,
      relativeIncome: this._income / this._frontier,
      gini: this._gini,
      hdi: this._hdi,
      stability: this._stability,
      regime: { ...x.regime },
      worldTechnology: worldTechnology(this._frontier),
      technology: { ...this._technology },
    };
  }
}

/**
 * Lleva un país de referencia (por ejemplo, el de un CSV con el país "de hoy")
 * a un estado anterior: menos gente, menos urbana y con las ciudades menos
 * desiguales entre sí. Lo rural conserva su estructura; lo urbano se comprime
 * con un exponente (pob^compression).
 */
export function backcastMunicipalities(
  reference: IMunicipalityRecord[],
  opts: { totalPopulation: number; urbanShare: number; compression?: number },
): IMunicipalityRecord[] {
  const beta = opts.compression ?? 0.85;
  const urbanRef = reference.filter(m => m.agglomeration).reduce((s, m) => s + Math.pow(m.population, beta), 0);
  const ruralRef = reference.filter(m => !m.agglomeration).reduce((s, m) => s + m.population, 0);
  const ku = opts.urbanShare * opts.totalPopulation / urbanRef;
  const kr = (1 - opts.urbanShare) * opts.totalPopulation / ruralRef;
  return reference.map(m => ({
    ...m,
    population: m.agglomeration ? ku * Math.pow(m.population, beta) : kr * m.population,
  }));
}

/** Lee el CSV de municipios (Municipio, Poblacion, Superficie_km2, Ciudad_Asociada[, niveles...]). */
export function parseMunicipalitiesCsv(text: string): IMunicipalityRecord[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim() !== '');
  const header = lines[0].split(',');
  const col = (n: string) => header.indexOf(n);
  const [iName, iPop, iArea, iCity] = [col('Municipio'), col('Poblacion'), col('Superficie_km2'), col('Ciudad_Asociada')];
  if ([iName, iPop, iArea].some(i => i < 0)) throw new Error('CSV de municipios: faltan columnas');
  const adminCols = header.map((h, i) => i).filter(i => ![iName, iPop, iArea, iCity].includes(i));
  return lines.slice(1).map(line => {
    const c = line.split(',');
    return {
      name: c[iName],
      population: Number(c[iPop]),
      areaKm2: Number(c[iArea]),
      agglomeration: iCity >= 0 && c[iCity] ? c[iCity] : undefined,
      admin: adminCols.map(i => c[i]).filter(Boolean),
    };
  });
}
