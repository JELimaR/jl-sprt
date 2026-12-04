import { describe, expect, it } from "vitest";
import { JDate } from "jl-calendar";
import { CATEGORIES, createRandomSource } from "jl-sprt-core";
import { initialTeam } from "jl-sprt-match";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { SportState } from "../../Sport/SportState";
import { SQUAD_RENEWAL_DECIDER } from "../squadRenewal";
import { drawDirector, type IDirector, type PlayerFamily } from "../Directors";
import { DevelopmentTable, matchExposure, priorWeight, readingBias, updateBelief, type ISeasonObservation } from "../PlayerBeliefs";

const neutral = (over: Partial<{ evaluation: number; commitment: number; recency: number }> = {}): IDirector => {
  const d = drawDirector(createRandomSource("d"), { id: "d", level: 50, season: 2200 });
  return {
    ...d,
    capacities: { ...d.capacities, playerEvaluation: over.evaluation ?? 50 },
    judgment: { ...d.judgment, familyBias: { physical: 0, technical: 0, cognitive: 0, psychological: 0 }, ageBias: 0, originBias: 0, recency: over.recency ?? 0.5 },
    personality: { ...d.personality, commitment: over.commitment ?? 0.5 },
  };
};
const familyOf = (k: string) => (k === "height" ? undefined : (k as PlayerFamily));
const obs = (o: Partial<ISeasonObservation> = {}): ISeasonObservation => ({
  real: { technical: 60, physical: 60, cognitive: 60, psychological: 60, height: 190 }, age: 27, homegrown: false,
  category: "S", minutesShare: 1, signedByDecider: false, ...o,
});
/** Error medio absoluto en lo técnico después de `n` temporadas. */
const error = (d: IDirector, n: number, o: Partial<ISeasonObservation> = {}, family: PlayerFamily = "technical") => {
  let total = 0;
  for (let k = 0; k < 300; k++) {
    let b;
    for (let s = 0; s < n; s++) b = updateBelief(b, d, obs(o), 2200 + s, familyOf, createRandomSource(`e${k}-${s}`).next);
    total += Math.abs(b!.mean[family] - 60);
  }
  return total / 300;
};

describe("lo que se cree de los jugadores", () => {
  it("se conoce mejor al que juega, al de la primera, a lo técnico y con los años", () => {
    const d = neutral();
    expect(error(d, 1)).toBeLessThan(error(d, 1, { minutesShare: 0 }));
    expect(error(d, 1, { category: "S" })).toBeLessThan(error(d, 1, { category: "S17" }));
    expect(error(d, 1)).toBeLessThan(error(d, 1, {}, "cognitive"));
    expect(error(d, 4)).toBeLessThan(error(d, 1) * 0.85);
    expect(matchExposure("S", "technical", 1)).toBeCloseTo(2);
    expect(matchExposure("S17", "technical", 0)).toBeCloseTo(0.3);
    const b = updateBelief(undefined, d, obs(), 2200, familyOf, createRandomSource("h").next);
    expect(b.mean.height).toBe(190);
  });

  it("el cuerpo técnico informa; quien sabe evaluar ve mejor", () => {
    expect(error(neutral(), 1, { coach: { estimate: { technical: 60 }, spread: 2 } })).toBeLessThan(1.5);
    expect(error(neutral({ evaluation: 90 }), 1)).toBeLessThan(error(neutral({ evaluation: 20 }), 1));
  });

  it("halo y autoservicio; confirmación y recencia en lo que pesa lo que creía", () => {
    const d = neutral();
    expect(readingBias(d, { category: "S", minutesShare: 1, teamSurprise: 0.5, signedByDecider: false })).toBeCloseTo(1.5);
    expect(readingBias(d, { category: "S", minutesShare: 0, teamSurprise: 0.5, signedByDecider: false })).toBe(0);
    expect(readingBias(d, { category: "S17", minutesShare: 1, teamSurprise: 0.5, signedByDecider: false })).toBe(0);
    expect(readingBias(d, { category: "S", minutesShare: 1, signedByDecider: true })).toBeCloseTo(1.5);
    expect(priorWeight(neutral())).toBeCloseTo(1);
    expect(priorWeight(neutral({ commitment: 1, recency: 0.2 }))).toBeGreaterThan(3);
    // El terco tarda en ver que un jugador cambió.
    const start = { mean: { technical: 40, physical: 60, cognitive: 60, psychological: 60 }, sd: { technical: 3, physical: 3, cognitive: 3, psychological: 3 }, season: 2199 };
    const after = (x: IDirector) => {
      let t = 0;
      for (let k = 0; k < 200; k++) t += updateBelief(start, x, obs(), 2200, familyOf, createRandomSource(`c${k}`).next).mean.technical;
      return t / 200;
    };
    expect(after(neutral({ commitment: 1, recency: 0.2 }))).toBeLessThan(after(neutral({ commitment: 0, recency: 0.8 })) - 4);
  });

  it("se espera la mejora típica de la edad", () => {
    const t = new DevelopmentTable();
    for (let k = 0; k < 50; k++) { t.record(19, { technical: 4 }); t.record(20, { technical: 2 }); t.record(31, { technical: -1 }); }
    expect(t.expected(19, 2, ["technical"]).technical).toBeCloseTo(6);
    expect(t.expected(31, 1, ["technical", "physical"])).toEqual({ technical: -1, physical: 0 });
    const d = neutral();
    const start = { mean: { technical: 40, physical: 60, cognitive: 60, psychological: 60 }, sd: { technical: 3, physical: 3, cognitive: 3, psychological: 3 }, season: 2199 };
    const mean = (expectedChange?: Record<string, number>) => {
      let x = 0;
      for (let k = 0; k < 200; k++) x += updateBelief(start, d, obs({ age: 20, real: { ...obs().real, technical: 46 }, expectedChange }), 2200, familyOf, createRandomSource(`x${k}`).next).mean.technical;
      return x / 200;
    };
    expect(mean({ technical: 6 })).toBeGreaterThan(mean() + 1.5);
  });

  it("en el mundo: al cerrar, cree algo de cada uno; el que ficha llega con lo estimado; el que se va, se olvida", () => {
    const world = SportWorld.createFromYear(2200, 5);
    world.addPolity(new Polity([{ name: "A", population: 300_000, areaKm2: 100, agglomeration: "A" }],
      { id: "P", name: "P", seed: 1, startYear: 2199, events: false }));
    world.addSportState(new SportState({ polityId: "P", sport: "handball", popularity: 0.2, adoption: { professionalism: 0.5 }, noise: false }));
    const inst = new Institution({
      id: "I1", name: "I1", shortName: "I1", abrevName: "I1",
      headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "handball",
    });
    world.addInstitution(inst);
    const r = createRandomSource("teams");
    for (const c of CATEGORIES) inst.createTeam(c, initialTeam("handball", r.fork(c).next, { season: 2200, category: c }));
    world.setupInstitutionManagement("I1", { polityId: "P", agglomeration: "A",
      president: drawDirector(createRandomSource("p"), { id: "p", level: 50, season: 2200 }) });
    world.setDefaultDecider(SQUAD_RENEWAL_DECIDER);
    const ids = (c: string) => (inst.getTeam(c as never) as unknown as { squad: { memberIds: string[] } }).squad.memberIds;
    const before = [...ids("S")];
    world.endSeason();
    for (const id of before) expect(world.playerBelief("I1", id)).toBeDefined();
    world.decideSeason();
    const log = world.squadLog.at(-1)!;
    const now = new Set(CATEGORIES.flatMap(ids));
    for (const id of before) if (!now.has(id)) expect(world.playerBelief("I1", id)).toBeUndefined();
    const signed = ids("S").filter((id) => !before.includes(id) && world.homegrownOf(id) !== "I1");
    expect(signed.length).toBe(log.signings);
    for (const id of signed) expect(world.playerBelief("I1", id)!.signedBy).toBe("p");
  }, 60_000);
});
