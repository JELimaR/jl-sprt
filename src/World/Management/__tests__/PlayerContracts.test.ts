import { describe, expect, it } from "vitest";
import { JDate } from "jl-calendar";
import { CATEGORIES, createRandomSource } from "jl-sprt-core";
import { CLUB_SPORTS, initialTeam } from "jl-sprt-match";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { SportState } from "../../Sport/SportState";
import { drawDirector } from "../Directors";
import { contractWeightOf, offeredContractLength, playerSalary, releaseCost } from "../PlayerContracts";
import { planSquads } from "../Squads";
import { SQUAD_RENEWAL_DECIDER } from "../squadRenewal";

describe("contratos de los jugadores", () => {
  it("duración: más larga a quien se valora, más corta a los veteranos; el proyecto y la negociación la mueven", () => {
    const mean = (o: Parameters<typeof offeredContractLength>[0]) =>
      Array.from({ length: 600 }, (_, k) => offeredContractLength(o, createRandomSource(`n${k}`).next)).reduce((a, b) => a + b, 0) / 600;
    const base = { age: 26, relativeValue: 0, firstContract: false };
    expect(mean(base)).toBeGreaterThan(2.2);
    expect(mean(base)).toBeLessThan(2.8);
    expect(mean({ ...base, relativeValue: 8 })).toBeGreaterThan(mean(base) + 0.8);
    expect(mean({ ...base, relativeValue: -8 })).toBeLessThan(mean(base) - 0.8);
    expect(mean({ ...base, age: 32 })).toBeLessThan(mean(base) - 0.8);
    expect(mean({ ...base, age: 20, goal: "develop" })).toBeGreaterThan(mean(base) + 0.7);
    const all = Array.from({ length: 300 }, (_, k) => offeredContractLength({ age: 34, relativeValue: 10, firstContract: false }, createRandomSource(`v${k}`).next));
    expect(Math.max(...all)).toBeLessThanOrEqual(2);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(1);
    expect(releaseCost({ institutionId: "I", from: 2200, until: 2203, salary: 2 }, 2200)).toBe(6);
    expect(releaseCost({ institutionId: "I", from: 2200, until: 2200, salary: 2 }, 2200)).toBe(0);
    expect(playerSalary(160, 16)).toBe(10);
    expect(playerSalary(160, 16, 5)).toBeGreaterThan(10);
    expect(playerSalary(undefined, 16)).toBe(0);
    const d = drawDirector(createRandomSource("c"), { id: "c", level: 50, season: 2200 });
    expect(contractWeightOf({ ...d, capacities: { ...d.capacities, financialManagement: 90 } }))
      .toBeGreaterThan(contractWeightOf({ ...d, capacities: { ...d.capacities, financialManagement: 10 } }));
  });

  it("al armar la primera, el contrato que queda pesa a favor del que está", () => {
    const S = CLUB_SPORTS.handball!;
    const [own, cand] = S.generate("K", 50, createRandomSource("k").next, [S.template[0], S.template[0]], { season: 2200 });
    const caps = { ...own.system.capacities };
    const better = Object.fromEntries(Object.entries(caps).map(([k, v]) => [k, v + 1]));
    const view = (p: typeof own, estimate: Record<string, number>, contractRemaining?: number) =>
      ({ player: p, age: 26, category: "S" as const, homegrown: false, wasSenior: false, estimate, contractRemaining });
    const tmpl = { ...S, template: [S.template[0]] };
    const plan = (w: number) => planSquads(tmpl, ["S"], [view(own, caps, 2)], [view(cand, better)], { contractWeight: w, continuityBonus: 0 });
    expect(plan(0).signed).toEqual([cand.id]);
    expect(plan(1.5).signed).toEqual([]);
    // Cautela con lo que no conoce: el candidato, con más duda, se descuenta.
    const unsure = (aversion: number) => planSquads(tmpl, ["S"], [{ ...view(own, caps), uncertainty: 0.5 }],
      [{ ...view(cand, better), uncertainty: 3 }], { continuityBonus: 0, uncertaintyAversion: aversion });
    expect(unsure(0).signed).toEqual([cand.id]);
    expect(unsure(1).signed).toEqual([]);
  });

  const build = (professionalism = 0.5) => {
    const world = SportWorld.createFromYear(2200, 5);
    world.addPolity(new Polity([{ name: "A", population: 300_000, areaKm2: 100, agglomeration: "A" }],
      { id: "P", name: "P", seed: 1, startYear: 2199, events: false }));
    world.addSportState(new SportState({ polityId: "P", sport: "handball", popularity: 0.2, adoption: { professionalism }, noise: false }));
    const inst = new Institution({
      id: "I1", name: "I1", shortName: "I1", abrevName: "I1",
      headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "handball",
    });
    world.addInstitution(inst);
    const r = createRandomSource("teams");
    for (const c of CATEGORIES) inst.createTeam(c, initialTeam("handball", r.fork(c).next, { season: 2200, category: c }));
    world.setupInstitutionManagement("I1", { polityId: "P", agglomeration: "A", cash: 50,
      president: drawDirector(createRandomSource("p"), { id: "p", level: 50, season: 2200 }) });
    world.setDefaultDecider(SQUAD_RENEWAL_DECIDER);
    return { world, inst };
  };
  const seniorIds = (inst: Institution) => (inst.getTeam("S") as unknown as { squad: { memberIds: string[] } }).squad.memberIds;

  it("los de la primera tienen contrato vigente; los de las formativas, no", () => {
    const { world, inst } = build();
    for (const id of seniorIds(inst)) expect(world.playerContract(id)!.institutionId).toBe("I1");
    for (let k = 0; k < 3; k++) world.closeSeason();
    for (const id of seniorIds(inst)) expect(world.playerContract(id)!.until).toBeGreaterThanOrEqual(2203);
    const youth = (inst.getTeam("S15") as unknown as { squad: { memberIds: string[] } }).squad.memberIds;
    for (const id of youth) expect(world.playerContract(id)).toBeUndefined();
    // Con economía, los que firmaron después de la primera temporada tienen salario.
    expect(seniorIds(inst).some((id) => world.playerContract(id)!.salary > 0)).toBe(true);
  }, 60_000);

  it("dejar ir a uno con contrato vigente se paga con la caja", () => {
    const { world } = build();
    world.closeSeason();
    world.signPlayer("x", { institutionId: "I1", from: 2201, until: 2204, salary: 3 });
    const cash = world.getEconomy("I1")!.cash;
    expect(world.endPlayerContract("x", "I1")).toBe(9);
    expect(world.getEconomy("I1")!.cash).toBeCloseTo(cash - 9);
    expect(world.playerContract("x")).toBeUndefined();
    world.signPlayer("y", { institutionId: "I1", from: 2201, until: 2204, salary: 3 });
    expect(world.endPlayerContract("y", "I1", true)).toBe(0);
  }, 60_000);

  it("sin profesionalismo no hay contratos: son amateurs", () => {
    const { world, inst } = build(0);
    world.closeSeason();
    world.closeSeason();
    for (const id of seniorIds(inst)) expect(world.playerContract(id)).toBeUndefined();
  }, 60_000);
});
