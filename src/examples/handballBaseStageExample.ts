import { createRandomSource } from "jl-sprt-core";
import { JCalendar } from "jl-calendar";
import { getExampleTeams } from "./ExampleData";
import { League } from "../Tournament/Stage/StageGroup/League/League";
import { SingleElimination } from "../Tournament/Stage/StagePlayoff/SingleElimination/SingleElimination";
import { mostrarFecha } from "../mostrarFechaBorrar";
import { ILeagueConfig, ISingleEliminationConfig, verifyBaseStageConfig } from "../JSportModule";
import { HandballProfile } from "jl-sprt-match";
import { AdvanceAll } from '../Tournament/Advance';
import { attachExampleLogger } from "./exampleLogger";

/**
 * Ejemplo de BaseStage usando HandballProfile: una liga (2-1-0, con empates) y una copa
 * de ida y vuelta (global de goles; si empata, 7 metros).
 */
export function handballBaseStageExample() {

  const cal = JCalendar.createFromYear(1986);
  attachExampleLogger(cal);

  const selectionL = getExampleTeams(10, "handball", 'HL', 1986);
  const selectionC = getExampleTeams(48, "handball", 'HC', 1986).slice(32, 48);

  const leagueConfig: ILeagueConfig = {
    idConfig: 'HL1',
    name: 'Handball League',
    opt: 'home',
    participantsNumber: 10,

    turnHalfWeeks: [25, 26, 28, 31, 35, 37, 40, 42, 44],
    turnHalfWeeksSchedule: [9, 9, 9, 9, 9, 9, 40, 41, 42],
  };
  verifyBaseStageConfig(leagueConfig);

  const league = new League({
    id: 'HL1-1',
    season: 1986,
  }, leagueConfig, new HandballProfile(), createRandomSource('handballBaseStageExample').fork(0));

  league.assign(selectionL, cal);

  const cupConfig: ISingleEliminationConfig = {
    idConfig: 'HC1',
    name: 'Handball Cup',
    opt: 'h&a',
    participantsNumber: 16,
    roundsNumber: 4,

    // Ida y vuelta: el sorteo de cada ronda va después de la vuelta de la anterior.
    roundHalfWeeks: [[60, 61], [66, 67], [71, 72], [76, 77]],
    roundHalfWeeksSchedule: [56, 62, 68, 73],
  };
  verifyBaseStageConfig(cupConfig);

  const cup = new SingleElimination({
    id: 'HC',
    season: 1986
  }, cupConfig, new HandballProfile(), createRandomSource('handballBaseStageExample').fork(1));

  cup.assign(selectionC, cal);

  mostrarFecha(cal.now);

  AdvanceAll(cal);

  console.log(cal.events.length);

  console.table(league.getTable('finished').map((e: any) => e.getInterface()));
  console.table(cup.getTable('finished').map((e: any) => e.getInterface()));
}
