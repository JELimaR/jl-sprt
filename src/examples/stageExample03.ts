import { createRandomSource } from "jl-sprt-core";
import { JCalendar, JDateTime } from "jl-calendar";
import { getExampleTeams } from "./ExampleData";
import { mostrarFecha } from "../mostrarFechaBorrar";
import { AdvanceAll } from '../Tournament/Advance';
import { stageExampleData } from "./stageExampleData";
import { SimulationContext } from "../Tournament/SimulationContext";
import { StageGroup } from "../Tournament/Stage/StageGroup/StageGroup";
import { TGS } from "../Tournament/Stage/Stage";
import { StagePlayoff } from "../Tournament/Stage/StagePlayoff/StagePlayoff";
import { IElementInfo, IRankItem, IStageConfig, IStageGroupConfig, IStagePlayoffConfig, Ranking } from "../JSportModule";
import { FootballTeam, FootballProfile } from "jl-sprt-match";

const {
  s1,
  s3,
} = stageExampleData;
const selection = getExampleTeams(150, "football", 'Team') as FootballTeam[];

const stages: TGS[] = [];

export function stageExample03() {

  const cal = JCalendar.createFromYear(1986);
  const ctx = new SimulationContext(cal, createRandomSource('stageExample03'));

  const rankItemArr: IRankItem[] = selection.map((t: FootballTeam, i: number) => { return { pos: i + 1, team: t, origin: 'rankingInicial' } });
  const ranking: Ranking = Ranking.fromRankItemArr('rankingInicial', rankItemArr);
  ctx.store.set(ranking.context, ranking);

  mostrarFecha(cal.now)

  // const SE1 = new StagePlayoff(s1.info, s1.config, ctx);
  const SE1 = create(s1.info, s1.config, ctx);
  stages.push(SE1);

  const SE3 = create(s3.info, s3.config, ctx);
  stages.push(SE3);

  AdvanceAll(cal)

  stages.forEach((s: TGS) => {
    if (s instanceof StagePlayoff)
      console.table(SE1.getTable('finished').map(e => e.getInterface()))
    else if (s instanceof StageGroup) {
      console.table(SE3.getTable('finished').map(e => e.getInterface()))
    }
  })


  ctx.store.forEach((ranking: Ranking, key: string) => {
    if (key !== 'rankingInicial') {
      console.table(ranking.getRankTable().map((e: IRankItem) => { return { ...e, team: e.team.id } }));
    }
  })

  // console.log(stages)

}

function create(info: IElementInfo, config: IStageConfig, ctx: SimulationContext): TGS {
  // throw new Error(`sdfg  dsfg dfsg dsfg`)
  if (config.type == 'group') {
    const sconfig = config as IStageGroupConfig;
    return new StageGroup(info, sconfig, ctx, new FootballProfile());
  } else if (config.type == 'playoff') {
    const sconfig = config as IStagePlayoffConfig;
    return new StagePlayoff(info, sconfig, ctx, new FootballProfile());
  } else {
    throw new Error(`not implemented. (en StageConstructor)`)
  }
}