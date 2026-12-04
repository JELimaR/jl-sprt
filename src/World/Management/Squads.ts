import { isOverAge, overAgeQuota, youthCategoryOf, selectByTemplate, missingSlots } from "jl-sprt-match";
import type { IClubPlayer, IClubSport } from "jl-sprt-match";
import { CATEGORIES, type TypeCategory } from "jl-sprt-core";
import { estimateCapacity, ownEyeTrust, type IDirector, type PlayerFamily } from "./Directors";

/**
 * Planteles de todas las categorías de una institución (plan SPORTS_MANAGEMENT etapa 1,
 * paso 6; docs/GESTION.md §6).
 *
 * Es la lógica de la simulación de club de jl-sprt-match (`clubSimulation.ts`) llevada al
 * dominio, con una diferencia de fondo: se decide con lo que se ESTIMA, no con los valores
 * reales. Cada jugador se valora con lo que estima el cuerpo técnico de su categoría
 * combinado con la mirada de quien decide lo deportivo (el director deportivo o, sin él,
 * el presidente), cada uno con su ruido y sus sesgos.
 *
 * Entre temporadas:
 *  1. Se retiran los que llegan a la edad de retiro; cada juvenil pasa a la categoría de su edad.
 *  2. La primera se arma por puestos entre los que estaban, toda la cantera y los candidatos
 *     del mercado. Se prefiere a los que ya estaban y a los de la casa (continuidad, y el
 *     sesgo de origen de quien decide).
 *  3. Cada categoría, de la reserva a la menor, se queda con los mejores por puestos entre
 *     los de su edad y los más chicos (juegan para arriba si superan por un margen a los de
 *     su edad); la reserva suma un cupo de mayores. Las vacantes se cubren con chicos
 *     nuevos (en la menor, la entrada a la escuela).
 *  4. Los que no tienen lugar quedan libres (o se retiran, los de 33 o más).
 */

type AnyCaps = Record<string, number>;

/** Un jugador visto por la institución: el real y lo que se estima de él. */
export interface ISquadPlayerView {
  player: IClubPlayer;
  age: number;
  /** Categoría en que estaba (los del mercado, 'S'). */
  category: TypeCategory;
  /** Formado en la institución. */
  homegrown: boolean;
  /** Estaba en la primera la temporada que terminó. */
  wasSenior: boolean;
  /** Capacidades estimadas. */
  estimate: AnyCaps;
  /** Cuánto duda quien decide de lo que vale (desvío de su valoración, puntos). Sin valor, nada. */
  uncertainty?: number;
  /** Temporadas de contrato que le quedan después de la que cierra (0 o sin valor: vence o no tiene). */
  contractRemaining?: number;
}

export interface ISquadPlanParams {
  /** Edad a la que todo jugador se retira. */
  retirementAge: number;
  /** Puntos que un juvenil debe superar a los de su edad para jugar en una categoría superior. */
  playUpMargin: number;
  /** Ventaja de los que ya estaban en la primera y de los de la casa. */
  continuityBonus: number;
  /** Sesgo de origen de quien decide (puntos extra a los de la casa; < 0, prefiere a los de afuera). */
  originBias: number;
  /**
   * Preferencia por lo seguro al armar la primera: puntos a los de 27 o más y, con el signo
   * contrario, a los de 21 o menos (> 0 prefiere al veterano conocido; < 0, al juvenil).
   */
  veteranBias: number;
  /** Puntos a los candidatos del mercado (la presión del ambiente empuja a fichar; mediaAmbience.ts). */
  signingBias: number;
  /**
   * Puntos por temporada de contrato que le queda a un jugador (hasta tres): dejarlo ir
   * cuesta lo que queda del contrato (contratos de jugadores, etapa 2).
   */
  contractWeight: number;
  /**
   * Cautela con lo que no conoce: puntos menos por cada punto de duda (`uncertainty`). Quien
   * sabe que estima con error descuenta al que conoce poco (si no, ficha al que más se
   * sobreestimó: la maldición del ganador).
   */
  uncertaintyAversion: number;
}

export const DEFAULT_SQUAD_PLAN_PARAMS: ISquadPlanParams = {
  retirementAge: 37, playUpMargin: 2, continuityBonus: 1, originBias: 0, veteranBias: 0, signingBias: 0, contractWeight: 0, uncertaintyAversion: 0,
};

export interface ISquadPlan {
  /** Dónde juega cada uno la temporada siguiente (id → categoría y puesto). */
  assignment: Map<string, { category: TypeCategory; slot: string }>;
  /** Candidatos del mercado que se incorporan. */
  signed: string[];
  released: string[];
  retired: string[];
  /** Puestos a cubrir con chicos nuevos, por categoría. */
  intake: Partial<Record<TypeCategory, string[]>>;
  /** Juveniles que juegan en una categoría superior a la suya (sin contar la primera). */
  playingUp: number;
  /** Mayores en la reserva (cupo). */
  reserveOverAge: number;
}

/** Una vista del jugador cuyas capacidades son las estimadas (para valorar con el adaptador del deporte). */
export function estimatedView(v: ISquadPlayerView): IClubPlayer {
  const view = Object.create(v.player) as IClubPlayer;
  Object.defineProperty(view, 'system', { value: { ...v.player.system, capacities: v.estimate } });
  Object.defineProperty(view, 'id', { value: v.player.id });
  return view;
}

const YOUTH_DESC = CATEGORIES.filter((c) => c !== 'S'); // S23 … S13

/**
 * Lo que la personalidad y el juicio de quien decide ponen en el plan: la lealtad con lo
 * que ya tiene (continuidad: 0 a 2 puntos, 1 con lealtad 0.5), su sesgo de origen y su
 * aversión al riesgo (preferencia por los veteranos: ±2 puntos en los extremos).
 */
export function squadPlanParamsOf(d: IDirector): Partial<ISquadPlanParams> {
  return {
    continuityBonus: 2 * d.personality.loyalty,
    originBias: d.judgment.originBias,
    veteranBias: 4 * (d.personality.riskAversion - 0.5),
    // Sabe cuánto se equivoca quien sabe evaluar: el que no, confía en lo que ve.
    uncertaintyAversion: d.capacities.playerEvaluation / 100,
  };
}

/**
 * Arma los planteles de la temporada siguiente. `categories` son las que tiene la
 * institución (las que tienen team); `market`, los candidatos de afuera.
 */
export function planSquads(
  S: IClubSport, categories: readonly TypeCategory[], players: ISquadPlayerView[], market: ISquadPlayerView[],
  params: Partial<ISquadPlanParams> = {},
): ISquadPlan {
  const P = { ...DEFAULT_SQUAD_PLAN_PARAMS, ...params };
  const has = new Set(categories);
  const plan: ISquadPlan = { assignment: new Map(), signed: [], released: [], retired: [], intake: {}, playingUp: 0, reserveOverAge: 0 };
  const views = new Map<IClubPlayer, ISquadPlayerView>();
  const viewOf = (v: ISquadPlayerView) => { const x = estimatedView(v); views.set(x, v); return x; };

  // 1. Retiros y categoría por edad.
  const groups = new Map<TypeCategory, ISquadPlayerView[]>(CATEGORIES.map((c) => [c, []]));
  for (const v of players) {
    if (v.age >= P.retirementAge) { plan.retired.push(v.player.id); continue; }
    groups.get(v.category === 'S' ? 'S' : youthCategoryOf(v.age))!.push(v);
  }
  const placed = new Set<string>();
  const youth = YOUTH_DESC.flatMap((c) => groups.get(c)!);

  // 2. La primera.
  const fromMarket = new Set(market);
  if (has.has('S')) {
    const pool = [...groups.get('S')!, ...youth, ...market].map(viewOf);
    const chosen = selectByTemplate(S, pool, S.template, (x) => {
      const v = views.get(x)!;
      const veteran = v.age >= 27 ? P.veteranBias : v.age <= 21 ? -P.veteranBias : 0;
      return (v.wasSenior || v.homegrown ? P.continuityBonus : 0) + (v.homegrown ? P.originBias : 0) + veteran
        + (fromMarket.has(v) ? P.signingBias : 0) - P.uncertaintyAversion * (v.uncertainty ?? 0) + P.contractWeight * Math.min(3, Math.max(0, v.contractRemaining ?? 0));
    });
    for (const [x, slot] of chosen) {
      const v = views.get(x)!;
      plan.assignment.set(v.player.id, { category: 'S', slot });
      placed.add(v.player.id);
      if (fromMarket.has(v)) plan.signed.push(v.player.id);
    }
  }

  // 3. La reserva y las formativas, de la mayor a la menor.
  YOUTH_DESC.forEach((c, k) => {
    if (!has.has(c)) return;
    const own = groups.get(c)!.filter((v) => !placed.has(v.player.id));
    const younger = YOUTH_DESC.slice(k + 1).flatMap((y) => groups.get(y)!).filter((v) => !placed.has(v.player.id));
    const overAge = c === 'S23' ? groups.get('S')!.filter((v) => !placed.has(v.player.id)) : [];
    const kept = selectByTemplate(S, [...own, ...younger, ...overAge].map(viewOf), S.template,
      (x) => { const v = views.get(x)!; return youthCategoryOf(v.age) === c || isOverAge(c, v.age) ? 0 : -P.playUpMargin; },
      { applies: (x) => isOverAge(c, views.get(x)!.age), max: overAgeQuota(c, S.template.length) });
    for (const [x, slot] of kept) {
      const v = views.get(x)!;
      plan.assignment.set(v.player.id, { category: c, slot });
      placed.add(v.player.id);
      if (isOverAge(c, v.age)) plan.reserveOverAge++;
      else if (youthCategoryOf(v.age) !== c) plan.playingUp++;
    }
    const need = missingSlots(S.template, kept.values());
    if (need.length) plan.intake[c] = need;
  });

  // 4. Los que no tienen lugar.
  for (const v of [...groups.get('S')!, ...youth]) {
    if (placed.has(v.player.id)) continue;
    if (v.age >= 33) plan.retired.push(v.player.id); else plan.released.push(v.player.id);
  }
  return plan;
}

/**
 * Lo que quien decide estima de las capacidades de un jugador, combinado con lo que le
 * informa el cuerpo técnico (si lo hay): promedio pesado por la inversa de las varianzas.
 * Los sesgos de cada uno entran en su estimación.
 *
 * @param coach lo que estima el cuerpo técnico y su desvío (sin cuerpo técnico, solo el director).
 * @param familyOf familia de cada capacidad (las constitutivas, como la altura, se ven bien: sin ruido).
 */
export function combinedEstimate(
  director: IDirector, real: AnyCaps, age: number, homegrown: boolean,
  familyOf: (capacity: string) => PlayerFamily | undefined, random: () => number,
  coach?: { estimate: AnyCaps; spread: number },
): AnyCaps {
  const out: AnyCaps = {};
  const sdD = 12 - 0.1 * director.capacities.playerEvaluation;
  for (const k of Object.keys(real)) {
    const family = familyOf(k);
    if (!family) { out[k] = real[k]; continue; }
    const d = estimateCapacity(director, { value: real[k], family, age, homegrown }, random);
    if (!coach || coach.estimate[k] === undefined) { out[k] = Math.max(0, d); continue; }
    const wc = 1 / Math.max(coach.spread, 0.5) ** 2, wd = ownEyeTrust(director) / sdD ** 2;
    out[k] = Math.max(0, (wc * coach.estimate[k] + wd * d) / (wc + wd));
  }
  return out;
}

/**
 * Nivel de generación según el gasto relativo: cada vez que se duplica el gasto respecto
 * de la mediana de las instituciones del deporte en el país, `perDoubling` puntos más
 * (acotado a ±`cap`). Sin datos (sin economía), el nivel base.
 */
export function levelFromSpending(base: number, spending: number | undefined, reference: number | undefined, perDoubling: number, cap: number): number {
  if (spending === undefined || reference === undefined || !(reference > 0)) return base;
  const x = perDoubling * Math.log2(Math.max(spending, 1e-9) / reference);
  return base + Math.max(-cap, Math.min(cap, x));
}
