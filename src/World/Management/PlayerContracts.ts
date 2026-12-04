import type { IDirector } from "./Directors";
import type { IInstitutionProject } from "./Coaches";

/**
 * Contratos de los jugadores (plan SPORTS_MANAGEMENT etapa 2; docs/GESTION.md §6.1).
 *
 * - Los de la primera tienen contrato; los de las formativas, no (son de la escuela): firman
 *   el primero al llegar a la primera.
 * - **Duración** según la edad y el proyecto: hasta 23 años, 3 temporadas (4 en un proyecto
 *   de desarrollo); de 24 a 29, 2 (3 en uno de desarrollo); de 30 en adelante, 1.
 * - **Al vencer**, si quien decide no lo elige, se va libre y sin costo; si lo elige, firma
 *   uno nuevo.
 * - **Dejarlo ir antes** cuesta lo que queda del contrato (salario × temporadas), de la caja.
 *   Por eso, al armar la primera, cada temporada que le queda pesa a su favor: 1.5 puntos con
 *   manejo de la plata 50 (más quien cuida la plata), hasta tres temporadas.
 * - **Salario:** el gasto en plantel de la institución repartido entre los puestos, al firmar
 *   (sin economía, 0). Hasta la etapa 4 no se descuenta del presupuesto; solo la rescisión
 *   toca la caja.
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

/** Temporadas de contrato que ofrece, según la edad del jugador y el proyecto en curso. */
export function playerContractLength(age: number, goal?: IInstitutionProject['goal']): number {
  const develop = goal === 'develop' ? 1 : 0;
  if (age <= 23) return 3 + develop;
  if (age <= 29) return 2 + develop;
  return 1;
}

/** Puntos por temporada de contrato que queda, según quien decide (cuánto le pesa pagar). */
export function contractWeightOf(d: IDirector): number {
  return PLAYER_CONTRACTS.pointsPerSeason * (0.5 + d.capacities.financialManagement / 100);
}

/** Salario por temporada de un jugador que firma: el gasto en plantel repartido entre los puestos. */
export function playerSalary(squadSpend: number | undefined, slots: number): number {
  return squadSpend && slots > 0 ? squadSpend / slots : 0;
}

/** Lo que cuesta dejarlo ir al cerrar `season`: el salario de las temporadas que le quedan. */
export function releaseCost(c: IPlayerContract, season: number): number {
  return c.salary * Math.max(0, c.until - season);
}
