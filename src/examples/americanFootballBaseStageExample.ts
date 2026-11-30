import { createRandomSource } from "jl-sprt-core";
import { JCalendar, JDateTime } from "jl-calendar";
import { getExampleTeams } from "./ExampleData";
import { League } from "../Tournament/Stage/StageGroup/League/League";
import { SingleElimination } from "../Tournament/Stage/StagePlayoff/SingleElimination/SingleElimination";
import { mostrarFecha } from "../mostrarFechaBorrar";
import { ILeagueConfig, ISingleEliminationConfig, verifyBaseStageConfig } from "../JSportModule";
import { AmericanFootballProfile } from "jl-sprt-match";
import { AdvanceAll } from '../Tournament/Advance';
import { attachExampleLogger } from "./exampleLogger";

/**
 * Ejemplo de BaseStage usando AmericanFootballProfile.
 * Espejo de volleyBaseStageExample, pero con el profile de American Football.
 */
export function americanFootballBaseStageExample() {

  const cal = JCalendar.createFromYear(1986);
  attachExampleLogger(cal);

  const selectionL = getExampleTeams(10, "american-football", 'AFL');
  const selectionC = getExampleTeams(132, "american-football", 'AFC').slice(100, 133);

  // league creation
  const leagueConfig: ILeagueConfig = {
    idConfig: 'AFL1',
    name: 'American Football League',
    opt: 'neutral',
    participantsNumber: 10,

    turnHalfWeeks: [25, 26, 28, 31, 35, 37, 40, 42, 44],
    turnHalfWeeksSchedule: [9, 9, 9, 9, 9, 9, 40, 41, 42],
  };
  verifyBaseStageConfig(leagueConfig);

  const league = new League({
    id: 'AFL1-1',
    season: 1986,
  }, leagueConfig, new AmericanFootballProfile(), createRandomSource('americanFootballBaseStageExample').fork(0));

  league.assign(selectionL, cal);

  // single elimination creation
  const singleConfig: ISingleEliminationConfig = {
    idConfig: 'AFC1',
    name: 'American Football Cup',
    opt: 'home',
    participantsNumber: 32,
    roundsNumber: 5,

    roundHalfWeeks: [[62, 63], [68, 69], [72, 74], [76, 79], [82, 84]],
    roundHalfWeeksSchedule: [56, 63, 70, 75, 80]
  };
  verifyBaseStageConfig(singleConfig);

  const singleElimination = new SingleElimination({
    id: 'AFC',
    season: 1986
  }, singleConfig, new AmericanFootballProfile(), createRandomSource('americanFootballBaseStageExample').fork(1));

  singleElimination.assign(selectionC, cal);

  mostrarFecha(cal.now);

  AdvanceAll(cal);

  console.log(cal.events.length);

  console.table(league.getTable('finished').map(e => e.getInterface()));
  console.table(singleElimination.getTable('finished').map(e => e.getInterface()));
}
