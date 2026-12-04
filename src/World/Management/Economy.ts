/**
 * Economía mínima de las instituciones (docs/GESTION.md §7; plan SPORTS_MANAGEMENT
 * etapa 1, paso 5).
 *
 * - **Reputación:** dos memorias de los resultados (0–1, 1 = la mejor de su federación):
 *   la reciente (se mueve un 30 % por temporada hacia el resultado) y la tradición (un
 *   3 %: décadas). Juntas dan el **atractivo** exp(1.5·reciente + 2.5·tradición).
 * - **Masa social:** los que siguen el deporte en el país (población × popularidad):
 *   - el 80 % sigue a una institución de su ciudad (su aglomeración): se reparten entre
 *     las de ese deporte por atractivo, con una opción de afuera (no seguir a ninguna de
 *     la ciudad) de peso 0.5. Las instituciones de una misma ciudad comparten el público;
 *   - el 20 % sigue a una institución del país sin importar dónde vive: se reparten por
 *     atractivo al cuadrado (se concentran en las grandes).
 *   La masa social se mueve un 30 % por temporada hacia ese objetivo (los hinchas son
 *   fieles).
 * - **Ingresos:** cada seguidor gasta en la institución una parte de su ingreso: 0.2 %
 *   en la época amateur (cuotas), hasta 1.2 % con el deporte profesional (entradas,
 *   cuotas, consumo). El ingreso es el local (el de su ciudad).
 * - **Gastos:** el presupuesto de la temporada (plantel, cantera, funcionamiento). Lo fija
 *   la dirigencia (`set-budget`); si no, se gasta lo que entró más un cuarto de la caja
 *   (con ahorro gasta algo de más; con deuda, devuelve un cuarto por temporada).
 * - **Restricción:** la deuda no puede pasar la mitad de los ingresos de la temporada.
 *
 * La unidad es el dinero del mundo; para comparar entre épocas y países, cada registro
 * trae los montos divididos por el ingreso por habitante del país ese año.
 *
 * Todos los números se fijaron al diseñar; no hay datos con que calibrarlos.
 */

export const BUDGET_ITEMS = ['squad', 'youth', 'operations'] as const;
export type BudgetItem = typeof BUDGET_ITEMS[number];

export interface IBudget {
  /** Total a gastar en la temporada (dinero del mundo). */
  total: number;
  /** Parte de cada rubro (suman 1). */
  shares: Record<BudgetItem, number>;
}

export const DEFAULT_BUDGET_SHARES: Record<BudgetItem, number> = { squad: 0.6, youth: 0.2, operations: 0.2 };

export interface IReputation {
  /** Memoria corta de los resultados (0–1). */
  recent: number;
  /** Memoria larga (0–1): décadas. */
  tradition: number;
}

export interface IInstitutionEconomyState {
  reputation: IReputation;
  /** Seguidores (personas). Sin valor hasta la primera temporada con economía. */
  followers?: number;
  /** Caja (dinero del mundo); negativa = deuda. */
  cash: number;
  /** Presupuesto de la temporada en curso (sin valor: se gasta la regla por defecto). */
  budget?: IBudget;
  /** Ingresos de la última temporada cerrada. */
  lastRevenue?: number;
}

/** Lo que la economía necesita saber del país y del deporte. */
export interface IEconomyMarket {
  /** Población del país. */
  population: number;
  /** Ingreso por habitante del país. */
  incomePerCapita: number;
  /** Popularidad del deporte en el país (0–1). */
  popularity: number;
  /** Parte de las instituciones del deporte que ya es profesional (0–1). */
  professionalism: number;
  /** Población e ingreso relativo de una aglomeración. */
  agglomeration(name: string): { population: number; incomeFactor: number } | undefined;
}

/** Una institución en el cierre: dónde está y cómo le fue. */
export interface IEconomyEntry {
  id: string;
  agglomeration: string;
  /** Resultado de la temporada (0–1; 1 = la mejor de su federación). Sin valor: no cambia la reputación. */
  performance?: number;
  state: IInstitutionEconomyState;
}

export interface IEconomyRecord {
  season: number;
  institutionId: string;
  followers: number;
  reputation: IReputation;
  revenue: number;
  expenses: number;
  cash: number;
  /** Lo mismo, en ingresos por habitante del país ese año. */
  relative: { revenue: number; expenses: number; cash: number };
}

export const ECONOMY_PARAMS = {
  recentRate: 0.3,
  traditionRate: 0.03,
  recentWeight: 1.5,
  traditionWeight: 2.5,
  nationalShare: 0.2,
  outsideOption: 0.5,
  followerRate: 0.3,
  amateurSpend: 0.002,
  professionalSpend: 0.01,
  debtLimit: 0.5,
  savingsSpend: 0.25,
};

const P = ECONOMY_PARAMS;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

export function attraction(r: IReputation): number {
  return Math.exp(P.recentWeight * r.recent + P.traditionWeight * r.tradition);
}

export function updateReputation(r: IReputation, performance: number): IReputation {
  const p = clamp01(performance);
  return { recent: r.recent + P.recentRate * (p - r.recent), tradition: r.tradition + P.traditionRate * (p - r.tradition) };
}

/** Parte del ingreso que cada seguidor gasta en su institución. */
export function spendShare(professionalism: number): number {
  return P.amateurSpend + P.professionalSpend * clamp01(professionalism);
}

/**
 * Seguidores objetivo de las instituciones de UN deporte en UN país, con su reputación
 * ya actualizada.
 */
export function followerTargets(entries: IEconomyEntry[], market: IEconomyMarket): Map<string, number> {
  const fans = market.population * market.popularity;
  const out = new Map<string, number>();
  const a = new Map(entries.map((e) => [e.id, attraction(e.state.reputation)]));
  const sq = entries.reduce((s, e) => s + a.get(e.id)! ** 2, 0);
  for (const e of entries) out.set(e.id, sq > 0 ? fans * P.nationalShare * a.get(e.id)! ** 2 / sq : 0);
  const byCity = new Map<string, IEconomyEntry[]>();
  for (const e of entries) byCity.set(e.agglomeration, [...(byCity.get(e.agglomeration) ?? []), e]);
  for (const [city, list] of byCity) {
    const pop = market.agglomeration(city)?.population ?? 0;
    const local = pop * market.popularity * (1 - P.nationalShare);
    const den = list.reduce((s, e) => s + a.get(e.id)!, 0) + P.outsideOption;
    for (const e of list) out.set(e.id, out.get(e.id)! + local * a.get(e.id)! / den);
  }
  return out;
}

/** Lo que se gasta si la dirigencia no fijó un presupuesto. */
export function defaultBudgetTotal(revenue: number, cash: number): number {
  return Math.max(0, revenue + P.savingsSpend * cash);
}

/** Lo más que se puede gastar: lo que entra, la caja y la deuda permitida. */
export function spendingLimit(expectedRevenue: number, cash: number): number {
  return Math.max(0, expectedRevenue * (1 + P.debtLimit) + cash);
}

/**
 * Cierra la economía de una temporada para las instituciones de UN deporte en UN país:
 * reputación, seguidores, ingresos, gastos y caja. Modifica los estados y devuelve los
 * registros.
 */
export function runSeasonEconomy(season: number, entries: IEconomyEntry[], market: IEconomyMarket): IEconomyRecord[] {
  for (const e of entries) {
    if (e.performance !== undefined) e.state.reputation = updateReputation(e.state.reputation, e.performance);
  }
  const targets = followerTargets(entries, market);
  const share = spendShare(market.professionalism);
  return entries.map((e) => {
    const s = e.state;
    const target = targets.get(e.id)!;
    s.followers = s.followers === undefined ? target : s.followers + P.followerRate * (target - s.followers);
    const localIncome = market.incomePerCapita * (market.agglomeration(e.agglomeration)?.incomeFactor ?? 1);
    const revenue = s.followers * share * localIncome;
    // Sin presupuesto (primera temporada o sin decisión): la regla por defecto con lo que entró.
    const planned = s.budget?.total ?? defaultBudgetTotal(revenue, s.cash);
    const expenses = Math.min(planned, spendingLimit(revenue, s.cash));
    s.cash += revenue - expenses;
    s.lastRevenue = revenue;
    s.budget = { total: defaultBudgetTotal(revenue, s.cash), shares: s.budget?.shares ?? { ...DEFAULT_BUDGET_SHARES } };
    const y = market.incomePerCapita;
    return {
      season, institutionId: e.id, followers: s.followers, reputation: { ...s.reputation },
      revenue, expenses, cash: s.cash,
      relative: { revenue: revenue / y, expenses: expenses / y, cash: s.cash / y },
    };
  });
}
