import type { IRandomSource } from "jl-sprt-core";
import type { Institution } from "../../JSportModule/data/Entities/Institution";
import type { SportWorld } from "../SportWorld";
import type { IDirector } from "./Directors";
import type { IInstitutionEconomyState } from "./Economy";

/**
 * Decisiones de gestión entre temporadas (docs/GESTION.md §6, plan SPORTS_MANAGEMENT
 * etapa 1, paso 1).
 *
 * Toda decisión de una institución pasa por un DECISOR con entrada y salida fijas:
 * recibe el contexto de la temporada que cerró y devuelve una lista de acciones. El
 * mundo las aplica. Así, el decisor de la simulación (personas con capacidades,
 * sesgos y personalidad) y, más adelante, una persona desde la app son
 * intercambiables.
 */

/**
 * Una acción de gestión. Cada tipo (`kind`) se registra con su aplicador en el mundo
 * (`SportWorld.registerManagementAction`); una acción sin aplicador es un error.
 */
export interface IManagementAction {
  kind: string;
  [key: string]: unknown;
}

/** Lo que ve un decisor al decidir. */
export interface IInstitutionSeasonContext {
  /** Temporada que acaba de cerrar. */
  season: number;
  institution: Institution;
  /** El mundo, para leer rankings, la federación, el país... No se modifica desde acá. */
  world: SportWorld;
  /** Azar propio de esta institución en esta temporada. */
  random: IRandomSource;
  /** Quiénes la dirigen (si se registró su dirigencia). */
  management?: IInstitutionManagement;
  /** Su economía (si tiene ciudad): caja, ingresos de la temporada, presupuesto por defecto. */
  economy?: Readonly<IInstitutionEconomyState>;
  /**
   * La ronda: `season`, las decisiones del cierre; `vacancies`, otra institución se llevó a
   * un entrenador suyo durante el mercado y hay que cubrir el puesto (solo responden los
   * decisores de entrenadores). Sin valor: `season`.
   */
  round?: 'season' | 'vacancies';
}

/** La dirigencia de una institución. */
export interface IInstitutionManagement {
  institutionId: string;
  /** País de la institución: de ahí sale el estado de su deporte (su época). */
  polityId?: string;
  /** Su ciudad: de ahí sale su público. */
  agglomeration?: string;
  president: IDirector;
  /** Solo si el deporte del país ya es profesional. */
  sportingDirector?: IDirector;
}

export interface IInstitutionDecider {
  decide(ctx: IInstitutionSeasonContext): IManagementAction[];
  /**
   * Decisiones a mitad de temporada (opcional): con el resultado parcial, por ahora solo el
   * despido anticipado del entrenador (`SportWorld.midSeasonReview`).
   */
  decideMidSeason?(ctx: IMidSeasonContext): IManagementAction[];
}

/** Lo que ve un decisor a mitad de temporada. */
export interface IMidSeasonContext extends Omit<IInstitutionSeasonContext, 'round'> {
  /** Media semana del año en que se decide. */
  hw: number;
  /** Resultado parcial (0–1; 1 = la mejor) y parte de la temporada jugada (0–1). */
  partial: number;
  played: number;
}

/** Aplica una acción de un tipo sobre su institución. */
export type ManagementActionHandler = (world: SportWorld, institution: Institution, action: IManagementAction) => void;

/** Lo decidido por una institución en un cierre de temporada. */
export interface IManagementRecord {
  season: number;
  institutionId: string;
  actions: IManagementAction[];
}

/** El decisor que no hace nada: el mundo sigue como antes de la gestión. */
export const PASSIVE_DECIDER: IInstitutionDecider = { decide: () => [] };

/**
 * Junta varios decisores: cada uno decide con su propia fuente de azar (`random.fork(k)`) y
 * las acciones se aplican en el orden de los decisores.
 */
export function combineDeciders(...deciders: IInstitutionDecider[]): IInstitutionDecider {
  return {
    decide: (ctx) => deciders.flatMap((d, k) => d.decide({ ...ctx, random: ctx.random.fork(`d${k}`) })),
    decideMidSeason: (ctx) => deciders.flatMap((d, k) => d.decideMidSeason?.({ ...ctx, random: ctx.random.fork(`d${k}`) }) ?? []),
  };
}

/**
 * Fase del ciclo de la temporada:
 *  - `in-season`: la temporada está abierta (o por correr);
 *  - `closed`: rankings consolidados, ascensos y descensos aplicados, el país avanzó;
 *  - `decided`: las instituciones ya decidieron; falta abrir la siguiente.
 */
export type SeasonPhase = 'in-season' | 'closed' | 'decided';
