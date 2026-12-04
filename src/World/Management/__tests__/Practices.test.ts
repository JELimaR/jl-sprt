import { describe, it, expect } from "vitest";
import { createRandomSource } from "jl-sprt-core";
import { JDate } from "jl-calendar";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { SportState } from "../../Sport/SportState";
import { diffuseShare } from "../../Sport/practiceDiffusion";
import { drawDirector, type IDirector } from "../Directors";
import {
  affordablePractices, budgetSharesOf, facilitiesOf, institutionAdoptionProbability, institutionFormationEra,
} from "../practices";
import { PRACTICE_DECIDER } from "../practiceDecider";

const person = (commitment: number, openness: number, patience = 0.5): IDirector => {
  const d = drawDirector(createRandomSource("d"), { id: "d", level: 50, season: 2200 });
  d.personality = { commitment, openness, patience, riskAversion: 0.5 };
  return d;
};

describe("difusión de prácticas", () => {
  it("en el país: innovación e imitación con lo que la época permite; retrocede si se cierra", () => {
    let s = 0;
    const years: number[] = [];
    for (let y = 0; y < 80; y++) { s = diffuseShare(s, 1, 0.5); years.push(s); }
    const reach = (x: number) => years.findIndex((v) => v >= x);
    expect(reach(0.5) - reach(0.1)).toBeGreaterThan(5);
    expect(reach(0.9)).toBeGreaterThan(20); // décadas
    expect(diffuseShare(0, 0, 1)).toBe(0); // sin compuerta, no aparece
    expect(diffuseShare(0.8, 0, 1)).toBeLessThan(0.8);
  });

  it("en la institución: el abierto adopta antes, el terco copia tarde; la plata ayuda a innovar", () => {
    const open = person(0.2, 0.9), stubborn = person(0.9, 0.1);
    expect(institutionAdoptionProbability(open, 1, 0.3, 0.5, 1)).toBeGreaterThan(institutionAdoptionProbability(stubborn, 1, 0.3, 0.5, 1));
    expect(institutionAdoptionProbability(open, 1, 0, 0.5, 2)).toBeGreaterThan(institutionAdoptionProbability(open, 1, 0, 0.5, 1));
    expect(institutionAdoptionProbability(open, 0, 0.9, 0.5, 2)).toBe(0);
  });

  it("los tercos con plata compran de más y no invierten", () => {
    const stubborn = person(0.7, 0.4), open = person(0.2, 0.9);
    const rich = budgetSharesOf(stubborn, 4), normal = budgetSharesOf(stubborn, 1);
    expect(rich.squad).toBeGreaterThan(normal.squad);
    expect(rich.operations).toBeLessThan(budgetSharesOf(open, 4).operations);
    for (const sh of [rich, normal, budgetSharesOf(open, 0.3)]) expect(sh.squad + sh.youth + sh.operations).toBeCloseTo(1, 12);
    // Con poco para funcionamiento, no alcanza para las prácticas caras.
    expect([...affordablePractices(["physical-preparation", "sports-medicine", "scouting"], 0.18)]).toEqual(["physical-preparation", "sports-medicine"]);
    expect(affordablePractices(["physical-preparation"], 0.1).size).toBe(0);
  });

  it("efectos: instalaciones y método de la formación propios", () => {
    const none = () => false, all = () => true;
    expect(facilitiesOf(none)).toBeCloseTo(0.25, 12);
    expect(facilitiesOf(all)).toBeCloseTo(0.75, 12);
    expect(institutionFormationEra({ volume: 0.7, method: 0.9 }, none)).toEqual({ volume: 0.7, method: 0.1 });
  });
});

describe("prácticas en el mundo", () => {
  const build = (commitment: number, openness: number) => {
    const world = SportWorld.createFromYear(2250, 1);
    world.addPolity(new Polity([{ name: "A", population: 500_000, areaKm2: 100, agglomeration: "A" }],
      { id: "P", name: "P", seed: 1, startYear: 2249, frontierIncome: 30, incomePerCapita: 15, events: false }));
    world.addSportState(new SportState({ polityId: "P", sport: "dummy", popularity: 0.2, noise: false, adoption: { professionalism: 0.6, "physical-preparation": 0.3 } }));
    world.addInstitution(new Institution({
      id: "I1", name: "I1", shortName: "I1", abrevName: "I1",
      headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "dummy",
    }));
    const d = person(commitment, openness);
    world.setupInstitutionManagement("I1", { polityId: "P", agglomeration: "A", president: d });
    world.setDefaultDecider(PRACTICE_DECIDER);
    return world;
  };

  it("arranca con lo que tiene la mayoría y adopta con los años; las instalaciones siguen a las prácticas", () => {
    const world = build(0.3, 0.8);
    expect([...world.practicesOf("I1")]).toEqual(["professionalism"]);
    const inst = world.getInstitution("I1")!;
    expect(inst.trainingFacilities).toBeCloseTo(0.25, 12);
    for (let k = 0; k < 15; k++) world.closeSeason();
    expect(world.hasPractice("I1", "physical-preparation")).toBe(true);
    expect(inst.trainingFacilities).toBeGreaterThan(0.25);
    expect(() => world.adoptPractice("I1", "international-market")).not.toThrow(); // con la época que ya llegó
  });

  it("el terco no paga las prácticas: el presupuesto se va al plantel", () => {
    const world = build(1, 0);
    for (let k = 0; k < 15; k++) world.closeSeason();
    expect(world.getEconomy("I1")!.budget!.shares.squad).toBeGreaterThan(0.75);
    expect(world.hasPractice("I1", "sports-medicine")).toBe(false);
  });
});
