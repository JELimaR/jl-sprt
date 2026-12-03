import { describe, expect, it } from "vitest";
import { createRandomSource } from "jl-sprt-core";
import { JCalendar, JDateTime, type TypeHalfWeekOfYear } from "jl-calendar";
import { FootballProfile } from "jl-sprt-match";
import { League } from "../Stage/StageGroup/League/League";
import { SingleElimination } from "../Stage/StagePlayoff/SingleElimination/SingleElimination";
import { ILeagueConfig, ISingleEliminationConfig } from "../../JSportModule";
import { AdvanceAll } from "../Advance";
import { getExampleTeams } from "../../examples/ExampleData";
import { RivalryRegistry } from "../Rivalry";
import { knockoutImportance, leagueImportance, leagueStakes, matchImportance } from "../MatchImportance";

// -----------------------------------------------------------------------------
// Importancia de cada partido (fase, fecha, lo que está en juego, rivalidad) y
// rivalidades entre clubes que se actualizan con los resultados.
// -----------------------------------------------------------------------------

const date = (hw: number, year: number) => JDateTime.createFromHalfWeekOfYearAndYear(hw as TypeHalfWeekOfYear, year, 'middle');
const row = (id: string, ps: number, P: number) => ({ team: { id }, ps, P }) as any;

describe("importancia", () => {
  it("copa: crece hacia la final, y la ida pesa menos que la vuelta", () => {
    expect(knockoutImportance(0)).toBe(1);
    expect(knockoutImportance(1)).toBeLessThan(1);
    expect(knockoutImportance(5)).toBeLessThan(knockoutImportance(1));
    expect(knockoutImportance(0, 'first')).toBeLessThan(knockoutImportance(0, 'second'));
  });

  it("liga: el primero contra el segundo no es lo mismo en la fecha 2 que en la 25", () => {
    const early = [row('A', 6, 2), row('B', 6, 2), row('C', 3, 2), row('D', 0, 2)];
    const late = [row('A', 70, 25), row('B', 69, 25), row('C', 40, 25), row('D', 20, 25)];
    const earlyStakes = leagueStakes(early, 'A', 'B', 28), lateStakes = leagueStakes(late, 'A', 'B', 4);
    const i2 = leagueImportance(1 / 28, earlyStakes), i25 = leagueImportance(24 / 28, lateStakes);
    expect(i25).toBeGreaterThan(0.75);
    expect(i2).toBeLessThan(0.2);
  });

  it("liga: al final, un partido sin nada en juego importa poco", () => {
    const late = [row('A', 80, 26), row('B', 60, 26), row('C', 40, 26), row('D', 39, 26), row('E', 10, 26)];
    // C y D están lejos del primero y del último: no pelean nada.
    expect(leagueStakes(late, 'C', 'D', 2)).toBe(0);
    expect(leagueImportance(0.95, 0)).toBeLessThan(0.35);
  });

  it("la rivalidad sube la importancia", () => {
    expect(matchImportance(0.2, 1)).toBeGreaterThan(matchImportance(0.2, 0) + 0.3);
  });
});

describe("rivalidades", () => {
  const team = (id: string) => ({ entity: { id } }) as any;

  it("tienen una base, crecen con una eliminación y se apagan con los años", () => {
    const r = new RivalryRegistry();
    r.setBase('A', 'B', 0.2);
    expect(r.get('A', 'B', date(10, 2000))).toBe(0.2);
    r.recordElimination(team('A'), team('B'), date(10, 2000), 1);
    const after = r.get('B', 'A', date(10, 2000));
    expect(after).toBeCloseTo(0.35, 10);
    expect(r.get('A', 'B', date(10, 2004))).toBeCloseTo(0.2 + 0.15 / 2, 6);
    expect(r.get('A', 'B', date(10, 2040))).toBeCloseTo(0.2, 3);
  });

  it("en una liga y una copa reales se forman rivalidades, y las últimas fechas importan más", () => {
    const cal = JCalendar.createFromYear(1990);
    const rivalries = new RivalryRegistry();
    const leagueConfig: ILeagueConfig = {
      idConfig: 'L', name: 'L', opt: 'home', participantsNumber: 6,
      turnHalfWeeks: [20, 22, 24, 26, 28], turnHalfWeeksSchedule: [9, 9, 9, 9, 9],
    };
    const league = new League({ id: 'L-1', season: 1990 }, leagueConfig, new FootballProfile(), createRandomSource('imp').fork(0), rivalries);
    league.assign(getExampleTeams(6, 'football', 'IL'), cal);
    const cupConfig: ISingleEliminationConfig = {
      idConfig: 'C', name: 'C', opt: 'home', participantsNumber: 8, roundsNumber: 3,
      roundHalfWeeks: [[60, 61], [66, 67], [72, 73]], roundHalfWeeksSchedule: [56, 62, 68],
    };
    const cup = new SingleElimination({ id: 'C', season: 1990 }, cupConfig, new FootballProfile(), createRandomSource('imp').fork(1), rivalries);
    cup.assign(getExampleTeams(8, 'football', 'IC'), cal);
    AdvanceAll(cal);

    const first = league.turns[0].matches.map((m) => m.importance);
    const last = league.turns[league.turns.length - 1].matches.map((m) => m.importance);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(last)).toBeGreaterThan(mean(first));
    const final = cup.matches[cup.matches.length - 1];
    expect(final.importance).toBeGreaterThanOrEqual(1 - 1e-9);
    const list = rivalries.list(date(80, 1990));
    expect(list.length).toBeGreaterThan(10);
    expect(list[0].rivalry).toBeGreaterThan(0);
  });
});

import { cutsOfRanges, groupCuts } from "../StakeCuts";

describe("lo que está en juego: cortes de la tabla", () => {
  it("cada rango que otros toman marca sus bordes como cortes", () => {
    // 20 equipos: campeón, 4 a una copa, 3 descienden.
    expect(cutsOfRanges([{ minRankPos: 1, maxRankPos: 1 }, { minRankPos: 1, maxRankPos: 4 }, { minRankPos: 18, maxRankPos: 20 }], 20)).toEqual([1, 4, 17]);
  });

  it("en una etapa de grupos, los cortes se traducen a la posición del grupo", () => {
    // 4 grupos de 4; pasan 8 (los dos primeros de cada grupo).
    expect(groupCuts([8], 4, 4)).toEqual([2]);
    // Pasan 12: los tres primeros… y con 10, los 2 mejores terceros: el tercero pelea.
    expect(groupCuts([10], 4, 4)).toEqual([3]);
  });

  it("pelear por clasificar o no descender también está en juego", () => {
    // 6 equipos, fecha avanzada: C y D pelean el corte 2 (clasificación); el título ya es de A.
    const table = [row('A', 40, 12), row('B', 25, 12), row('C', 24, 12), row('D', 12, 12), row('E', 11, 12), row('F', 2, 12)];
    expect(leagueStakes(table, 'B', 'C', 2, [1])).toBe(0);
    expect(leagueStakes(table, 'B', 'C', 2, [1, 2])).toBeGreaterThan(0.5);
    // D y E pelean no descender (corte 4: descienden 5.º y 6.º).
    expect(leagueStakes(table, 'D', 'E', 2, [1, 2, 4])).toBeGreaterThan(0.5);
  });
});

import { TournamentConfigStore } from "../TournamentConfigStore";
import { createStandardGSGDataFromNParticipants } from "../../JSportModule/GeneralStageGraph/createStandardGSGDataFromNParticipants";
import { stageCuts } from "../StakeCuts";

describe("cortes deducidos de un torneo registrado", () => {
  it("una división con ascensos y descensos: el título, el ascenso y el descenso", () => {
    const store = new TournamentConfigStore();
    const data = createStandardGSGDataFromNParticipants(8);
    data.gsgData.initialCreator.tournamentId = 'DIV2';
    // Como lo arma el sistema de ligas: campeón, ascienden 2, descienden 2.
    data.qualyRules = [{ minRankPos: 1, maxRankPos: 1 }, { minRankPos: 1, maxRankPos: 2 }, { minRankPos: 7, maxRankPos: 8 }];
    const config = store.set(data, 2000);
    const stage = config.phases[0].stages[0];
    expect(stageCuts(stage.idConfig, 8, store)).toEqual([1, 2, 6]);
  });
});

import { playoffStakeWeight } from "../StakeCuts";

describe("fase final con dos etapas: la final y el tercer puesto", () => {
  it("la final define al campeón (1); el tercer puesto, solo posiciones (0.5), salvo que el 3.º clasifique a algo", () => {
    const make = (qualyRules: { minRankPos: number, maxRankPos: number }[]) => {
      const store = new TournamentConfigStore();
      const config = store.set({
        name: 'F4',
        gsgData: {
          initialCreator: { tournamentId: 'F4', qualyrankList: Array.from({ length: 4 }, (_, i) => ({ origin: 'fr_SRC', pos: i + 1 })), rankGroupNumbers: [1, 1, 1, 1] },
          phaseArr: [
            { id: 1, stages: [{ count: 4, stage: { type: 'playoff', value: 1, opt: 'neutral' } }] },
            // `count` son rank groups: los ganadores de las semis van a la final; los perdedores, al tercer puesto.
            { id: 2, stages: [{ count: 1, stage: { type: 'playoff', value: 1, opt: 'neutral' } }, { count: 1, stage: { type: 'playoff', value: 1, opt: 'neutral' } }] },
          ],
        },
        matchList: [10, 20, 20],
        schedList: [8, 18, 18],
        qualyRules,
      } as any, 2000);
      const [final, third] = config.phases[1].stages;
      return { final: playoffStakeWeight(final.idConfig, 2, store), third: playoffStakeWeight(third.idConfig, 2, store) };
    };
    expect(make([])).toEqual({ final: 1, third: 0.5 });
    // Si el 3.º clasifica a otro torneo, el partido por el tercer puesto decide un corte.
    expect(make([{ minRankPos: 1, maxRankPos: 3 }])).toEqual({ final: 1, third: 0.8 });
  });
});
