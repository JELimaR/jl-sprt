import { createRandomSource } from "jl-sprt-core";
import { JCalendar, JDateTime } from "jl-calendar";
import { getExampleTeams } from "./ExampleData";
import { StagePlayoff } from "../Tournament/Stage/StagePlayoff/StagePlayoff";
import { mostrarFecha } from "../mostrarFechaBorrar";
import { AdvanceAll } from '../Tournament/Advance';
import { stageExampleData } from "./stageExampleData";
import { SimulationContext } from "../Tournament/SimulationContext";
import { IRankItem, TypeRanking, Ranking } from "../JSportModule";
import { FootballProfile, FootballTeam } from "jl-sprt-match";

const {
  s1,
  s2,
} = stageExampleData;
const selection = getExampleTeams(150, "football", 'Team') as FootballTeam[];

export function stageExample01() {

  const cal = JCalendar.createFromYear(1986);
  const ctx = new SimulationContext(cal, createRandomSource('stageExample01'));

  const rankItemArr: IRankItem[] = selection.map((t: FootballTeam, i: number) => { return { pos: i + 1, team: t, origin: 'rankingInicial' } });
  const ranking: TypeRanking = { context: 'rankingInicial', items: rankItemArr, teams: rankItemArr.map(e => e.team) }
  ctx.store.set(ranking.context, Ranking.fromTypeRanking(ranking));

  mostrarFecha(cal.now)

  const SE1 = new StagePlayoff(s1.info, s1.config, ctx, new FootballProfile());

  const SE2 = new StagePlayoff(s2.info, s2.config, ctx, new FootballProfile());

  AdvanceAll(cal)

  console.table(SE1.getTable('finished').map(e => e.getInterface()))
  console.table(SE2.getTable('finished').map(e => e.getInterface()))

  ctx.store.forEach((ranking: Ranking, key: string) => {
    if (key !== 'rankingInicial') {
      console.table(ranking.getRankTable().map((e: IRankItem) => { return { ...e, team: e.team.id } }));
    }
  })

}