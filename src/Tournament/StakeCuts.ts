import type { IGenericRankItem } from "../JSportModule/Ranking/interfaces";
import { getStagesOfTournament } from "../JSportModule/data/elementsDataFunc";
import type { TournamentConfigStore } from "./TournamentConfigStore";

/**
 * Cortes de una tabla: las posiciones donde cambia el destino de un equipo (campeón,
 * clasificación a la fase siguiente o a otro torneo, ascenso, descenso). Un corte `b`
 * separa las posiciones 1..b de b+1..n. Los usa la importancia de los partidos de liga
 * (MatchImportance.ts): pelear cerca de un corte es tener algo en juego.
 *
 * No hace falta saber qué significa cada corte (si estar arriba es bueno o malo): basta con
 * saber dónde están. Se deducen de quienes **consumen** los rankings:
 *
 * - **Dentro del torneo y entre torneos:** las etapas que toman posiciones del ranking de
 *   esta etapa (`rs_<etapa>`) o del ranking final del torneo (`tr_<torneo>`), en sus
 *   `qualifyConditions`.
 * - **Las reglas del ranking final del torneo** (`qualyRules`): el sistema de ligas les
 *   agrega el campeón, los ascensos y los descensos.
 *
 * Las posiciones del ranking final se traducen a las de la etapa con la lista de
 * procedencia de la última fase (`rankItemList`); las de la etapa, a las de cada grupo
 * (la tabla de una etapa de grupos ordena primero por posición dentro del grupo).
 */
export type TRange = { minRankPos: number, maxRankPos: number };

/** Cortes de un conjunto de rangos sobre una tabla de n posiciones. */
export function cutsOfRanges(ranges: TRange[], n: number): number[] {
  const cuts = new Set<number>();
  for (const r of ranges) {
    if (r.minRankPos > 1) cuts.add(r.minRankPos - 1);
    if (r.maxRankPos < n) cuts.add(r.maxRankPos);
  }
  return [...cuts].filter((b) => b >= 1 && b < n).sort((a, b) => a - b);
}

/** Rangos que otros toman de un ranking (`rs_…` o `tr_…`), en todos los torneos registrados. */
function consumedRanges(rankId: string, store: TournamentConfigStore): TRange[] {
  const out: TRange[] = [];
  for (const t of store.all()) {
    for (const stage of getStagesOfTournament(t)) {
      for (const qc of stage.qualifyConditions) if (qc.rankId === rankId) out.push({ minRankPos: qc.minRankPos, maxRankPos: qc.maxRankPos });
    }
  }
  return out;
}

/**
 * Cortes de la tabla de una etapa (posiciones del ranking `rs_<etapa>`, 1..n): los que
 * consumen ese ranking y, si la etapa alimenta el ranking final del torneo, los cortes del
 * ranking final traducidos a la etapa.
 */
export function stageCuts(stageId: string, n: number, store: TournamentConfigStore): number[] {
  const ranges = consumedRanges(`rs_${stageId}`, store);
  const tournament = store.getStageIndex().get(stageId);
  if (tournament && tournament.phases.length) {
    const last = tournament.phases[tournament.phases.length - 1];
    // Todo torneo tiene un campeón (el corte 1 del ranking final).
    const finalRanges = [{ minRankPos: 1, maxRankPos: 1 }, ...store.getFinalRules(tournament.idConfig), ...consumedRanges(`tr_${tournament.idConfig}`, store)];
    const items: IGenericRankItem[] = last.rankItemList;
    // Posición final k ↔ (origen, pos). Un corte final b (posiciones 1..b) se traduce en la
    // etapa a la cantidad de esas posiciones que vienen de ella.
    for (const b of cutsOfRanges(finalRanges, items.length)) {
      const fromStage = items.slice(0, b).filter((it) => it.origin === `rs_${stageId}`).map((it) => it.pos);
      if (fromStage.length) ranges.push({ minRankPos: 1, maxRankPos: Math.max(...fromStage) });
    }
  }
  return cutsOfRanges(ranges, n);
}

/**
 * Cortes de un grupo a partir de los de su etapa, con `groups` grupos: la tabla de la etapa
 * ordena primero por posición en el grupo, así que el corte b de la etapa es el corte
 * ⌈b / grupos⌉ del grupo (si b no es múltiplo, los de esa posición pelean por ser de los
 * mejores entre los grupos, y también tienen algo en juego).
 */
export function groupCuts(stageCutsList: number[], groups: number, groupSize: number): number[] {
  const cuts = new Set<number>();
  for (const b of stageCutsList) {
    const g = groups > 1 ? (b % groups === 0 ? b / groups : Math.ceil(b / groups)) : b;
    if (g >= 1 && g < groupSize) cuts.add(g);
  }
  return [...cuts].sort((a, b) => a - b);
}

/**
 * Peso de lo que decide una etapa de eliminación (su ronda final separa la posición 1 de
 * la 2 de la etapa): 1 si define al campeón del torneo; `secondary` si separa un corte (el
 * tercero clasifica a otro torneo, por ejemplo); `honor` si solo ordena posiciones sin
 * consecuencias (el partido por el tercer puesto). Así una fase final con dos etapas (la
 * final y el tercer puesto) no las trata igual.
 */
export function playoffStakeWeight(stageId: string, n: number, store: TournamentConfigStore, secondary = 0.8, honor = 0.5): number {
  const tournament = store.getStageIndex().get(stageId);
  if (!tournament || !tournament.phases.length) return 1;
  const last = tournament.phases[tournament.phases.length - 1];
  const first = last.rankItemList[0];
  if (first && first.origin === `rs_${stageId}` && first.pos === 1) return 1;
  return stageCuts(stageId, n, store).includes(1) ? secondary : honor;
}
