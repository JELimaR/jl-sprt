import { JCalendar } from "jl-calendar";
import type { IRandomSource } from "jl-sprt-core";
import { RankingStore } from "../JSportModule/Ranking/RankingStore";
import { TournamentConfigStore } from "./TournamentConfigStore";
import { RivalryRegistry } from "./Rivalry";

/**
 * Contexto de una simulación.
 *
 * Agrupa las dependencias que atraviesan toda la construcción de un torneo y que
 * comparten el mismo ciclo de vida (una simulación / temporada):
 *  - `calendar`: el calendario donde se agendan y disparan los eventos.
 *  - `store`: el registro de rankings finalizados (`rs_`, `tr_`, `fr_`, `ini_`).
 *  - `tournaments`: el registro de configs de torneos (`ITournamentConfig` por
 *    `idConfig`). Análogo al `store` pero para "qué torneos existen y cómo se
 *    relacionan"; es el prerrequisito de la validación cross-tournament y de la
 *    resolución diferida de equipos (ver docs/plans/RUNTIME_VALIDATIONS.md §7).
 *  - `random`: fuente de azar raíz de la simulación. Cada etapa deriva la suya
 *    (`random.fork(season).fork(stageId)`) y de ella salen sus sorteos y partidos,
 *    así la historia es reproducible y no depende del orden de simulación.
 *
 * Antes, el store de rankings era un singleton de módulo (`globalFinishedRankingsMap`),
 * lo que hacía que distintas corridas (y los tests) compartieran estado global. Ahora
 * las dependencias se inyectan a través de este contexto, que se threadea por
 * `Tournament -> Phase -> Stage -> Event`, igual que el calendario.
 */
export class SimulationContext {
  readonly calendar: JCalendar;
  readonly store: RankingStore;
  readonly tournaments: TournamentConfigStore;
  readonly random: IRandomSource;
  /**
   * Rivalidades entre clubes (Rivalry.ts): las usa la importancia de cada partido y se
   * actualizan con los resultados.
   */
  readonly rivalries: RivalryRegistry;

  constructor(
    calendar: JCalendar,
    random: IRandomSource,
    store: RankingStore = new RankingStore(),
    tournaments: TournamentConfigStore = new TournamentConfigStore(),
    rivalries: RivalryRegistry = new RivalryRegistry(),
  ) {
    if (!random) throw new Error('SimulationContext: random source is required');
    this.calendar = calendar;
    this.random = random;
    this.store = store;
    this.tournaments = tournaments;
    this.rivalries = rivalries;
  }
}

/**
 * Crea un contexto de simulación nuevo con stores vacíos.
 */
export function createSimulationContext(
  calendar: JCalendar,
  random: IRandomSource,
  store?: RankingStore,
  tournaments?: TournamentConfigStore,
): SimulationContext {
  return new SimulationContext(calendar, random, store, tournaments);
}
