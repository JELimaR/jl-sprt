import type { IDirector } from "./Directors";
import type { IInstitutionProject } from "./Coaches";

/**
 * Contratos de los jugadores (plan SPORTS_MANAGEMENT etapa 2; docs/GESTION.md §6.1).
 *
 * - Solo con profesionalismo (la práctica de la institución): antes, los jugadores son
 *   amateurs, sin contrato ni salario, y cada temporada pueden quedar o irse.
 * - Los de la primera tienen contrato; los de las formativas, no (son de la escuela): firman
 *   el primero al llegar a la primera.
 * - **Duración:** la que ofrece el club (la elección del jugador llega con el mercado de la
 *   etapa 3), de 1 a 5 temporadas, alrededor de 2.5:
 *   - más larga a quien más valora (lo estimado contra la media de su primera: +0.15 por
 *     punto, ±1.5): al importante se lo asegura, al dudoso se lo prueba;
 *   - el primer contrato de un juvenil (21 o menos), medio año más; desde los 30, 0.4 menos
 *     por año, y de 33 en adelante, 2 como mucho;
 *   - un proyecto de desarrollo alarga los de los jóvenes (25 o menos, +1); uno de
 *     competencia acorta un poco (−0.3);
 *   - la negociación: ruido N(0, 0.6²).
 * - **Al vencer**, si quien decide no lo elige, se va libre y sin costo; si lo elige, firma
 *   uno nuevo.
 * - **Dejarlo ir antes** cuesta lo que queda del contrato (salario × temporadas), de la caja.
 *   Por eso, al armar la primera, cada temporada que le queda pesa a su favor: 1.5 puntos con
 *   manejo de la plata 50 (más quien cuida la plata), hasta tres temporadas.
 * - **Salario:** el gasto en plantel de la institución repartido entre los puestos y corrido
 *   por lo que se lo valora (×e^(0.08·diferencia)), al firmar (sin economía, 0). Hasta la
 *   etapa 4 no se descuenta del presupuesto; solo la rescisión toca la caja.
 *
 * Números fijados al diseñar; no hay datos con que calibrarlos.
 */

export interface IPlayerContract {
  institutionId: string;
  /** Primera temporada del contrato. */
  from: number;
  /** Última temporada del contrato. */
  until: number;
  /** Salario por temporada (dinero del mundo). */
  salary: number;
}

export const PLAYER_CONTRACTS = {
  /** Puntos por temporada de contrato que queda, con manejo de la plata 50. */
  pointsPerSeason: 1.5,
};

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

/**
 * Temporadas de contrato que ofrece el club.
 * @param o.relativeValue lo que estima del jugador menos la media de su primera (puntos).
 * @param o.firstContract si es el primer contrato (sube de las formativas).
 */
export function offeredContractLength(
  o: { age: number; relativeValue: number; firstContract: boolean; goal?: IInstitutionProject['goal'] }, random: () => number,
): number {
  let x = 2.5 + clamp(0.15 * o.relativeValue, -1.5, 1.5);
  if (o.firstContract && o.age <= 21) x += 0.5;
  if (o.age >= 30) x -= 0.4 * (o.age - 29);
  if (o.goal === 'develop' && o.age <= 25) x += 1;
  if (o.goal === 'compete') x -= 0.3;
  x += 0.6 * gauss(random);
  return clamp(Math.round(x), 1, o.age >= 33 ? 2 : 5);
}

/** Puntos por temporada de contrato que queda, según quien decide (cuánto le pesa pagar). */
export function contractWeightOf(d: IDirector): number {
  return PLAYER_CONTRACTS.pointsPerSeason * (0.5 + d.capacities.financialManagement / 100);
}

/**
 * Salario por temporada de un jugador que firma: el gasto en plantel repartido entre los
 * puestos, corrido por lo que se lo valora (`relativeValue`, puntos sobre la media).
 */
export function playerSalary(squadSpend: number | undefined, slots: number, relativeValue = 0): number {
  return squadSpend && slots > 0 ? (squadSpend / slots) * Math.exp(0.08 * relativeValue) : 0;
}

/** Lo que cuesta dejarlo ir al cerrar `season`: el salario de las temporadas que le quedan. */
export function releaseCost(c: IPlayerContract, season: number): number {
  return c.salary * Math.max(0, c.until - season);
}
