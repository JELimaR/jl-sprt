import { createRandomSource } from "jl-sprt-core";

import { JCalendar, JDateTime } from "jl-calendar";
import { getExampleTeams } from "./ExampleData";
import { mostrarFecha } from "../mostrarFechaBorrar";
import { SimulationContext } from "../Tournament/SimulationContext";
import { StageGroup } from "../Tournament/Stage/StageGroup/StageGroup";
import { AdvanceAll } from '../Tournament/Advance';
import { IStageGroupConfig } from "../JSportModule";
import { IRankItem, TypeRanking, Ranking } from "../JSportModule";
import { FootballProfile, FootballTeam } from "jl-sprt-match";

const selection = getExampleTeams(80, "football", 'Team') as FootballTeam[];

export function specialStageGroupExample() {

  const cal = JCalendar.createFromYear(168);
  const ctx = new SimulationContext(cal, createRandomSource('specialStageGroupExample'));

  const rankItemArr: IRankItem[] = selection.map((t: FootballTeam, i: number) => { return { pos: i + 1, team: t, origin: `C${(i % 13) + 1}` } });
  const ranking: TypeRanking = { context: 'rankingInicial', items: rankItemArr, teams: rankItemArr.map(e => e.team) }
  ctx.store.set(ranking.context, Ranking.fromTypeRanking(ranking));

  mostrarFecha(cal.now)

  const SG = new StageGroup({ id: 'League', season: 168 }, stageLeagueconfig, ctx, new FootballProfile());

  AdvanceAll(cal)

  // console.log()
  mostrarFecha(cal.events[0].dateTime)

  console.table(SG.getTable('finished').map(e => e.getInterface()))

  console.log(SG.groups.map(l => {
    return l.teamsArr.map((t => t.id))
  }))
  SG.groups.forEach(l => {
    console.log()
    console.log(l.info.id)
    console.table(l.getTable('finished').map(e => e.getInterface()))
  })

  ctx.store.forEach((ranking: Ranking, key: string) => {
    if (key !== 'rankingInicial') {
      console.table(ranking.getRankTable().map((e: IRankItem) => { return { ...e, team: e.team.id } }));
    }
  })

}

const stageLeagueconfig: IStageGroupConfig = {
  idConfig: 'f06',
  name: 'group stage',
  type: 'group',

  hwStart: 95,
  intervalOfDrawDate: 185,
  hwEnd: 105,

  bombos: [13, 13, 13],

  drawRulesValidate: [],
  participantsPerGroup: [8, 8, 8, 8, 7],

  qualifyConditions: [{ rankId: 'rankingInicial', season: 'previus', minRankPos: 1, maxRankPos: 39 }],

  bsConfig: {
    idConfig: 'idLeague',
    name: '',
    opt: 'neutral',
    participantsNumber: -1,
    turnHalfWeeks: [
      95, 96, 98, 100, 102, 103, 104
    ],
    turnHalfWeeksSchedule: [
      95, 95, 95, 95, 95, 95, 95
    ],
  }
}