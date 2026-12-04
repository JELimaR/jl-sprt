import { describe, it, expect } from "vitest";
import { createRandomSource } from "jl-sprt-core";
import { JDate } from "jl-calendar";
import { initialTeam } from "jl-sprt-match";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { drawDirector } from "../../Management/Directors";
import {
  diffuse, diffusionRate, informationAccessOf, initialAccess, practiceAllowed, scoutingRangeOf, worldTechnology,
} from "../technology";

const yearOf = (frontier: number) => 2180 + Math.log(frontier / 10) / 0.015;

describe("tecnología del mundo", () => {
  it("llega por umbrales de la frontera, no por fechas", () => {
    const early = worldTechnology(10);
    expect(early.media).toBe(0);
    expect(early.transport).toBe(0);
    expect(early.data).toBeCloseTo(0.25, 12); // la estadística básica ya existe
    const now = worldTechnology(10 * Math.exp(0.015 * 120)); // 2300
    expect(now.media).toBeCloseTo(1, 2);
    expect(now.transport).toBe(1);
    expect(now.data).toBeGreaterThan(0.75);
    // Monótona en la frontera.
    let prev = worldTechnology(5);
    for (let f = 6; f < 90; f += 1) {
      const w = worldTechnology(f);
      for (const a of ["media", "transport", "data"] as const) expect(w[a]).toBeGreaterThanOrEqual(prev[a]);
      prev = w;
    }
    // La grabación de video llega (empieza) hacia 2260 con la frontera creciendo 1.5 %.
    expect(yearOf(33)).toBeGreaterThan(2255);
    expect(yearOf(33)).toBeLessThan(2265);
  });

  it("se difunde más rápido a los países ricos y abiertos, sin pasarse de lo inventado", () => {
    expect(diffusionRate(1, 1)).toBeCloseTo(0.15, 12);
    expect(diffusionRate(0.05, 0)).toBeLessThan(0.025);
    const world = { media: 1, transport: 1, data: 1 };
    let rich = { media: 0, transport: 0, data: 0 }, poor = { ...rich };
    for (let y = 0; y < 15; y++) { rich = diffuse(rich, world, 0.8, 0.8); poor = diffuse(poor, world, 0.1, 0.2); }
    expect(rich.media).toBeGreaterThan(0.85);
    expect(poor.media).toBeLessThan(0.4);
    expect(diffuse({ media: 0.9, transport: 0, data: 0 }, { media: 0.5, transport: 0, data: 0 }, 1, 1).media).toBe(0.5);
    expect(initialAccess(world, 0.1).media).toBeLessThan(initialAccess(world, 1).media);
  });

  it("acota lo que se sabe del rival, el alcance del scouting y las prácticas", () => {
    const none = { media: 0, transport: 0, data: 0.25 };
    expect(informationAccessOf(none)).toEqual({ maxFootage: 1, qualityCap: 0.325 });
    const tv = { media: 0.5, transport: 0.6, data: 0.25 };
    expect(informationAccessOf(tv).maxFootage).toBeLessThanOrEqual(2);
    const full = informationAccessOf({ media: 1, transport: 1, data: 1 });
    expect(full).toEqual({ maxFootage: 20, qualityCap: 1 });
    expect(scoutingRangeOf(none)).toBe("agglomeration");
    expect(scoutingRangeOf({ ...none, transport: 0.3 })).toBe("country");
    expect(scoutingRangeOf(tv)).toBe("continent");
    expect(scoutingRangeOf({ ...none, transport: 1 })).toBe("world");
    expect(practiceAllowed("opponent-analysis", none, 1)).toBe(false);
    expect(practiceAllowed("opponent-analysis", tv, 1)).toBe(true);
    expect(practiceAllowed("international-market", tv, 0.2)).toBe(false);
    expect(practiceAllowed("international-market", tv, 0.5)).toBe(true);
    expect(practiceAllowed("professionalism", none, 0)).toBe(true);
  });
});

describe("tecnología en el país y en el mundo deportivo", () => {
  const records = [{ name: "A", population: 200_000, areaKm2: 100, agglomeration: "A" }];

  it("el país rico y abierto la recibe antes que el pobre y cerrado", () => {
    const rich = new Polity(records, { id: "R", name: "R", seed: 1, startYear: 2180, incomePerCapita: 7, regime: { openness: 0.8 }, events: false });
    const poor = new Polity(records, { id: "P", name: "P", seed: 1, startYear: 2180, incomePerCapita: 1.2, regime: { openness: 0.2 }, events: false });
    const r = rich.runUntil(2300), p = poor.runUntil(2300);
    const firstYear = (h: typeof r, x: number) => h.find((i) => i.technology.media >= x)?.year ?? Infinity;
    expect(firstYear(r, 0.75)).toBeLessThan(firstYear(p, 0.75));
    for (const i of [...r, ...p]) for (const a of ["media", "transport", "data"] as const) {
      expect(i.technology[a]).toBeLessThanOrEqual(i.worldTechnology[a] + 1e-12);
    }
  });

  it("los cuerpos técnicos de la institución reciben lo que su país les deja saber", () => {
    const world = SportWorld.createFromYear(2180, 1);
    world.addPolity(new Polity(records, { id: "P", name: "P", seed: 1, startYear: 2179, events: false }));
    const inst = new Institution({
      id: "I1", name: "I1", shortName: "I1", abrevName: "I1",
      headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }),
      funtationDay: new JDate(13556), sport: "handball",
    });
    world.addInstitution(inst);
    inst.createTeam("S", initialTeam(inst.sport, () => 0.5));
    const coaching = (inst.getTeam("S") as unknown as { coaching: { informationAccess: { maxFootage: number; qualityCap: number } } }).coaching;
    expect(coaching.informationAccess.maxFootage).toBe(Infinity);
    world.setupInstitutionManagement("I1", { polityId: "P", president: drawDirector(createRandomSource("p"), { id: "p", level: 50, season: 2180 }) });
    expect(coaching.informationAccess.maxFootage).toBe(1);
    expect(coaching.informationAccess.qualityCap).toBeLessThan(0.4);
    expect(world.scoutingRangeFor("I1")).toBe("agglomeration");
    expect(world.isPracticeAllowed("I1", "opponent-analysis")).toBe(false);
    expect(world.informationAccessFor("nadie").maxFootage).toBe(Infinity);
  });
});
