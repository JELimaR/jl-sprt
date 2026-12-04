import { describe, it, expect } from "vitest";
import { createRandomSource, CATEGORIES, type TypeCategory } from "jl-sprt-core";
import { JDate, JDateTime } from "jl-calendar";
import { CLUB_SPORTS, initialTeam, isValidCategorySquad, type IClubPlayer } from "jl-sprt-match";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { SportState } from "../../Sport/SportState";
import { drawDirector } from "../Directors";
import { levelFromSpending, planSquads, squadPlanParamsOf, type ISquadPlayerView } from "../Squads";
import { SQUAD_RENEWAL_DECIDER } from "../squadRenewal";

const S = CLUB_SPORTS.handball!;

describe("plan de planteles (con lo que se estima)", () => {
  const players = S.generate("P", 45, createRandomSource("gen").next, [...S.template, ...S.template], { season: 2200, category: "S" });
  const view = (p: IClubPlayer, estimate = p.system.capacities): ISquadPlayerView =>
    ({ player: p, age: 26, category: "S", homegrown: false, wasSenior: true, estimate });

  it("elige por lo estimado, no por lo real", () => {
    const real = planSquads(S, ["S"], players.map((p) => view(p)), []);
    expect(real.assignment.size).toBe(S.template.length);
    expect(real.released.length).toBe(players.length - S.template.length);
    // Uno que quedó afuera, sobrestimado: entra.
    const out = players.find((p) => !real.assignment.has(p.id))!;
    const inflated = Object.fromEntries(Object.entries(out.system.capacities).map(([k, v]) => [k, v + 30]));
    const biased = planSquads(S, ["S"], players.map((p) => view(p, p === out ? inflated : p.system.capacities)), []);
    expect(biased.assignment.has(out.id)).toBe(true);
  });

  it("los veteranos se retiran; los del mercado que entran son fichajes", () => {
    const vs = players.map((p, i) => ({ ...view(p), age: i === 0 ? 37 : 26 }));
    const market = S.generate("M", 70, createRandomSource("m").next, S.template, { season: 2200 }).map((p) => ({ ...view(p), wasSenior: false }));
    const plan = planSquads(S, ["S"], vs, market);
    expect(plan.retired).toContain(players[0].id);
    expect(plan.signed.length).toBeGreaterThan(0);
  });

  it("la personalidad de quien decide entra en el plan: continuidad, origen, veteranos", () => {
    const d = drawDirector(createRandomSource("x"), { id: "x", level: 50, season: 2200 });
    d.personality.commitment = 1; d.personality.riskAversion = 1; d.judgment.originBias = 3;
    d.capacities.playerEvaluation = 80;
    expect(squadPlanParamsOf(d)).toEqual({ continuityBonus: 2, originBias: 3, veteranBias: 2, uncertaintyAversion: 0.8 });
    // Un veterano y un juvenil iguales en lo estimado: el averso al riesgo elige al veterano.
    const [vet, kid] = S.generate("V", 45, createRandomSource("vk").next, [S.template[0], S.template[0]], { season: 2200 });
    const same = { ...vet.system.capacities };
    const vs = [{ ...view(vet, same), age: 30, wasSenior: false }, { ...view(kid, same), age: 20, wasSenior: false }];
    const tmpl = { ...S, template: [S.template[0]] };
    expect(planSquads(tmpl, ["S"], vs, [], { veteranBias: 2 }).assignment.has(vet.id)).toBe(true);
    expect(planSquads(tmpl, ["S"], vs, [], { veteranBias: -2 }).assignment.has(kid.id)).toBe(true);
  });

  it("el gasto corre el nivel: +k por duplicación, acotado", () => {
    expect(levelFromSpending(45, 200, 100, 4, 8)).toBeCloseTo(49, 12);
    expect(levelFromSpending(45, 25, 100, 4, 8)).toBeCloseTo(37, 12);
    expect(levelFromSpending(45, 1e9, 100, 4, 8)).toBe(53);
    expect(levelFromSpending(45, undefined, 100, 4, 8)).toBe(45);
  });
});

describe("renovación de planteles en el mundo", () => {
  const build = (seed = 1) => {
    const world = SportWorld.createFromYear(2200, seed);
    world.addPolity(new Polity([{ name: "A", population: 300_000, areaKm2: 100, agglomeration: "A" }],
      { id: "P", name: "P", seed: 1, startYear: 2199, events: false }));
    world.addSportState(new SportState({ polityId: "P", sport: "handball", popularity: 0.2, adoption: { professionalism: 0.5 }, noise: false }));
    const inst = new Institution({
      id: "I1", name: "I1", shortName: "I1", abrevName: "I1",
      headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "handball",
    });
    world.addInstitution(inst);
    const r = createRandomSource(`teams-${seed}`);
    for (const c of CATEGORIES) inst.createTeam(c, initialTeam("handball", r.fork(c).next, { season: 2200, category: c }));
    world.setupInstitutionManagement("I1", { polityId: "P", agglomeration: "A", president: drawDirector(createRandomSource("p"), { id: "p", level: 50, season: 2200 }) });
    world.setDefaultDecider(SQUAD_RENEWAL_DECIDER);
    return { world, inst };
  };
  const ids = (inst: Institution) => CATEGORIES.map((c) => (inst.getTeam(c) as unknown as { squad: { memberIds: string[] } }).squad.memberIds.join(","));

  it("cada categoría queda completa y con las edades que corresponden", () => {
    const { world, inst } = build();
    for (let k = 0; k < 3; k++) world.closeSeason();
    expect(world.squadLog).toHaveLength(3);
    const start = JDateTime.createFromHalfWeekOfYearAndYear(1, 2203, "middle");
    for (const c of CATEGORIES as readonly TypeCategory[]) {
      const members = (inst.getTeam(c) as unknown as { squad: { members: IClubPlayer[] } }).squad.members;
      expect(members).toHaveLength(S.template.length);
      expect(isValidCategorySquad(c, members.map((p) => p.ageAt(start)!))).toBe(true);
    }
    const rec = world.squadLog[2];
    expect(rec.season).toBe(2203);
    expect(rec.intake).toBeGreaterThan(0);
    expect(rec.retired + rec.released).toBeGreaterThan(0);
  });

  it("es reproducible", () => {
    const a = build(), b = build();
    a.world.closeSeason(); b.world.closeSeason();
    expect(ids(a.inst)).toEqual(ids(b.inst));
  });
});
