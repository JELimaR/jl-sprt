import { createRandomSource } from "jl-sprt-core";
import { JCalendar, JDateTime } from "jl-calendar";
import { getExampleTeams } from "./ExampleData";
import { mostrarFecha } from "../mostrarFechaBorrar";
import { SimulationContext } from "../Tournament/SimulationContext";
import { StageGroup } from "../Tournament/Stage/StageGroup/StageGroup";
import { AdvanceAll } from '../Tournament/Advance';
import { IStageGroupConfig } from "../JSportModule";
import { IRankItem } from "../JSportModule/Ranking";
import { Ranking, TypeRanking } from "../JSportModule/Ranking";
import { FootballProfile, FootballTeam } from "jl-sprt-match";

const selection = getExampleTeams(150, "football", 'Team') as FootballTeam[];

export function stageLeagueExample() {

  const cal = JCalendar.createFromYear(1986);
  const ctx = new SimulationContext(cal, createRandomSource('stageLeagueExample'));

  const rankItemArr: IRankItem[] = selection.map((t: FootballTeam, i: number) => { return { pos: i + 1, team: t, origin: 'rankingInicial' } });
  const ranking: Ranking = Ranking.fromRankItemArr('rankingInicial', rankItemArr);
  ctx.store.set(ranking.context, ranking);

  mostrarFecha(cal.now)

  const SG = new StageGroup({ id: 'League', season: 1987 }, stageLeagueconfig, ctx, new FootballProfile());

  AdvanceAll(cal)

  // console.log()
  mostrarFecha(cal.events[0].dateTime)

  console.table(SG.getTable('finished').map(e => e.getInterface()))

  console.log(SG.groups.map(l => {
    return l.teamsArr.map((t => t.id))
  }))

  ctx.store.forEach((ranking: Ranking, key: string) => {
    if (key !== 'rankingInicial') {
      console.table(ranking.getRankTable().map((e: IRankItem) => { return { ...e, team: e.team.id } }));
    }
  })

}

const stageLeagueconfig: IStageGroupConfig = {
  idConfig: 'firstLeague',
  name: '1st Division',
  type: 'group',

  hwStart: 9,
  intervalOfDrawDate: 204,
  hwEnd: 93,

  bombos: [20],
  drawRulesValidate: [],
  participantsPerGroup: [20],

  qualifyConditions: [{ rankId: 'rankingInicial', season: 'previus', minRankPos: 1, maxRankPos: 20 }],

  bsConfig: {
    idConfig: 'idLeague',
    name: '',
    opt: 'h&a',
    participantsNumber: -1,
    turnHalfWeeks: [
      10, 12, 14, 16, 18, 20,
      22, 24, 26, 30, 32, 34,
      36, 38, 40, 42, 44, 46, 48,
      56, 58, 60, 62, 64, 66,
      68, 70, 72, 74, 76, 78,
      80, 82, 84, 86, 88, 90, 92,
    ],
    turnHalfWeeksSchedule: [
      9, 9, 9, 10, 12, 14,
      16, 18, 20, 22, 24, 26,
      28, 30, 32, 34, 36, 38, 40,
      55, 55, 55, 56, 58, 60,
      62, 64, 66, 68, 70, 72,
      74, 76, 78, 80, 80, 80, 92,
    ],
  }
}
