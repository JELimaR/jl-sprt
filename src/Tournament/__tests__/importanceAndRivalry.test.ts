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
